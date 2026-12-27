import { ConflictError, type ImageStorage, NotFoundError } from '../../../shared/index.ts';
import type {
  Quotation,
  StitchDesignImage,
  StitchRequest,
} from '../../../shared/repository/entities.ts';
import { validateImageUploadBuffer } from '../../catalogue/schema/image.schema.ts';
import type { CustomerService } from '../../customer/service/customer.service.ts';
import type { MeasurementService } from '../../measurements/service/measurement.service.ts';
import type { TailorService } from '../../tailors/service/tailor.service.ts';
import type { StitchingRepositories } from '../repository/stitching.repository.ts';
import {
  assertQuotationTransition,
  assertStitchQuoteTransition,
  calculateAdvancePaise,
  type CreateQuotationDto,
  type CreateStitchRequestDto,
  type ExpireQuotationsResult,
  type StitchRequestMeasurementSummary,
  type StitchRequestTailorSummary,
  type StitchRequestView,
  type UploadedDesignImageResult,
  validateDesignImageUrls,
  validateQuotationDates,
} from '../schema/stitching.schema.ts';

export interface StitchingServiceOptions {
  repos: StitchingRepositories;
  tailorService: TailorService;
  measurementService: MeasurementService;
  customerService?: CustomerService;
  imageStorage: ImageStorage;
  now?: () => Date;
}

export interface AcceptedQuotationForOrder {
  stitch_request_id: number;
  user_id: number;
  tailor_id: number;
  tailor_user_id: number;
  tailor_name: string;
  measurement_id: number;
  fabric_source: 'customer' | 'seller';
  quotation_id: number;
  price_paise: number;
  advance_paise: number;
  balance_paise: number;
  promised_date: string;
}

export class StitchingService {
  private readonly repos: StitchingRepositories;
  private readonly tailorService: TailorService;
  private readonly measurementService: MeasurementService;
  private readonly customerService?: CustomerService;
  private readonly imageStorage: ImageStorage;
  private readonly now: () => Date;

  constructor(options: StitchingServiceOptions) {
    this.repos = options.repos;
    this.tailorService = options.tailorService;
    this.measurementService = options.measurementService;
    this.customerService = options.customerService;
    this.imageStorage = options.imageStorage;
    this.now = options.now ?? (() => new Date());
  }

  async uploadDesignImage(
    buffer: Buffer,
    declaredContentType: string | undefined,
  ): Promise<UploadedDesignImageResult> {
    const contentType = validateImageUploadBuffer(
      buffer,
      declaredContentType,
      this.imageStorage.maxBytes,
    );
    const stored = await this.imageStorage.save({
      data: buffer,
      contentType,
      folder: 'stitch-designs',
    });
    return {
      url: stored.url,
      contentType: stored.contentType,
      sizeBytes: stored.sizeBytes,
    };
  }

  private isQuotationOverdue(quotation: Quotation, currentMs: number): boolean {
    if (quotation.status !== 'sent') {
      return false;
    }
    const expiresMs = Date.parse(quotation.expires_at);
    return Number.isFinite(expiresMs) && expiresMs <= currentMs;
  }

  async expireOverdueQuotations(stitchRequestIds?: Set<number>): Promise<ExpireQuotationsResult> {
    const currentMs = this.now().getTime();
    let candidates: Quotation[];
    if (stitchRequestIds && stitchRequestIds.size === 1) {
      const [onlyId] = Array.from(stitchRequestIds);
      candidates = await this.repos.quotations.findByStitchRequestId(onlyId);
    } else {
      candidates = await this.repos.quotations.findAll();
    }

    const expiredIds: number[] = [];
    for (const quotation of candidates) {
      if (stitchRequestIds && !stitchRequestIds.has(quotation.stitch_request_id)) {
        continue;
      }
      if (!this.isQuotationOverdue(quotation, currentMs)) {
        continue;
      }
      assertQuotationTransition(quotation.status, 'expired');
      await this.repos.quotations.update(quotation.id, { status: 'expired' });
      expiredIds.push(quotation.id);
    }

    return {
      expired_count: expiredIds.length,
      expired_quotation_ids: expiredIds,
    };
  }

  async expireOverdueQuotationsForTailor(tailorUserId: number): Promise<ExpireQuotationsResult> {
    const tailor = await this.tailorService.getTailorProfileByUserIdRequired(tailorUserId);
    const requests = await this.repos.stitch_requests.findByTailorId(tailor.id);
    const ids = new Set(requests.map((r) => r.id));
    if (ids.size === 0) {
      return { expired_count: 0, expired_quotation_ids: [] };
    }
    return this.expireOverdueQuotations(ids);
  }

  private async buildView(
    request: StitchRequest,
    prefetchedImages?: StitchDesignImage[],
  ): Promise<StitchRequestView> {
    const [designImages, rawQuotations] = await Promise.all([
      prefetchedImages
        ? Promise.resolve(prefetchedImages)
        : this.repos.stitch_design_images.findByStitchRequestId(request.id),
      this.repos.quotations.findByStitchRequestId(request.id),
    ]);

    let measurementSummary: StitchRequestMeasurementSummary | null = null;
    const profile = await this.measurementService.getProfileSummaryForStitching(
      request.user_id,
      request.measurement_id,
    );
    if (profile) {
      measurementSummary = {
        id: profile.id,
        label: profile.label,
        unit: profile.unit,
        measurements: profile.measurements,
      };
    }

    let tailorSummary: StitchRequestTailorSummary | null = null;
    const tailorView = await this.tailorService.getTailorSummaryById(request.tailor_id);
    if (tailorView) {
      tailorSummary = {
        id: tailorView.tailor.id,
        name: tailorView.name,
        service_area: tailorView.tailor.service_area,
        turnaround_days: tailorView.tailor.turnaround_days,
      };
    }

    let customerName: string | null = null;
    if (this.customerService) {
      try {
        const customerProfile = await this.customerService.getProfile(request.user_id);
        customerName = customerProfile.user.name;
      } catch {
        customerName = null;
      }
    }

    const sortedQuotations = [...rawQuotations].sort((a, b) => b.id - a.id);

    return {
      stitch_request: request,
      design_images: [...designImages].sort((a, b) => a.id - b.id),
      measurement_profile: measurementSummary,
      tailor: tailorSummary,
      customer_name: customerName,
      quotations: sortedQuotations,
      latest_quotation: sortedQuotations[0] ?? null,
    };
  }

  async createRequest(userId: number, dto: CreateStitchRequestDto): Promise<StitchRequestView> {
    const validUrls = validateDesignImageUrls(dto.design_image_urls, this.imageStorage);

    // Enforces ownership + existence of the customer's measurement profile
    const measurementProfile = await this.measurementService.getProfile(userId, dto.measurement_id);

    // Enforces existence + approved status for the selected tailor
    const tailor = await this.tailorService.assertTailorAvailableForStitching(dto.tailor_id);

    const requestRecord = await this.repos.stitch_requests.create({
      user_id: userId,
      tailor_id: tailor.id,
      measurement_id: measurementProfile.id,
      fabric_source: dto.fabric_source,
      status: 'QUOTE_REQUESTED',
    });

    const createdImages: StitchDesignImage[] = [];
    for (const url of validUrls) {
      createdImages.push(
        await this.repos.stitch_design_images.create({
          stitch_request_id: requestRecord.id,
          url,
        }),
      );
    }

    await this.repos.notifications.create({
      user_id: tailor.user_id,
      channel: 'sms',
      message: `New custom stitching quote request #${requestRecord.id} received (${measurementProfile.label}, fabric: ${dto.fabric_source}).`,
      delivery_status: 'sent',
    });

    return this.buildView(requestRecord, createdImages);
  }

  async listCustomerRequests(userId: number): Promise<StitchRequestView[]> {
    const records = await this.repos.stitch_requests.findByUserId(userId);
    if (records.length > 0) {
      await this.expireOverdueQuotations(new Set(records.map((r) => r.id)));
    }
    const sorted = [...records].sort((a, b) => b.id - a.id);
    const views: StitchRequestView[] = [];
    for (const record of sorted) {
      views.push(await this.buildView(record));
    }
    return views;
  }

  async getCustomerRequest(userId: number, requestId: number): Promise<StitchRequestView> {
    const record = await this.repos.stitch_requests.findById(requestId);
    if (!record || record.user_id !== userId) {
      throw new NotFoundError('Stitching request not found');
    }
    await this.expireOverdueQuotations(new Set([record.id]));
    return this.buildView(record);
  }

  async listTailorRequests(tailorUserId: number): Promise<StitchRequestView[]> {
    const tailor = await this.tailorService.getTailorProfileByUserIdRequired(tailorUserId);
    const records = await this.repos.stitch_requests.findByTailorId(tailor.id);
    if (records.length > 0) {
      await this.expireOverdueQuotations(new Set(records.map((r) => r.id)));
    }
    const sorted = [...records].sort((a, b) => b.id - a.id);
    const views: StitchRequestView[] = [];
    for (const record of sorted) {
      views.push(await this.buildView(record));
    }
    return views;
  }

  async getTailorRequest(tailorUserId: number, requestId: number): Promise<StitchRequestView> {
    const tailor = await this.tailorService.getTailorProfileByUserIdRequired(tailorUserId);
    const record = await this.repos.stitch_requests.findById(requestId);
    if (!record || record.tailor_id !== tailor.id) {
      throw new NotFoundError('Stitching request not found');
    }
    await this.expireOverdueQuotations(new Set([record.id]));
    return this.buildView(record);
  }

  async sendQuotation(
    tailorUserId: number,
    requestId: number,
    dto: CreateQuotationDto,
  ): Promise<StitchRequestView> {
    const tailor = await this.tailorService.assertApprovedTailorForUser(tailorUserId);
    const requestRecord = await this.repos.stitch_requests.findById(requestId);
    if (!requestRecord || requestRecord.tailor_id !== tailor.id) {
      throw new NotFoundError('Stitching request not found');
    }

    assertStitchQuoteTransition(requestRecord.status, 'QUOTED');
    const { promised_date, expires_at } = validateQuotationDates(
      dto.promised_date,
      dto.expires_at,
      this.now(),
    );

    const quotation = await this.repos.quotations.create({
      stitch_request_id: requestRecord.id,
      price_paise: dto.price_paise,
      promised_date,
      expires_at,
      status: 'sent',
    });

    const updatedRequest = (await this.repos.stitch_requests.update(requestRecord.id, {
      status: 'QUOTED',
    })) ?? {
      ...requestRecord,
      status: 'QUOTED' as const,
    };

    const advancePaise = calculateAdvancePaise(quotation.price_paise);
    await this.repos.notifications.create({
      user_id: requestRecord.user_id,
      channel: 'sms',
      message: `Quotation #${quotation.id} sent for stitching request #${requestRecord.id}: total ₹${(
        quotation.price_paise / 100
      ).toFixed(
        2,
      )} (50% advance ₹${(advancePaise / 100).toFixed(2)}), promised by ${promised_date}.`,
      delivery_status: 'sent',
    });

    return this.buildView(updatedRequest);
  }

  async acceptQuotation(
    customerUserId: number,
    requestId: number,
    quotationId: number,
  ): Promise<StitchRequestView> {
    const requestRecord = await this.repos.stitch_requests.findById(requestId);
    if (!requestRecord || requestRecord.user_id !== customerUserId) {
      throw new NotFoundError('Stitching request not found');
    }

    const quotation = await this.repos.quotations.findById(quotationId);
    if (!quotation || quotation.stitch_request_id !== requestRecord.id) {
      throw new NotFoundError('Quotation not found');
    }

    if (this.isQuotationOverdue(quotation, this.now().getTime())) {
      assertQuotationTransition(quotation.status, 'expired');
      await this.repos.quotations.update(quotation.id, { status: 'expired' });
      throw new ConflictError('Quotation has expired and cannot be accepted');
    }

    if (quotation.status === 'expired') {
      throw new ConflictError('Quotation has expired and cannot be accepted');
    }

    assertQuotationTransition(quotation.status, 'accepted');
    assertStitchQuoteTransition(requestRecord.status, 'ACCEPTED');

    await this.repos.quotations.update(quotation.id, { status: 'accepted' });
    const updatedRequest = (await this.repos.stitch_requests.update(requestRecord.id, {
      status: 'ACCEPTED',
    })) ?? {
      ...requestRecord,
      status: 'ACCEPTED' as const,
    };

    const tailorView = await this.tailorService.getTailorSummaryById(requestRecord.tailor_id);
    if (tailorView) {
      await this.repos.notifications.create({
        user_id: tailorView.tailor.user_id,
        channel: 'sms',
        message: `Customer accepted quotation #${quotation.id} for stitching request #${requestRecord.id}. Status is now ACCEPTED.`,
        delivery_status: 'sent',
      });
    }

    return this.buildView(updatedRequest);
  }

  async declineQuotation(
    customerUserId: number,
    requestId: number,
    quotationId: number,
  ): Promise<StitchRequestView> {
    const requestRecord = await this.repos.stitch_requests.findById(requestId);
    if (!requestRecord || requestRecord.user_id !== customerUserId) {
      throw new NotFoundError('Stitching request not found');
    }

    const quotation = await this.repos.quotations.findById(quotationId);
    if (!quotation || quotation.stitch_request_id !== requestRecord.id) {
      throw new NotFoundError('Quotation not found');
    }

    if (this.isQuotationOverdue(quotation, this.now().getTime())) {
      assertQuotationTransition(quotation.status, 'expired');
      await this.repos.quotations.update(quotation.id, { status: 'expired' });
      throw new ConflictError('Quotation has already expired');
    }

    assertQuotationTransition(quotation.status, 'declined');
    await this.repos.quotations.update(quotation.id, { status: 'declined' });

    const tailorView = await this.tailorService.getTailorSummaryById(requestRecord.tailor_id);
    if (tailorView) {
      await this.repos.notifications.create({
        user_id: tailorView.tailor.user_id,
        channel: 'sms',
        message: `Customer declined quotation #${quotation.id} for stitching request #${requestRecord.id}.`,
        delivery_status: 'sent',
      });
    }

    return this.buildView(requestRecord);
  }

  /**
   * Resolves an ACCEPTED stitching request and its accepted quotation for Stage 24 order placement.
   */
  async getAcceptedQuotationForOrder(
    customerUserId: number,
    stitchRequestId: number,
  ): Promise<AcceptedQuotationForOrder> {
    const requestRecord = await this.repos.stitch_requests.findById(stitchRequestId);
    if (!requestRecord || requestRecord.user_id !== customerUserId) {
      throw new NotFoundError('Stitching request not found');
    }
    if (requestRecord.order_id != null) {
      throw new ConflictError(
        `An order (#${requestRecord.order_id}) has already been placed for stitching request #${stitchRequestId}`,
      );
    }
    if (requestRecord.status !== 'ACCEPTED') {
      throw new ConflictError(
        `Stitching request #${stitchRequestId} must have status ACCEPTED before placing an order (current: ${requestRecord.status})`,
      );
    }

    const quotations = await this.repos.quotations.findByStitchRequestId(requestRecord.id);
    const acceptedQuotation = quotations.find((q) => q.status === 'accepted');
    if (!acceptedQuotation) {
      throw new ConflictError(
        `Accepted quotation not found for stitching request #${stitchRequestId}`,
      );
    }

    const tailor = await this.tailorService.assertTailorAvailableForStitching(
      requestRecord.tailor_id,
    );
    const summary = await this.tailorService.getTailorSummaryById(tailor.id);
    const advancePaise = calculateAdvancePaise(acceptedQuotation.price_paise);

    return {
      stitch_request_id: requestRecord.id,
      user_id: requestRecord.user_id,
      tailor_id: requestRecord.tailor_id,
      tailor_user_id: tailor.user_id,
      tailor_name: summary?.name ?? `Tailor #${tailor.id}`,
      measurement_id: requestRecord.measurement_id,
      fabric_source: requestRecord.fabric_source,
      quotation_id: acceptedQuotation.id,
      price_paise: acceptedQuotation.price_paise,
      advance_paise: advancePaise,
      balance_paise: acceptedQuotation.price_paise - advancePaise,
      promised_date: acceptedQuotation.promised_date,
    };
  }

  async attachOrderToStitchRequest(stitchRequestId: number, orderId: number): Promise<void> {
    await this.repos.stitch_requests.update(stitchRequestId, { order_id: orderId });
  }

  async clearOrderFromStitchRequest(stitchRequestId: number): Promise<void> {
    await this.repos.stitch_requests.update(stitchRequestId, { order_id: null });
  }

  async listRequestsByOrderId(orderId: number): Promise<StitchRequestView[]> {
    const records = await this.repos.stitch_requests.findWhere((req) => req.order_id === orderId);
    const views: StitchRequestView[] = [];
    for (const record of records) {
      views.push(await this.buildView(record));
    }
    return views;
  }

  async getTailorUserIdForOrder(orderId: number): Promise<number | null> {
    const records = await this.repos.stitch_requests.findWhere((req) => req.order_id === orderId);
    const first = records[0];
    if (!first) {
      return null;
    }
    const summary = await this.tailorService.getTailorSummaryById(first.tailor_id);
    return summary?.tailor.user_id ?? null;
  }

  async updateProgress(
    tailorUserId: number,
    requestId: number,
    stage: 'CUTTING' | 'STITCHING' | 'QUALITY_CHECK' | 'READY',
  ) {
    const tailor = await this.tailorService.assertApprovedTailorForUser(tailorUserId);
    const requestRecord = await this.repos.stitch_requests.findById(requestId);
    if (!requestRecord || requestRecord.tailor_id !== tailor.id) {
      throw new NotFoundError('Stitching request not found');
    }

    assertStitchQuoteTransition(requestRecord.status, stage);
    const updated = (await this.repos.stitch_requests.update(requestRecord.id, {
      status: stage,
    })) ?? {
      ...requestRecord,
      status: stage,
    };

    const progress = await this.repos.stitch_progress.create({
      stitch_request_id: requestRecord.id,
      stage,
      at: this.now().toISOString(),
    });

    await this.repos.notifications.create({
      user_id: requestRecord.user_id,
      channel: 'sms',
      message: `Stitching request #${requestRecord.id} moved to ${stage}.`,
      delivery_status: 'sent',
    });

    const view = await this.buildView(updated);
    return {
      ...view,
      latest_progress: progress,
    };
  }

  async handleReworkRequest(
    tailorUserId: number,
    returnRequestId: number,
    status: 'rework_in_progress' | 'rework_completed',
    note?: string,
  ) {
    const tailor = await this.tailorService.assertApprovedTailorForUser(tailorUserId);
    const rework = await this.repos.return_requests.findById(returnRequestId);
    if (!rework) {
      throw new NotFoundError('Rework request not found');
    }

    const linkedRequests = await this.repos.stitch_requests.findWhere(
      (req) => req.order_id === rework.order_id && req.tailor_id === tailor.id,
    );
    if (linkedRequests.length === 0) {
      throw new NotFoundError('Rework request not found');
    }

    const updated = (await this.repos.return_requests.update(rework.id, { status })) ?? {
      ...rework,
      status,
    };

    await this.repos.notifications.create({
      user_id: rework.user_id,
      channel: 'sms',
      message: `Tailor updated rework request #${rework.id} for order #${rework.order_id} to ${status}${note ? `: ${note}` : ''}.`,
      delivery_status: 'sent',
    });

    return updated;
  }
}
