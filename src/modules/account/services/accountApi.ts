import type {
  Address,
  Banner,
  Category,
  Coupon,
  MeasurementProfile,
  Notification,
  Payment,
  Payout,
  Product,
  ProductImage,
  ProductVariant,
  Review,
  Seller,
  Shipment,
  Shop,
  Tailor,
  TailorService as TailorServiceRecord,
} from '../../../shared/repository/entities.ts';
import type { ApprovalStatus, OrderStatus, StitchingStatus } from '../../../shared/constants.ts';
import type {
  AuthSessionResult,
  DemoLoginRole,
  LoginPortalRole,
  PublicRegisterRole,
} from '../../auth/schema/auth.schema.ts';
import type {
  CreateAddressDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from '../../customer/schema/customer.schema.ts';
import type { CartView } from '../../cart/schema/cart.schema.ts';
import type { CustomerProfileView } from '../../customer/service/customer.service.ts';
import type {
  ConvertMeasurementsDto,
  CreateMeasurementProfileDto,
  MeasurementGuideView,
  MeasurementUnit,
  UpdateMeasurementProfileDto,
} from '../../measurements/schema/measurement.schema.ts';
import type {
  CreateSellerOfferDto,
  EvaluateOfferRequestDto,
  OfferEvaluationResult,
  PublicOfferView,
} from '../../offers/schema/offer.schema.ts';
import type {
  CancelOrderDto,
  OrderDetailView,
  OrderPlacementResult,
  OrderPreviewResult,
  PlaceOrderDto,
  PreviewOrderDto,
  ProcessReturnConditionDto,
  RequestReturnDto,
  RequestReworkDto,
  ResolveDisputeDto,
} from '../../orders/schema/order.schema.ts';
import type {
  CreateReviewDto,
  ProductReviewsSummary,
  ReviewView,
} from '../../reviews/service/review.service.ts';
import type {
  HandlePaymentCallbackResult,
  InitiatePaymentDto,
  InitiatePaymentResult,
  SandboxCompletePaymentDto,
} from '../../payments/schema/payment.schema.ts';
import type {
  CalculatePriceRequestDto,
  PriceCalculationResult,
  PricingSettings,
} from '../../pricing/schema/pricing.schema.ts';
import type {
  CreateQuotationDto,
  CreateStitchRequestDto,
  ExpireQuotationsResult,
  StitchRequestView,
  UploadedDesignImageResult,
} from '../../stitching/schema/stitching.schema.ts';
import type { TailorProfileView } from '../../tailors/service/tailor.service.ts';
import type {
  ReplaceServicesDto,
  UpsertTailorProfileDto,
} from '../../tailors/schema/tailor.schema.ts';
import type { WishlistItemView } from '../../wishlist/schema/wishlist.schema.ts';
import type {
  AdminCustomerRow,
  AdminOverviewPayload,
  AdminProductRow,
  DisputeItemView,
} from '../../admin/schema/admin.schema.ts';
import type {
  PackingSlipView,
  SellerDashboardView,
  TailorDashboardView,
} from '../../dashboard/schema/dashboard.schema.ts';
import type {
  CreateOwnProductDto,
  OwnProductMarginReportView,
  OwnProductView,
} from '../../own-products/schema/ownProducts.schema.ts';
import type {
  CreateShopDto,
  PublicSellerDirectoryItem,
  SellerOnboardingDto,
  SellerStatusHistoryEntry,
} from '../../sellers/schema/seller.schema.ts';
import type { SellerOverview } from '../../sellers/service/seller.service.ts';
import type {
  CreateProductDto,
  CreateVariantDto,
  ProductWithDetails,
  UpdateProductDto,
} from '../../catalogue/schema/product.schema.ts';
import type { CreateShipmentDto } from '../../shipping/schema/shipping.schema.ts';
import {
  buildStoredSession,
  clearSession,
  isSessionExpired,
  saveSession,
  type StoredSession,
} from './sessionStore.ts';

export class SessionExpiredError extends Error {
  constructor(message = 'Your session expired. Please sign in again.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

export class AccountApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AccountApiError';
    this.status = status;
  }
}

interface ApiEnvelope<T> {
  data?: T;
  error?: { message?: string };
}

async function parseEnvelope<T>(res: Response, fallbackMessage: string): Promise<T> {
  let body: ApiEnvelope<T> = {};
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    body = {};
  }
  if (!res.ok || body.data === undefined) {
    if (res.status >= 500 && !body.error?.message) {
      throw new AccountApiError(
        'A server error occurred. Please try again in a moment.',
        res.status,
      );
    }
    throw new AccountApiError(body.error?.message ?? fallbackMessage, res.status);
  }
  return body.data;
}

export interface AccountApiClientOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  onSessionUpdate?: (session: StoredSession) => void;
  onSessionExpired?: () => void;
}

export function normalizeImageUploadMime(file: Pick<File, 'name' | 'type'>): string {
  const declared = (file.type || '').split(';')[0].trim().toLowerCase();
  if (declared === 'image/jpg' || declared === 'image/jpeg') {
    return 'image/jpeg';
  }
  if (declared === 'image/png' || declared === 'image/webp') {
    return declared;
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (lowerName.endsWith('.png')) {
    return 'image/png';
  }
  if (lowerName.endsWith('.webp')) {
    return 'image/webp';
  }
  return declared || 'application/octet-stream';
}

export class AccountApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly hasCustomFetch: boolean;
  private readonly now: () => number;
  private readonly onSessionUpdate?: (session: StoredSession) => void;
  private readonly onSessionExpired?: () => void;

  constructor(options: AccountApiClientOptions = {}) {
    this.hasCustomFetch = Boolean(options.fetchImpl);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? (() => Date.now());
    this.onSessionUpdate = options.onSessionUpdate;
    this.onSessionExpired = options.onSessionExpired;
  }

  private expireNow(): never {
    clearSession();
    this.onSessionExpired?.();
    throw new SessionExpiredError();
  }

  private store(result: AuthSessionResult): StoredSession {
    const stored = buildStoredSession(result, this.now());
    saveSession(stored);
    this.onSessionUpdate?.(stored);
    return stored;
  }

  private async safeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(input, init);
    } catch {
      throw new AccountApiError(
        'Unable to reach the server. Please check your connection and try again.',
        0,
      );
    }
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    role?: PublicRegisterRole;
  }): Promise<StoredSession> {
    const res = await this.safeFetch('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.password,
        role: input.role ?? 'customer',
        device: 'web',
      }),
    });
    const data = await parseEnvelope<AuthSessionResult>(res, 'Unable to create account.');
    return this.store(data);
  }

  async loginWithPassword(
    email: string,
    password: string,
    expectedRole?: LoginPortalRole,
  ): Promise<StoredSession> {
    const res = await this.safeFetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
        ...(expectedRole ? { expectedRole } : {}),
        device: 'web',
      }),
    });
    const data = await parseEnvelope<AuthSessionResult>(
      res,
      'Unable to login right now. Please try again.',
    );
    return this.store(data);
  }

  async loginDemoAccount(role: DemoLoginRole): Promise<StoredSession> {
    const res = await this.safeFetch('/api/v1/auth/demo-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, device: 'web' }),
    });
    const data = await parseEnvelope<AuthSessionResult>(
      res,
      'Unable to start demo login right now. Please try again.',
    );
    return this.store(data);
  }

  async getCurrentUser(
    session: StoredSession | null,
  ): Promise<{ user: StoredSession['user']; approvalStatus: string | null }> {
    return this.authorizedFetch<{ user: StoredSession['user']; approvalStatus: string | null }>(
      session,
      '/api/v1/auth/me',
      { method: 'GET' },
      'Unable to verify session.',
    );
  }

  async requestOtp(email: string): Promise<{ message: string }> {
    const res = await this.fetchImpl('/api/v1/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    return parseEnvelope<{ message: string }>(res, 'Unable to send OTP right now.');
  }

  async verifyOtp(email: string, otp: string): Promise<StoredSession> {
    const res = await this.fetchImpl('/api/v1/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        device: 'web',
      }),
    });
    const data = await parseEnvelope<AuthSessionResult>(res, 'Invalid or expired OTP.');
    return this.store(data);
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const res = await this.fetchImpl('/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    return parseEnvelope<{ message: string }>(
      res,
      'Unable to send password reset instructions right now.',
    );
  }

  async resetPassword(input: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<{ reset: true; message: string }> {
    const res = await this.fetchImpl('/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: input.email.trim().toLowerCase(),
        code: input.code.trim(),
        newPassword: input.newPassword,
      }),
    });
    return parseEnvelope<{ reset: true; message: string }>(
      res,
      'Unable to reset password.',
    );
  }

  async logout(session: StoredSession | null): Promise<void> {
    if (session && !isSessionExpired(session, this.now())) {
      try {
        await this.fetchImpl('/api/v1/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
      } catch {
        // Clear local session regardless of network failure.
      }
    }
    clearSession();
  }

  private async tryRefresh(session: StoredSession): Promise<StoredSession | null> {
    try {
      const res = await this.fetchImpl('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!res.ok) {
        return null;
      }
      const body = (await res.json()) as ApiEnvelope<AuthSessionResult>;
      if (!body.data) {
        return null;
      }
      return this.store(body.data);
    } catch {
      return null;
    }
  }

  private async authorizedFetch<T>(
    session: StoredSession | null,
    url: string,
    init: RequestInit,
    fallbackMessage: string,
  ): Promise<T> {
    if (!session || isSessionExpired(session, this.now())) {
      const refreshed = session ? await this.tryRefresh(session) : null;
      if (!refreshed) {
        this.expireNow();
      }
      session = refreshed;
    }

    const doRequest = (accessToken: string) =>
      this.fetchImpl(url, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${accessToken}`,
        },
      });

    let res = await doRequest(session.accessToken);
    if (res.status === 401) {
      const refreshed = await this.tryRefresh(session);
      if (!refreshed) {
        this.expireNow();
      }
      res = await doRequest(refreshed.accessToken);
      if (res.status === 401) {
        this.expireNow();
      }
    }

    return parseEnvelope<T>(res, fallbackMessage);
  }

  private sendXhrUpload<T>(
    url: string,
    method: 'POST' | 'PUT',
    accessToken: string,
    file: File,
    contentType: string,
    onProgress?: (percent: number) => void,
  ): Promise<{ status: number; data?: T; errorMessage?: string }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url, true);
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      xhr.setRequestHeader('Content-Type', contentType);
      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
          }
        };
      }
      xhr.onload = () => {
        let body: ApiEnvelope<T> = {};
        try {
          body = JSON.parse(xhr.responseText || '{}') as ApiEnvelope<T>;
        } catch {
          body = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && body.data !== undefined) {
          onProgress?.(100);
          resolve({ status: xhr.status, data: body.data });
        } else {
          resolve({ status: xhr.status, errorMessage: body.error?.message });
        }
      };
      xhr.onerror = () => {
        reject(new AccountApiError('Network error while uploading image.', 0));
      };
      xhr.onabort = () => {
        reject(new AccountApiError('Image upload was cancelled.', 0));
      };
      xhr.send(file);
    });
  }

  private async authorizedBinaryUpload<T>(
    session: StoredSession | null,
    url: string,
    method: 'POST' | 'PUT',
    file: File,
    fallbackMessage: string,
    onProgress?: (percent: number) => void,
  ): Promise<T> {
    const contentType = normalizeImageUploadMime(file);

    if (this.hasCustomFetch || typeof XMLHttpRequest === 'undefined') {
      onProgress?.(25);
      const data = await this.authorizedFetch<T>(
        session,
        url,
        {
          method,
          headers: { 'Content-Type': contentType },
          body: file,
        },
        fallbackMessage,
      );
      onProgress?.(100);
      return data;
    }

    if (!session || isSessionExpired(session, this.now())) {
      const refreshed = session ? await this.tryRefresh(session) : null;
      if (!refreshed) {
        this.expireNow();
      }
      session = refreshed;
    }

    let result = await this.sendXhrUpload<T>(
      url,
      method,
      session.accessToken,
      file,
      contentType,
      onProgress,
    );
    if (result.status === 401) {
      const refreshed = await this.tryRefresh(session);
      if (!refreshed) {
        this.expireNow();
      }
      result = await this.sendXhrUpload<T>(
        url,
        method,
        refreshed.accessToken,
        file,
        contentType,
        onProgress,
      );
      if (result.status === 401) {
        this.expireNow();
      }
    }

    if (result.data === undefined) {
      throw new AccountApiError(result.errorMessage ?? fallbackMessage, result.status);
    }
    return result.data;
  }

  getProfile(session: StoredSession | null): Promise<CustomerProfileView> {
    return this.authorizedFetch<CustomerProfileView>(
      session,
      '/api/v1/customer/profile',
      { method: 'GET' },
      'Unable to load profile.',
    );
  }

  updateProfile(
    session: StoredSession | null,
    dto: UpdateProfileDto,
  ): Promise<CustomerProfileView> {
    return this.authorizedFetch<CustomerProfileView>(
      session,
      '/api/v1/customer/profile',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update profile.',
    );
  }

  listAddresses(session: StoredSession | null): Promise<Address[]> {
    return this.authorizedFetch<Address[]>(
      session,
      '/api/v1/customer/addresses',
      { method: 'GET' },
      'Unable to load addresses.',
    );
  }

  addAddress(session: StoredSession | null, dto: CreateAddressDto): Promise<Address> {
    return this.authorizedFetch<Address>(
      session,
      '/api/v1/customer/addresses',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to save address.',
    );
  }

  updateAddress(
    session: StoredSession | null,
    id: number,
    dto: UpdateAddressDto,
  ): Promise<Address> {
    return this.authorizedFetch<Address>(
      session,
      `/api/v1/customer/addresses/${id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update address.',
    );
  }

  setDefaultAddress(session: StoredSession | null, id: number): Promise<Address> {
    return this.authorizedFetch<Address>(
      session,
      `/api/v1/customer/addresses/${id}/default`,
      { method: 'PATCH' },
      'Unable to update default address.',
    );
  }

  deleteAddress(session: StoredSession | null, id: number): Promise<{ deleted: true }> {
    return this.authorizedFetch<{ deleted: true }>(
      session,
      `/api/v1/customer/addresses/${id}`,
      { method: 'DELETE' },
      'Unable to delete address.',
    );
  }

  listWishlist(session: StoredSession | null): Promise<WishlistItemView[]> {
    return this.authorizedFetch<WishlistItemView[]>(
      session,
      '/api/v1/wishlist',
      { method: 'GET' },
      'Unable to load wishlist.',
    );
  }

  addToWishlist(session: StoredSession | null, productId: number): Promise<WishlistItemView> {
    return this.authorizedFetch<WishlistItemView>(
      session,
      '/api/v1/wishlist',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId }),
      },
      'Unable to add item to wishlist.',
    );
  }

  removeFromWishlist(
    session: StoredSession | null,
    productId: number,
  ): Promise<{ removed: true; product_id: number }> {
    return this.authorizedFetch<{ removed: true; product_id: number }>(
      session,
      `/api/v1/wishlist/${productId}`,
      { method: 'DELETE' },
      'Unable to remove item from wishlist.',
    );
  }

  getCart(session: StoredSession | null): Promise<CartView> {
    return this.authorizedFetch<CartView>(
      session,
      '/api/v1/cart',
      { method: 'GET' },
      'Unable to load shopping bag.',
    );
  }

  addToCart(session: StoredSession | null, variantId: number, quantity = 1): Promise<CartView> {
    return this.authorizedFetch<CartView>(
      session,
      '/api/v1/cart/items',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant_id: variantId, quantity }),
      },
      'Unable to add item to bag.',
    );
  }

  updateCartItem(
    session: StoredSession | null,
    variantId: number,
    quantity: number,
  ): Promise<CartView> {
    return this.authorizedFetch<CartView>(
      session,
      `/api/v1/cart/items/${variantId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity }),
      },
      'Unable to update quantity.',
    );
  }

  removeFromCart(session: StoredSession | null, variantId: number): Promise<CartView> {
    return this.authorizedFetch<CartView>(
      session,
      `/api/v1/cart/items/${variantId}`,
      { method: 'DELETE' },
      'Unable to remove item from bag.',
    );
  }

  clearCart(session: StoredSession | null): Promise<CartView> {
    return this.authorizedFetch<CartView>(
      session,
      '/api/v1/cart',
      { method: 'DELETE' },
      'Unable to clear bag.',
    );
  }

  async listActiveOffers(): Promise<PublicOfferView[]> {
    const res = await this.fetchImpl('/api/v1/offers/active', { method: 'GET' });
    return parseEnvelope<PublicOfferView[]>(res, 'Unable to load active offers.');
  }

  evaluateOffer(
    session: StoredSession | null,
    dto: EvaluateOfferRequestDto,
  ): Promise<OfferEvaluationResult> {
    return this.authorizedFetch<OfferEvaluationResult>(
      session,
      '/api/v1/offers/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to evaluate coupon.',
    );
  }

  async getPricingSettings(): Promise<PricingSettings> {
    const res = await this.fetchImpl('/api/v1/pricing/settings', { method: 'GET' });
    return parseEnvelope<PricingSettings>(res, 'Unable to load pricing settings.');
  }

  calculatePrice(
    session: StoredSession | null,
    dto: CalculatePriceRequestDto,
  ): Promise<PriceCalculationResult> {
    return this.authorizedFetch<PriceCalculationResult>(
      session,
      '/api/v1/pricing/calculate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to calculate order total.',
    );
  }

  async getMeasurementGuide(): Promise<MeasurementGuideView> {
    const res = await this.fetchImpl('/api/v1/measurements/guide', { method: 'GET' });
    return parseEnvelope<MeasurementGuideView>(res, 'Unable to load measurement guide.');
  }

  listMeasurementProfiles(
    session: StoredSession | null,
    unit?: MeasurementUnit,
  ): Promise<MeasurementProfile[]> {
    const query = unit ? `?unit=${encodeURIComponent(unit)}` : '';
    return this.authorizedFetch<MeasurementProfile[]>(
      session,
      `/api/v1/customer/measurements${query}`,
      { method: 'GET' },
      'Unable to load measurement profiles.',
    );
  }

  getMeasurementProfile(
    session: StoredSession | null,
    id: number,
    unit?: MeasurementUnit,
  ): Promise<MeasurementProfile> {
    const query = unit ? `?unit=${encodeURIComponent(unit)}` : '';
    return this.authorizedFetch<MeasurementProfile>(
      session,
      `/api/v1/customer/measurements/${id}${query}`,
      { method: 'GET' },
      'Unable to load measurement profile.',
    );
  }

  createMeasurementProfile(
    session: StoredSession | null,
    dto: CreateMeasurementProfileDto,
  ): Promise<MeasurementProfile> {
    return this.authorizedFetch<MeasurementProfile>(
      session,
      '/api/v1/customer/measurements',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to save measurement profile.',
    );
  }

  updateMeasurementProfile(
    session: StoredSession | null,
    id: number,
    dto: UpdateMeasurementProfileDto,
  ): Promise<MeasurementProfile> {
    return this.authorizedFetch<MeasurementProfile>(
      session,
      `/api/v1/customer/measurements/${id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update measurement profile.',
    );
  }

  deleteMeasurementProfile(session: StoredSession | null, id: number): Promise<{ deleted: true }> {
    return this.authorizedFetch<{ deleted: true }>(
      session,
      `/api/v1/customer/measurements/${id}`,
      { method: 'DELETE' },
      'Unable to delete measurement profile.',
    );
  }

  convertMeasurements(
    session: StoredSession | null,
    dto: ConvertMeasurementsDto,
  ): Promise<{ unit: MeasurementUnit; measurements: Record<string, number> }> {
    return this.authorizedFetch<{ unit: MeasurementUnit; measurements: Record<string, number> }>(
      session,
      '/api/v1/customer/measurements/convert',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to convert measurements.',
    );
  }

  async listApprovedTailors(): Promise<TailorProfileView[]> {
    const res = await this.fetchImpl('/api/v1/tailors', { method: 'GET' });
    return parseEnvelope<TailorProfileView[]>(res, 'Unable to load approved tailors.');
  }

  uploadStitchDesignImage(
    session: StoredSession | null,
    data: ArrayBuffer | Uint8Array,
    contentType: string,
  ): Promise<UploadedDesignImageResult> {
    const body = data instanceof Uint8Array ? data : new Uint8Array(data);
    return this.authorizedFetch<UploadedDesignImageResult>(
      session,
      '/api/v1/stitching/designs/upload',
      {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: body as unknown as BodyInit,
      },
      'Unable to upload design image.',
    );
  }

  createStitchRequest(
    session: StoredSession | null,
    dto: CreateStitchRequestDto,
  ): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      '/api/v1/stitching/requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to submit custom stitching request.',
    );
  }

  listStitchRequests(session: StoredSession | null): Promise<StitchRequestView[]> {
    return this.authorizedFetch<StitchRequestView[]>(
      session,
      '/api/v1/stitching/requests',
      { method: 'GET' },
      'Unable to load stitching requests.',
    );
  }

  getStitchRequest(session: StoredSession | null, id: number): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      `/api/v1/stitching/requests/${id}`,
      { method: 'GET' },
      'Unable to load stitching request.',
    );
  }

  acceptStitchQuotation(
    session: StoredSession | null,
    requestId: number,
    quotationId: number,
  ): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      `/api/v1/stitching/requests/${requestId}/quotations/${quotationId}/accept`,
      { method: 'POST' },
      'Unable to accept quotation.',
    );
  }

  declineStitchQuotation(
    session: StoredSession | null,
    requestId: number,
    quotationId: number,
  ): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      `/api/v1/stitching/requests/${requestId}/quotations/${quotationId}/decline`,
      { method: 'POST' },
      'Unable to decline quotation.',
    );
  }

  listTailorStitchRequests(session: StoredSession | null): Promise<StitchRequestView[]> {
    return this.authorizedFetch<StitchRequestView[]>(
      session,
      '/api/v1/stitching/tailor/requests',
      { method: 'GET' },
      'Unable to load assigned stitching requests.',
    );
  }

  getTailorStitchRequest(
    session: StoredSession | null,
    requestId: number,
  ): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      `/api/v1/stitching/tailor/requests/${requestId}`,
      { method: 'GET' },
      'Unable to load assigned stitching request.',
    );
  }

  sendStitchQuotation(
    session: StoredSession | null,
    requestId: number,
    dto: CreateQuotationDto,
  ): Promise<StitchRequestView> {
    return this.authorizedFetch<StitchRequestView>(
      session,
      `/api/v1/stitching/tailor/requests/${requestId}/quotations`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to send quotation.',
    );
  }

  expireTailorQuotations(session: StoredSession | null): Promise<ExpireQuotationsResult> {
    return this.authorizedFetch<ExpireQuotationsResult>(
      session,
      '/api/v1/stitching/tailor/quotations/expire',
      { method: 'POST' },
      'Unable to expire overdue quotations.',
    );
  }

  previewOrder(session: StoredSession | null, dto: PreviewOrderDto): Promise<OrderPreviewResult> {
    return this.authorizedFetch<OrderPreviewResult>(
      session,
      '/api/v1/orders/preview',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to prepare checkout summary.',
    );
  }

  placeOrder(session: StoredSession | null, dto: PlaceOrderDto): Promise<OrderPlacementResult> {
    return this.authorizedFetch<OrderPlacementResult>(
      session,
      '/api/v1/orders',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(dto.idempotency_key ? { 'Idempotency-Key': dto.idempotency_key } : {}),
        },
        body: JSON.stringify(dto),
      },
      'Unable to place order.',
    );
  }

  listOrders(session: StoredSession | null): Promise<OrderDetailView[]> {
    return this.authorizedFetch<OrderDetailView[]>(
      session,
      '/api/v1/orders',
      { method: 'GET' },
      'Unable to load order history.',
    );
  }

  getOrder(session: StoredSession | null, orderId: number): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}`,
      { method: 'GET' },
      'Unable to load order details.',
    );
  }

  initiatePayment(
    session: StoredSession | null,
    dto: InitiatePaymentDto,
  ): Promise<InitiatePaymentResult> {
    return this.authorizedFetch<InitiatePaymentResult>(
      session,
      '/api/v1/payments/initiate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to start payment.',
    );
  }

  sandboxCompletePayment(
    session: StoredSession | null,
    paymentId: number,
    dto: SandboxCompletePaymentDto,
  ): Promise<HandlePaymentCallbackResult> {
    return this.authorizedFetch<HandlePaymentCallbackResult>(
      session,
      `/api/v1/payments/${paymentId}/sandbox-complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to complete payment.',
    );
  }

  listOrderPayments(session: StoredSession | null, orderId: number): Promise<Payment[]> {
    return this.authorizedFetch<Payment[]>(
      session,
      `/api/v1/payments/orders/${orderId}`,
      { method: 'GET' },
      'Unable to load order payments.',
    );
  }

  updateOrderStatus(
    session: StoredSession | null,
    orderId: number,
    status: OrderStatus,
    reason?: string,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
      },
      'Unable to update order status.',
    );
  }

  updateStitchingProgress(
    session: StoredSession | null,
    orderId: number,
    stitchingStatus: StitchingStatus,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/stitching-progress`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stitching_status: stitchingStatus }),
      },
      'Unable to update stitching progress.',
    );
  }

  cancelOrder(
    session: StoredSession | null,
    orderId: number,
    dto: CancelOrderDto = {},
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/cancel`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to cancel order.',
    );
  }

  requestReturn(
    session: StoredSession | null,
    orderId: number,
    dto: RequestReturnDto,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/return`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to submit return request.',
    );
  }

  processReturnCondition(
    session: StoredSession | null,
    orderId: number,
    dto: ProcessReturnConditionDto,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/return-condition`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to process return condition.',
    );
  }

  resolveDispute(
    session: StoredSession | null,
    orderId: number,
    dto: ResolveDisputeDto,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/dispute-decision`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to resolve return dispute.',
    );
  }

  requestRework(
    session: StoredSession | null,
    orderId: number,
    dto: RequestReworkDto,
  ): Promise<OrderDetailView> {
    return this.authorizedFetch<OrderDetailView>(
      session,
      `/api/v1/orders/${orderId}/rework`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to request rework.',
    );
  }

  async getProductReviews(productId: number): Promise<ProductReviewsSummary> {
    const res = await this.fetchImpl(`/api/v1/reviews/products/${productId}`, { method: 'GET' });
    return parseEnvelope<ProductReviewsSummary>(res, 'Unable to load reviews.');
  }

  createReview(session: StoredSession | null, dto: CreateReviewDto): Promise<ReviewView> {
    return this.authorizedFetch<ReviewView>(
      session,
      '/api/v1/reviews',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to submit review.',
    );
  }

  reportReviewAbuse(
    session: StoredSession | null,
    reviewId: number,
    reason?: string,
  ): Promise<ReviewView> {
    return this.authorizedFetch<ReviewView>(
      session,
      `/api/v1/reviews/${reviewId}/abuse`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
      'Unable to report review abuse.',
    );
  }

  getUserNotifications(session: StoredSession | null): Promise<Notification[]> {
    return this.authorizedFetch<Notification[]>(
      session,
      '/api/v1/notifications',
      { method: 'GET' },
      'Unable to load notifications.',
    );
  }

  getNotificationById(session: StoredSession | null, id: number): Promise<Notification> {
    return this.authorizedFetch<Notification>(
      session,
      `/api/v1/notifications/${id}`,
      { method: 'GET' },
      'Unable to load notification details.',
    );
  }

  // --- Public Seller / Boutique Directory ---

  async listSellerDirectory(filters?: {
    q?: string;
    city?: string;
  }): Promise<PublicSellerDirectoryItem[]> {
    const params = new URLSearchParams();
    if (filters?.q?.trim()) params.set('q', filters.q.trim());
    if (filters?.city?.trim()) params.set('city', filters.city.trim());
    const qs = params.toString();
    const res = await this.fetchImpl(`/api/v1/sellers/directory${qs ? `?${qs}` : ''}`, {
      method: 'GET',
    });
    return parseEnvelope<PublicSellerDirectoryItem[]>(res, 'Unable to load sellers directory.');
  }

  async listFlatCategories(): Promise<Category[]> {
    const res = await this.fetchImpl('/api/v1/categories/flat', { method: 'GET' });
    return parseEnvelope<Category[]>(res, 'Unable to load categories.');
  }

  // --- Seller & Tailor Workspace ---

  getSellerDashboard(session: StoredSession | null): Promise<SellerDashboardView> {
    return this.authorizedFetch<SellerDashboardView>(
      session,
      '/api/v1/dashboard/seller',
      { method: 'GET' },
      'Unable to load seller dashboard.',
    );
  }

  getSellerPackingSlip(session: StoredSession | null, orderId: number): Promise<PackingSlipView> {
    return this.authorizedFetch<PackingSlipView>(
      session,
      `/api/v1/dashboard/seller/orders/${orderId}/packing-slip`,
      { method: 'GET' },
      'Unable to load packing slip.',
    );
  }

  generateSellerPayout(session: StoredSession | null): Promise<Payout> {
    return this.authorizedFetch<Payout>(
      session,
      '/api/v1/dashboard/seller/payouts/generate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ include_all_eligible: true }),
      },
      'Unable to generate payout statement.',
    );
  }

  getSellerOverview(session: StoredSession | null): Promise<SellerOverview> {
    return this.authorizedFetch<SellerOverview>(
      session,
      '/api/v1/sellers/me',
      { method: 'GET' },
      'Unable to load seller profile.',
    );
  }

  onboardSeller(session: StoredSession | null, dto: SellerOnboardingDto): Promise<SellerOverview> {
    return this.authorizedFetch<SellerOverview>(
      session,
      '/api/v1/sellers/onboarding',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to save seller onboarding details.',
    );
  }

  createShop(session: StoredSession | null, dto: CreateShopDto): Promise<Shop> {
    return this.authorizedFetch<Shop>(
      session,
      '/api/v1/sellers/shops',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to create shop.',
    );
  }

  getSellerStatusHistory(session: StoredSession | null): Promise<SellerStatusHistoryEntry[]> {
    return this.authorizedFetch<SellerStatusHistoryEntry[]>(
      session,
      '/api/v1/sellers/me/status-history',
      { method: 'GET' },
      'Unable to load seller status history.',
    );
  }

  createSellerOffer(session: StoredSession | null, dto: CreateSellerOfferDto): Promise<Coupon> {
    return this.authorizedFetch<Coupon>(
      session,
      '/api/v1/seller/coupons',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to create shop coupon.',
    );
  }

  toggleSellerOffer(
    session: StoredSession | null,
    offerId: number,
    active: boolean,
  ): Promise<Coupon> {
    return this.authorizedFetch<Coupon>(
      session,
      `/api/v1/seller/coupons/${offerId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      },
      'Unable to update offer status.',
    );
  }

  createSellerPromotion(
    session: StoredSession | null,
    dto: { title: string; image_url: string; target_url?: string },
  ): Promise<Banner> {
    return this.authorizedFetch<Banner>(
      session,
      '/api/v1/dashboard/seller/promotions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to publish promotion banner.',
    );
  }

  listSellerProducts(session: StoredSession | null): Promise<ProductWithDetails[]> {
    return this.authorizedFetch<ProductWithDetails[]>(
      session,
      '/api/v1/seller/products',
      { method: 'GET' },
      'Unable to load seller products.',
    );
  }

  createSellerProduct(
    session: StoredSession | null,
    dto: CreateProductDto,
  ): Promise<ProductWithDetails> {
    return this.authorizedFetch<ProductWithDetails>(
      session,
      '/api/v1/seller/products',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to create product.',
    );
  }

  updateSellerProduct(
    session: StoredSession | null,
    productId: number,
    dto: UpdateProductDto,
  ): Promise<ProductWithDetails> {
    return this.authorizedFetch<ProductWithDetails>(
      session,
      `/api/v1/seller/products/${productId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update product.',
    );
  }

  addSellerProductVariant(
    session: StoredSession | null,
    productId: number,
    dto: CreateVariantDto,
  ): Promise<ProductVariant> {
    return this.authorizedFetch<ProductVariant>(
      session,
      `/api/v1/seller/products/${productId}/variants`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to add product variant.',
    );
  }

  bulkUpdateSellerProducts(
    session: StoredSession | null,
    dto: {
      products?: Array<{
        id: number;
        price_paise?: number;
        status?: 'draft' | 'active' | 'hidden';
      }>;
      variants?: Array<{ id: number; stock?: number }>;
    },
  ): Promise<{ updatedProducts: number; updatedVariants: number }> {
    return this.authorizedFetch<{ updatedProducts: number; updatedVariants: number }>(
      session,
      '/api/v1/seller/products/bulk-update',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update inventory.',
    );
  }

  attachSellerProductImageUrl(
    session: StoredSession | null,
    productId: number,
    url: string,
  ): Promise<ProductImage> {
    return this.authorizedFetch<ProductImage>(
      session,
      `/api/v1/seller/products/${productId}/images`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      },
      'Unable to attach product image.',
    );
  }

  uploadSellerProductImageFile(
    session: StoredSession | null,
    productId: number,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<ProductImage> {
    return this.authorizedBinaryUpload<ProductImage>(
      session,
      `/api/v1/seller/products/${productId}/images`,
      'POST',
      file,
      'Unable to upload product image.',
      onProgress,
    );
  }

  replaceSellerProductImageFile(
    session: StoredSession | null,
    productId: number,
    imageId: number,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<ProductImage> {
    return this.authorizedBinaryUpload<ProductImage>(
      session,
      `/api/v1/seller/products/${productId}/images/${imageId}`,
      'PUT',
      file,
      'Unable to replace product image.',
      onProgress,
    );
  }

  reorderSellerProductImages(
    session: StoredSession | null,
    productId: number,
    imageIds: number[],
  ): Promise<ProductImage[]> {
    return this.authorizedFetch<ProductImage[]>(
      session,
      `/api/v1/seller/products/${productId}/images/order`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_ids: imageIds }),
      },
      'Unable to reorder product images.',
    );
  }

  deleteSellerProductImage(
    session: StoredSession | null,
    productId: number,
    imageId: number,
  ): Promise<ProductImage[]> {
    return this.authorizedFetch<ProductImage[]>(
      session,
      `/api/v1/seller/products/${productId}/images/${imageId}`,
      { method: 'DELETE' },
      'Unable to delete product image.',
    );
  }

  createShipment(session: StoredSession | null, dto: CreateShipmentDto): Promise<Shipment> {
    return this.authorizedFetch<Shipment>(
      session,
      '/api/v1/shipping/shipments',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to generate courier shipment.',
    );
  }

  getTailorDashboard(session: StoredSession | null): Promise<TailorDashboardView> {
    return this.authorizedFetch<TailorDashboardView>(
      session,
      '/api/v1/dashboard/tailor',
      { method: 'GET' },
      'Unable to load tailor dashboard.',
    );
  }

  getMyTailorProfile(session: StoredSession | null): Promise<TailorProfileView> {
    return this.authorizedFetch<TailorProfileView>(
      session,
      '/api/v1/tailors/me',
      { method: 'GET' },
      'Unable to load tailor profile.',
    );
  }

  upsertTailorProfile(
    session: StoredSession | null,
    dto: UpsertTailorProfileDto,
  ): Promise<TailorProfileView> {
    return this.authorizedFetch<TailorProfileView>(
      session,
      '/api/v1/tailors/profile',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update tailor profile.',
    );
  }

  replaceMyTailorServices(
    session: StoredSession | null,
    dto: ReplaceServicesDto,
  ): Promise<TailorServiceRecord[]> {
    return this.authorizedFetch<TailorServiceRecord[]>(
      session,
      '/api/v1/tailors/me/services',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to update tailor services.',
    );
  }

  // --- Admin Section ---

  getAdminOverview(session: StoredSession | null): Promise<AdminOverviewPayload> {
    return this.authorizedFetch<AdminOverviewPayload>(
      session,
      '/api/v1/admin/overview',
      { method: 'GET' },
      'Unable to load admin overview.',
    );
  }

  listAdminCustomers(session: StoredSession | null): Promise<AdminCustomerRow[]> {
    return this.authorizedFetch<AdminCustomerRow[]>(
      session,
      '/api/v1/admin/customers',
      { method: 'GET' },
      'Unable to load customers.',
    );
  }

  setAdminCustomerStatus(
    session: StoredSession | null,
    customerId: number,
    status: 'active' | 'blocked',
  ): Promise<AdminCustomerRow> {
    return this.authorizedFetch<AdminCustomerRow>(
      session,
      `/api/v1/admin/customers/${customerId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      },
      'Unable to update customer status.',
    );
  }

  listAdminSellers(
    session: StoredSession | null,
    status?: ApprovalStatus,
  ): Promise<SellerOverview[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.authorizedFetch<SellerOverview[]>(
      session,
      `/api/v1/admin/sellers${qs}`,
      { method: 'GET' },
      'Unable to load sellers.',
    );
  }

  approveAdminSeller(session: StoredSession | null, sellerId: number): Promise<SellerOverview> {
    return this.authorizedFetch<SellerOverview>(
      session,
      `/api/v1/admin/sellers/${sellerId}/approve`,
      { method: 'POST' },
      'Unable to approve seller.',
    );
  }

  rejectAdminSeller(
    session: StoredSession | null,
    sellerId: number,
    reason: string,
  ): Promise<SellerOverview> {
    return this.authorizedFetch<SellerOverview>(
      session,
      `/api/v1/admin/sellers/${sellerId}/reject`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
      'Unable to reject seller.',
    );
  }

  suspendAdminSeller(
    session: StoredSession | null,
    sellerId: number,
    reason: string,
  ): Promise<SellerOverview> {
    return this.authorizedFetch<SellerOverview>(
      session,
      `/api/v1/admin/sellers/${sellerId}/suspend`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
      'Unable to suspend seller.',
    );
  }

  listAdminTailors(
    session: StoredSession | null,
    status?: ApprovalStatus,
  ): Promise<TailorProfileView[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.authorizedFetch<TailorProfileView[]>(
      session,
      `/api/v1/admin/tailors${qs}`,
      { method: 'GET' },
      'Unable to load tailors.',
    );
  }

  approveAdminTailor(session: StoredSession | null, tailorId: number): Promise<Tailor> {
    return this.authorizedFetch<Tailor>(
      session,
      `/api/v1/admin/tailors/${tailorId}/approve`,
      { method: 'POST' },
      'Unable to approve tailor.',
    );
  }

  rejectAdminTailor(
    session: StoredSession | null,
    tailorId: number,
    reason: string,
  ): Promise<Tailor> {
    return this.authorizedFetch<Tailor>(
      session,
      `/api/v1/admin/tailors/${tailorId}/reject`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
      'Unable to reject tailor.',
    );
  }

  suspendAdminTailor(
    session: StoredSession | null,
    tailorId: number,
    reason: string,
  ): Promise<Tailor> {
    return this.authorizedFetch<Tailor>(
      session,
      `/api/v1/admin/tailors/${tailorId}/suspend`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
      'Unable to suspend tailor.',
    );
  }

  listAdminProducts(session: StoredSession | null): Promise<AdminProductRow[]> {
    return this.authorizedFetch<AdminProductRow[]>(
      session,
      '/api/v1/admin/products',
      { method: 'GET' },
      'Unable to load marketplace products.',
    );
  }

  moderateAdminProduct(
    session: StoredSession | null,
    productId: number,
    status: 'active' | 'hidden' | 'draft',
  ): Promise<Product> {
    return this.authorizedFetch<Product>(
      session,
      `/api/v1/admin/products/${productId}/moderate`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      },
      'Unable to moderate product.',
    );
  }

  moderateAdminReview(
    session: StoredSession | null,
    reviewId: number,
    action: 'approve' | 'remove',
  ): Promise<{ id: number; action: 'approve' | 'remove'; removed: boolean }> {
    return this.authorizedFetch<{ id: number; action: 'approve' | 'remove'; removed: boolean }>(
      session,
      `/api/v1/admin/reviews/${reviewId}/moderate`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      },
      'Unable to moderate review.',
    );
  }

  resolveAdminDispute(
    session: StoredSession | null,
    returnRequestId: number,
    decision: 'refund' | 'rework' | 'reject',
  ): Promise<DisputeItemView> {
    return this.authorizedFetch<DisputeItemView>(
      session,
      `/api/v1/admin/disputes/${returnRequestId}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      },
      'Unable to resolve dispute.',
    );
  }

  setDefaultCommission(
    session: StoredSession | null,
    commissionPercent: number,
  ): Promise<{ key: string; commission_percent: number }> {
    return this.authorizedFetch<{ key: string; commission_percent: number }>(
      session,
      '/api/v1/admin/commission/default',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commission_percent: commissionPercent }),
      },
      'Unable to update default commission.',
    );
  }

  setCategoryCommission(
    session: StoredSession | null,
    categoryId: number,
    commissionPercent: number,
  ): Promise<{ setting_id: number; category_id: number; commission_percent: number }> {
    return this.authorizedFetch<{
      setting_id: number;
      category_id: number;
      commission_percent: number;
    }>(
      session,
      `/api/v1/admin/commission/categories/${categoryId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commission_percent: commissionPercent }),
      },
      'Unable to update category commission.',
    );
  }

  setSellerCommission(
    session: StoredSession | null,
    sellerId: number,
    commissionPercent: number,
  ): Promise<Seller> {
    return this.authorizedFetch<Seller>(
      session,
      `/api/v1/admin/commission/sellers/${sellerId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commission_percent: commissionPercent }),
      },
      'Unable to update seller commission.',
    );
  }

  listOwnProducts(session: StoredSession | null): Promise<OwnProductView[]> {
    return this.authorizedFetch<OwnProductView[]>(
      session,
      '/api/v1/admin/own-products',
      { method: 'GET' },
      'Unable to load platform-owned products.',
    );
  }

  createOwnProduct(
    session: StoredSession | null,
    dto: CreateOwnProductDto,
  ): Promise<OwnProductView> {
    return this.authorizedFetch<OwnProductView>(
      session,
      '/api/v1/admin/own-products',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      },
      'Unable to create platform-owned product.',
    );
  }

  getOwnProductsMarginReport(session: StoredSession | null): Promise<OwnProductMarginReportView> {
    return this.authorizedFetch<OwnProductMarginReportView>(
      session,
      '/api/v1/admin/own-products/margins',
      { method: 'GET' },
      'Unable to load own-products margin report.',
    );
  }
}
