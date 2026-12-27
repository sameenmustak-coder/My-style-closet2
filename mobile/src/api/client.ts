/**
 * Mobile API client reusing the exact My Style Closet /api/v1 REST endpoints
 * (02_Technical_Specification.md §§ 1, 2.2, 4).
 */
export const RECOMMENDED_IMAGE_MAX_WIDTH_PX = 1080;
export const RECOMMENDED_IMAGE_QUALITY = 0.82;

export function getResizedImageDimensions(
  width: number,
  height: number,
  maxWidth = RECOMMENDED_IMAGE_MAX_WIDTH_PX,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || width <= maxWidth) {
    return { width: Math.max(0, Math.round(width)), height: Math.max(0, Math.round(height)) };
  }
  const scale = maxWidth / width;
  return {
    width: Math.round(maxWidth),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: { total?: number; page?: number; limit?: number; [key: string]: unknown };
  error?: { code?: string; message?: string };
}

export class MobileApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'MobileApiError';
    this.status = status;
    this.code = code;
  }
}

export interface MobileAuthSession {
  accessToken: string;
  refreshToken: string;
  user: { id: number; name: string; email: string; phone?: string | null; role: string };
}

export interface MobileProductSummary {
  id: number;
  title: string;
  price_paise: number;
  mrp_paise: number;
  shop_name?: string;
  stitching_available?: boolean;
}

export class MobileApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private accessToken: string | null = null;

  constructor(options: { baseUrl: string; fetchImpl?: FetchLike }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchImpl =
      options.fetchImpl ??
      ((url, init) => fetch(url, init) as Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>);
  }

  setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  private async requestEnvelope<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    auth = false,
  ): Promise<ApiEnvelope<T>> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (auth && this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const payload = (await res.json()) as ApiEnvelope<T>;
    if (!res.ok || payload.success === false) {
      throw new MobileApiError(
        payload.error?.message ?? `Request failed (${res.status})`,
        res.status,
        payload.error?.code,
      );
    }
    return payload;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    auth = false,
  ): Promise<T> {
    const payload = await this.requestEnvelope<T>(method, path, body, auth);
    return payload.data;
  }

  // Auth
  async register(input: {
    name: string;
    email: string;
    password: string;
    role?: 'customer' | 'seller' | 'tailor';
  }): Promise<MobileAuthSession> {
    const session = await this.request<MobileAuthSession>('POST', '/auth/register', {
      ...input,
      role: input.role ?? 'customer',
      device: 'android',
    });
    this.setAccessToken(session.accessToken);
    return session;
  }

  async login(email: string, password: string): Promise<MobileAuthSession> {
    const session = await this.request<MobileAuthSession>('POST', '/auth/login', {
      email,
      password,
      device: 'android',
    });
    this.setAccessToken(session.accessToken);
    return session;
  }

  // Browse & catalogue
  getHome() {
    return this.request<Record<string, unknown>>('GET', '/home');
  }

  async searchProducts(params?: {
    q?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: MobileProductSummary[]; total: number }> {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const envelope = await this.requestEnvelope<MobileProductSummary[]>(
      'GET',
      `/products/search${suffix}`,
    );
    const items = Array.isArray(envelope.data) ? envelope.data : [];
    const total = typeof envelope.meta?.total === 'number' ? envelope.meta.total : items.length;
    return { items, total };
  }

  getProductDetail(productId: number) {
    return this.request<Record<string, unknown>>('GET', `/products/${productId}`);
  }

  // Cart
  getCart() {
    return this.request<Record<string, unknown>>('GET', '/cart', undefined, true);
  }

  addToCart(variantId: number, quantity = 1) {
    return this.request<Record<string, unknown>>(
      'POST',
      '/cart/items',
      { variant_id: variantId, quantity },
      true,
    );
  }

  // Addresses & checkout
  listAddresses() {
    return this.request<Array<Record<string, unknown>>>('GET', '/customer/addresses', undefined, true);
  }

  addAddress(input: {
    label: string;
    line1: string;
    city: string;
    state: string;
    pincode: string;
    is_default?: boolean;
  }) {
    return this.request<{ id: number }>('POST', '/customer/addresses', input, true);
  }

  placeOrder(input: { address_id: number; coupon_code?: string }) {
    return this.request<{ orders: Array<{ order: { id: number; status: string; total_paise: number } }> }>(
      'POST',
      '/orders',
      input,
      true,
    );
  }

  // Tracking & notifications
  listOrders() {
    return this.request<Array<{ id: number; status: string; total_paise: number }>>(
      'GET',
      '/orders',
      undefined,
      true,
    );
  }

  getOrderDetail(orderId: number) {
    return this.request<Record<string, unknown>>('GET', `/orders/${orderId}`, undefined, true);
  }

  getOrderTracking(orderId: number) {
    return this.request<Record<string, unknown>>(
      'GET',
      `/shipping/orders/${orderId}/tracking`,
      undefined,
      true,
    );
  }

  listNotifications() {
    return this.request<Array<{ id: number; title?: string; message: string; delivery_status: string }>>(
      'GET',
      '/notifications',
      undefined,
      true,
    );
  }

  // Custom stitching
  listStitchRequests() {
    return this.request<Array<{ id: number; status: string }>>(
      'GET',
      '/stitching/requests',
      undefined,
      true,
    );
  }

  listMeasurements() {
    return this.request<Array<{ id: number; label: string }>>(
      'GET',
      '/customer/measurements',
      undefined,
      true,
    );
  }

  createStitchRequest(input: {
    tailor_id: number;
    measurement_id: number;
    fabric_source: 'customer' | 'seller';
  }) {
    return this.request<{ id: number; status: string }>(
      'POST',
      '/stitching/requests',
      input,
      true,
    );
  }

  // Seller basics
  getSellerDashboard() {
    return this.request<Record<string, unknown>>('GET', '/dashboard/seller', undefined, true);
  }

  getSellerPackingSlip(orderId: number) {
    return this.request<Record<string, unknown>>(
      'GET',
      `/dashboard/seller/orders/${orderId}/packing-slip`,
      undefined,
      true,
    );
  }
}
