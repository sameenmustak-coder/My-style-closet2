import {
  type ApprovalStatus,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../shared/index.ts';
import type {
  Tailor,
  TailorService as TailorServiceRecord,
} from '../../../shared/repository/entities.ts';
import type { TailorRepositories } from '../repository/tailor.repository.ts';
import {
  type TailorServiceInput,
  type UpsertTailorProfileDto,
  validateServiceList,
} from '../schema/tailor.schema.ts';

export interface TailorProfileView {
  tailor: Tailor;
  name: string;
  /** Derived from configured tailor_services entries (04_Database_Design.md §5). */
  skills: string[];
  services: TailorServiceRecord[];
}

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  pending: ['approved', 'rejected'],
  approved: ['suspended'],
  rejected: ['approved'],
  suspended: ['approved'],
};

export class TailorService {
  private readonly repos: TailorRepositories;

  constructor(repos: TailorRepositories) {
    this.repos = repos;
  }

  private async getTailorByUserId(userId: number): Promise<Tailor | null> {
    const records = await this.repos.tailors.findWhere((t) => t.user_id === userId);
    return records[0] ?? null;
  }

  private async buildView(tailor: Tailor): Promise<TailorProfileView> {
    const [user, services] = await Promise.all([
      this.repos.users.findById(tailor.user_id),
      this.repos.tailor_services.findWhere((s) => s.tailor_id === tailor.id),
    ]);
    return {
      tailor,
      name: user?.name ?? '',
      skills: services.map((s) => s.garment_type),
      services: services.sort((a, b) => a.id - b.id),
    };
  }

  private async buildViewsBatch(tailors: Tailor[]): Promise<TailorProfileView[]> {
    if (tailors.length === 0) {
      return [];
    }
    const tailorIds = new Set(tailors.map((t) => t.id));
    const [allUsers, allServices] = await Promise.all([
      this.repos.users.findAll(),
      this.repos.tailor_services.findAll(),
    ]);
    const userNameById = new Map(allUsers.map((u) => [u.id, u.name]));
    const servicesByTailor = new Map<number, TailorServiceRecord[]>();
    for (const service of allServices) {
      if (!tailorIds.has(service.tailor_id)) continue;
      const list = servicesByTailor.get(service.tailor_id);
      if (list) {
        list.push(service);
      } else {
        servicesByTailor.set(service.tailor_id, [service]);
      }
    }

    return tailors.map((tailor) => {
      const services = (servicesByTailor.get(tailor.id) ?? []).sort((a, b) => a.id - b.id);
      return {
        tailor,
        name: userNameById.get(tailor.user_id) ?? '',
        skills: services.map((s) => s.garment_type),
        services,
      };
    });
  }

  private async replaceTailorServicesInternal(
    tailorId: number,
    items: TailorServiceInput[],
  ): Promise<TailorServiceRecord[]> {
    const existing = await this.repos.tailor_services.findWhere((s) => s.tailor_id === tailorId);
    for (const old of existing) {
      await this.repos.tailor_services.delete(old.id);
    }

    const created: TailorServiceRecord[] = [];
    for (const item of items) {
      created.push(
        await this.repos.tailor_services.create({
          tailor_id: tailorId,
          garment_type: item.garment_type,
          base_price_paise: item.base_price_paise,
        }),
      );
    }
    return created;
  }

  private async transitionStatus(options: {
    tailorId: number;
    targetStatus: ApprovalStatus;
    adminUserId: number;
    reason: string | null;
    auditAction: string;
  }): Promise<TailorProfileView> {
    const tailor = await this.repos.tailors.findById(options.tailorId);
    if (!tailor) {
      throw new NotFoundError('Tailor not found');
    }

    if (!ALLOWED_TRANSITIONS[tailor.status].includes(options.targetStatus)) {
      throw new ConflictError(
        `Cannot transition tailor status from ${tailor.status} to ${options.targetStatus}`,
      );
    }

    const updated = await this.repos.tailors.update(tailor.id, { status: options.targetStatus });
    if (!updated) {
      throw new NotFoundError('Tailor not found');
    }

    await this.repos.audit_logs.create({
      user_id: options.adminUserId,
      action: options.auditAction,
      entity: 'tailors',
      entity_id: tailor.id,
    });

    const reasonSuffix = options.reason ? ` Reason: ${options.reason}` : '';
    await this.repos.notifications.create({
      user_id: tailor.user_id,
      channel: 'sms',
      message: `Your tailor account status is now ${options.targetStatus}.${reasonSuffix}`,
      delivery_status: 'sent',
    });

    return this.buildView(updated);
  }

  async upsertProfile(userId: number, input: UpsertTailorProfileDto): Promise<TailorProfileView> {
    const validatedServices =
      input.services !== undefined ? validateServiceList(input.services) : undefined;

    let tailor = await this.getTailorByUserId(userId);
    if (!tailor) {
      tailor = await this.repos.tailors.create({
        user_id: userId,
        status: 'pending',
        turnaround_days: input.turnaround_days,
        service_area: input.service_area,
        rating_avg: 0,
      });
    } else {
      const updated = await this.repos.tailors.update(tailor.id, {
        turnaround_days: input.turnaround_days,
        service_area: input.service_area,
        ...(tailor.status === 'rejected' ? { status: 'pending' as ApprovalStatus } : {}),
      });
      if (updated) {
        tailor = updated;
      }
    }

    if (validatedServices !== undefined) {
      await this.replaceTailorServicesInternal(tailor.id, validatedServices);
    }

    return this.buildView(tailor);
  }

  async getMyProfile(userId: number): Promise<TailorProfileView> {
    const tailor = await this.getTailorByUserId(userId);
    if (!tailor) {
      throw new NotFoundError('Tailor profile not found');
    }
    return this.buildView(tailor);
  }

  async replaceMyServices(userId: number, rawServices: unknown[]): Promise<TailorProfileView> {
    const tailor = await this.getTailorByUserId(userId);
    if (!tailor) {
      throw new NotFoundError('Tailor profile not found. Complete profile setup first.');
    }
    const items = validateServiceList(rawServices);
    await this.replaceTailorServicesInternal(tailor.id, items);
    return this.buildView(tailor);
  }

  async listApprovedTailors(filters?: {
    serviceArea?: string;
    skill?: string;
  }): Promise<TailorProfileView[]> {
    const approved = await this.repos.tailors.findWhere((t) => t.status === 'approved');
    const areaQuery = filters?.serviceArea?.trim().toLowerCase();
    const skillQuery = filters?.skill?.trim().toLowerCase();

    const areaFiltered = areaQuery
      ? approved.filter((tailor) => tailor.service_area.toLowerCase().includes(areaQuery))
      : approved;
    const views = await this.buildViewsBatch(areaFiltered);
    return skillQuery
      ? views.filter((view) => view.skills.some((s) => s.toLowerCase().includes(skillQuery)))
      : views;
  }

  async getApprovedTailorById(tailorId: number): Promise<TailorProfileView> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor || tailor.status !== 'approved') {
      throw new NotFoundError('Tailor not found');
    }
    return this.buildView(tailor);
  }

  async listTailorsForAdmin(statusFilter?: ApprovalStatus): Promise<TailorProfileView[]> {
    const tailors = statusFilter
      ? await this.repos.tailors.findWhere((t) => t.status === statusFilter)
      : await this.repos.tailors.findAll();
    return this.buildViewsBatch(tailors);
  }

  async approveTailor(tailorId: number, adminUserId: number): Promise<TailorProfileView> {
    return this.transitionStatus({
      tailorId,
      targetStatus: 'approved',
      adminUserId,
      reason: null,
      auditAction: 'tailor_approved',
    });
  }

  async rejectTailor(
    tailorId: number,
    adminUserId: number,
    reason: string,
  ): Promise<TailorProfileView> {
    return this.transitionStatus({
      tailorId,
      targetStatus: 'rejected',
      adminUserId,
      reason,
      auditAction: 'tailor_rejected',
    });
  }

  async suspendTailor(
    tailorId: number,
    adminUserId: number,
    reason: string,
  ): Promise<TailorProfileView> {
    return this.transitionStatus({
      tailorId,
      targetStatus: 'suspended',
      adminUserId,
      reason,
      auditAction: 'tailor_suspended',
    });
  }

  /**
   * Reusable cross-module guard for custom stitching requests (Stage 17+).
   * Ensures only approved tailors can be selected.
   */
  async assertTailorAvailableForStitching(tailorId: number): Promise<Tailor> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor) {
      throw new NotFoundError('Tailor not found');
    }
    if (tailor.status !== 'approved') {
      throw new ForbiddenError(
        `Tailor must be approved before accepting stitching requests (current status: ${tailor.status})`,
      );
    }
    return tailor;
  }

  /**
   * Cross-module summary lookup for displaying an assigned tailor on existing stitch requests.
   */
  async getTailorSummaryById(tailorId: number): Promise<TailorProfileView | null> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor) {
      return null;
    }
    return this.buildView(tailor);
  }

  /**
   * Cross-module lookup for resolving the authenticated tailor user's tailor entity.
   */
  async getTailorProfileByUserIdRequired(userId: number): Promise<Tailor> {
    const tailor = await this.getTailorByUserId(userId);
    if (!tailor) {
      throw new NotFoundError('Tailor profile not found');
    }
    return tailor;
  }

  /**
   * Cross-module guard ensuring only approved tailors can send quotations or update stitching jobs.
   */
  async assertApprovedTailorForUser(userId: number): Promise<Tailor> {
    const tailor = await this.getTailorProfileByUserIdRequired(userId);
    if (tailor.status !== 'approved') {
      throw new ForbiddenError(
        `Tailor account must be approved before sending quotations (current status: ${tailor.status})`,
      );
    }
    return tailor;
  }
}
