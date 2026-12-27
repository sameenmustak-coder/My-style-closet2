import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  ConflictError,
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
  NotFoundError,
  ValidationError,
} from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickCartRepositories } from '../../cart/repository/cart.repository.ts';
import { CartService } from '../../cart/service/cart.service.ts';
import { pickCatalogueRepositories } from '../../catalogue/repository/catalogue.repository.ts';
import { ProductService } from '../../catalogue/service/product.service.ts';
import { pickCustomerRepositories } from '../../customer/repository/customer.repository.ts';
import { CustomerService } from '../../customer/service/customer.service.ts';
import { pickMeasurementRepositories } from '../../measurements/repository/measurement.repository.ts';
import { MeasurementService } from '../../measurements/service/measurement.service.ts';
import { pickOfferRepositories } from '../../offers/repository/offer.repository.ts';
import { OfferService } from '../../offers/service/offer.service.ts';
import { pickPricingRepositories } from '../../pricing/repository/pricing.repository.ts';
import { PricingService } from '../../pricing/service/pricing.service.ts';
import { pickSellerRepositories } from '../../sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../sellers/service/notification.hook.ts';
import { SellerService } from '../../sellers/service/seller.service.ts';
import { pickStitchingRepositories } from '../../stitching/repository/stitching.repository.ts';
import { StitchingService } from '../../stitching/service/stitching.service.ts';
import { pickTailorRepositories } from '../../tailors/repository/tailor.repository.ts';
import { TailorService } from '../../tailors/service/tailor.service.ts';
import { pickOrderRepositories } from '../repository/order.repository.ts';
import { OrderService } from '../service/order.service.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function createSupertestFetch(app: ReturnType<typeof createApp>): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    const req = request(app);

    let agent;
    if (method === 'POST') agent = req.post(url);
    else if (method === 'PATCH') agent = req.patch(url);
    else if (method === 'DELETE') agent = req.delete(url);
    else agent = req.get(url);

    const headers = init?.headers as Record<string, string> | undefined;
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        agent.set(k, v);
      }
    }
    if (init?.body) {
      agent.send(init.body as string);
    }

    const res = await agent;
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

async function setupOrderEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-order-test-'));
  tempDirs.push(storageDir);
  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });

  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-24-orders-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const customerService = new CustomerService(pickCustomerRepositories(repositories));
  const sellerService = new SellerService({
    repos: pickSellerRepositories(repositories),
    notificationHook: new RepositoryNotificationHook(repositories.notifications),
  });
  const tailorService = new TailorService(pickTailorRepositories(repositories));
  const productService = new ProductService({
    repos: pickCatalogueRepositories(repositories),
    sellerService,
  });
  const cartService = new CartService({
    repos: pickCartRepositories(repositories),
    sellerService,
  });
  const offerService = new OfferService({ repos: pickOfferRepositories(repositories) });
  const pricingService = new PricingService({
    repos: pickPricingRepositories(repositories),
    offerService,
  });
  const measurementService = new MeasurementService(pickMeasurementRepositories(repositories));
  const stitchingService = new StitchingService({
    repos: pickStitchingRepositories(repositories),
    tailorService,
    measurementService,
    customerService,
    imageStorage,
  });
  const orderService = new OrderService({
    repos: pickOrderRepositories(repositories),
    customerService,
    cartService,
    productService,
    sellerService,
    pricingService,
    offerService,
    stitchingService,
  });

  const app = createApp({
    config,
    repositories,
    authService,
    sellerService,
    tailorService,
    productService,
    imageStorage,
    cartService,
    offerService,
    pricingService,
    measurementService,
    stitchingService,
    orderService,
  });

  const adminReg = await authService.register({
    name: 'Admin',
    email: 'admin-orders@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin-orders@example.com',
    password: 'Password123!',
    device: 'web',
  });

  const buyerA = await authService.register({
    name: 'Ananya Rao',
    email: 'buyera-orders@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const addressA = await customerService.addAddress(buyerA.user.id, {
    label: 'Home',
    line1: '14 MG Road',
    city: 'Gokak',
    state: 'Karnataka',
    pincode: '591307',
    is_default: true,
  });

  const buyerB = await authService.register({
    name: 'Meera Desai',
    email: 'buyerb-orders@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const addressB = await customerService.addAddress(buyerB.user.id, {
    label: 'Home',
    line1: '22 Fort Road',
    city: 'Belagavi',
    state: 'Karnataka',
    pincode: '590001',
    is_default: true,
  });

  // Seller 1 (custom 12% commission)
  const seller1Auth = await authService.register({
    name: 'Silk Looms Owner',
    email: 'seller1-orders@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [seller1Row] = await repositories.sellers.findWhere(
    (s) => s.user_id === seller1Auth.user.id,
  );
  const seller1 = (await repositories.sellers.update(seller1Row!.id, {
    legal_name: 'Silk Looms Atelier',
    status: 'approved',
    commission_percent: 12,
  }))!;
  const shop1 = await repositories.shops.create({
    seller_id: seller1.id,
    name: 'Silk Looms Atelier',
    city: 'Gokak',
    address: 'Weaver Colony',
    logo_url: null,
    active: true,
  });

  // Seller 2 (commission_percent = 0 -> falls back to default_commission_percent = 10%)
  const seller2Auth = await authService.register({
    name: 'Cotton Craft Owner',
    email: 'seller2-orders@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [seller2Row] = await repositories.sellers.findWhere(
    (s) => s.user_id === seller2Auth.user.id,
  );
  const seller2 = (await repositories.sellers.update(seller2Row!.id, {
    legal_name: 'Cotton Craft House',
    status: 'approved',
    commission_percent: 0,
  }))!;
  const shop2 = await repositories.shops.create({
    seller_id: seller2.id,
    name: 'Cotton Craft House',
    city: 'Belagavi',
    address: 'Market Lane',
    logo_url: null,
    active: true,
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Ethnic Wear',
    slug: 'ethnic-wear',
  });

  const product1 = await repositories.products.create({
    shop_id: shop1.id,
    category_id: category.id,
    title: 'Kanjivaram Kurti',
    description: 'Handwoven silk kurti',
    price_paise: 120_000,
    mrp_paise: 150_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variant1 = await repositories.product_variants.create({
    product_id: product1.id,
    size: 'M',
    colour: 'Maroon',
    sku: 'SILK-M-MAR',
    stock: 5,
  });

  const product2 = await repositories.products.create({
    shop_id: shop2.id,
    category_id: category.id,
    title: 'Block Print Anarkali',
    description: 'Hand-blocked cotton',
    price_paise: 80_000,
    mrp_paise: 100_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variant2 = await repositories.product_variants.create({
    product_id: product2.id,
    size: 'L',
    colour: 'Indigo',
    sku: 'COT-L-IND',
    stock: 1,
  });

  // Approved Tailor for custom stitching tests
  const tailorAuth = await authService.register({
    name: 'Master Tailor Zoya',
    email: 'tailor-orders@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const [tailorRow] = await repositories.tailors.findWhere((t) => t.user_id === tailorAuth.user.id);
  const tailorRecord = (await repositories.tailors.update(tailorRow!.id, {
    service_area: 'Gokak & Belagavi',
    turnaround_days: 7,
    status: 'approved',
    rating_avg: 4.8,
  }))!;

  const measurement = await measurementService.createProfile(buyerA.user.id, {
    label: 'Festive Fit',
    unit: 'inch',
    measurements: { bust: 36, waist: 30, hip: 38, length: 42 },
  });

  return {
    app,
    repositories,
    authService,
    customerService,
    cartService,
    offerService,
    pricingService,
    stitchingService,
    orderService,
    adminAuth,
    buyerA,
    addressA,
    buyerB,
    addressB,
    seller1Auth,
    seller1,
    shop1,
    seller2Auth,
    seller2,
    shop2,
    product1,
    variant1,
    product2,
    variant2,
    tailorAuth,
    tailorRecord,
    measurement,
  };
}

describe('Stage 24: Order placement (WF 2.1, 2.2; DB 7)', () => {
  it('UNIT-ORD-01: splits multi-seller cart into per-shop PLACED orders with exact totals, stock reduction, cart clear, and notifications', async () => {
    const {
      repositories,
      cartService,
      orderService,
      buyerA,
      addressA,
      seller1Auth,
      seller2Auth,
      shop1,
      shop2,
      variant1,
      variant2,
    } = await setupOrderEnv();

    await cartService.addItem(buyerA.user.id, variant1.id, 2); // 2 * 120,000 = 240,000
    await cartService.addItem(buyerA.user.id, variant2.id, 1); // 1 * 80,000 = 80,000

    const preview = await orderService.previewCheckout(buyerA.user.id, {
      address_id: addressA.id,
      include_cart: true,
    });
    expect(preview.splits).toHaveLength(2);
    expect(preview.subtotal_paise).toBe(320_000);
    expect(preview.delivery_paise).toBe(0);
    expect(preview.tax_paise).toBe(16_000); // 5% of 320,000
    expect(preview.total_paise).toBe(336_000);

    const placed = await orderService.placeOrder(buyerA.user.id, {
      address_id: addressA.id,
      include_cart: true,
      expected_total_paise: preview.expected_total_paise,
      expected_item_prices: preview.expected_item_prices,
    });

    expect(placed.idempotent_replay).toBe(false);
    expect(placed.orders).toHaveLength(2);

    const orderShop1 = placed.orders.find((o) => o.shop_id === shop1.id)!;
    const orderShop2 = placed.orders.find((o) => o.shop_id === shop2.id)!;
    expect(orderShop1.order.status).toBe('PLACED');
    expect(orderShop2.order.status).toBe('PLACED');

    for (const detail of placed.orders) {
      expect(detail.order.total_paise).toBe(
        detail.order.subtotal_paise -
          detail.order.discount_paise +
          detail.order.delivery_paise +
          detail.order.tax_paise,
      );
    }

    expect(placed.subtotal_paise).toBe(
      orderShop1.order.subtotal_paise + orderShop2.order.subtotal_paise,
    );
    expect(placed.total_paise).toBe(orderShop1.order.total_paise + orderShop2.order.total_paise);

    // Stock decremented atomically
    expect((await repositories.product_variants.findById(variant1.id))?.stock).toBe(3);
    expect((await repositories.product_variants.findById(variant2.id))?.stock).toBe(0);

    // Cart cleared
    const cartAfter = await cartService.getCart(buyerA.user.id);
    expect(cartAfter.items).toHaveLength(0);

    // Notifications sent to customer (2) and each seller (1 each)
    const customerNotices = await repositories.notifications.findWhere(
      (n) => n.user_id === buyerA.user.id,
    );
    const seller1Notices = await repositories.notifications.findWhere(
      (n) => n.user_id === seller1Auth.user.id,
    );
    const seller2Notices = await repositories.notifications.findWhere(
      (n) => n.user_id === seller2Auth.user.id,
    );
    expect(customerNotices).toHaveLength(2);
    expect(seller1Notices).toHaveLength(1);
    expect(seller2Notices).toHaveLength(1);
  });

  it('UNIT-ORD-02: snapshots unit_price_paise at purchase time and calculates commission using seller rate or default setting', async () => {
    const {
      repositories,
      cartService,
      offerService,
      orderService,
      adminAuth,
      buyerA,
      addressA,
      seller1,
      seller1Auth,
      shop1,
      product1,
      variant1,
      variant2,
    } = await setupOrderEnv();

    // Update default_commission_percent to 8% to verify seller 2 (rate 0) uses setting dynamically
    await repositories.settings.create({ key: 'default_commission_percent', value: '8' });

    // Create a seller-funded 10% coupon for Shop 1
    await offerService.createSellerOffer(seller1Auth.user.id, {
      code: 'SILK10',
      type: 'percent',
      value: 10,
      shop_id: shop1.id,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 20,
    });

    await cartService.addItem(buyerA.user.id, variant1.id, 1); // ₹1,200, seller 1 = 12%
    await cartService.addItem(buyerA.user.id, variant2.id, 1); // ₹800, seller 2 = 8% default

    const placed = await orderService.placeOrder(buyerA.user.id, {
      address_id: addressA.id,
      coupon_code: 'SILK10',
    });

    const shop1Order = placed.orders.find((o) => o.shop_id === shop1.id)!;
    const shop2Order = placed.orders.find((o) => o.shop_id !== shop1.id)!;

    // Seller-funded discount applies strictly to shop 1: 10% of 120,000 = 12,000 -> commission base = 108,000 -> 12% = 12,960
    expect(shop1Order.order.discount_paise).toBe(12_000);
    expect(shop1Order.order.funded_by).toBe('seller');
    expect(shop1Order.items[0]?.unit_price_paise).toBe(120_000);
    expect(shop1Order.items[0]?.commission_paise).toBe(12_960);

    // Shop 2 is untouched by shop 1 seller coupon -> 80,000 * 8% = 6,400
    expect(shop2Order.order.discount_paise).toBe(0);
    expect(shop2Order.items[0]?.commission_paise).toBe(6_400);
    expect(seller1.commission_percent).toBe(12);

    // Catalog price change after purchase must NOT alter placed order item price snapshot
    await repositories.products.update(product1.id, { price_paise: 199_900 });
    const reloaded = await orderService.getCustomerOrder(buyerA.user.id, shop1Order.order.id);
    expect(reloaded.items[0]?.unit_price_paise).toBe(120_000);
    expect(reloaded.items[0]?.line_subtotal_paise).toBe(120_000);
    expect(adminAuth.user.role).toBe('admin');
  });

  it('UNIT-ORD-03: converts accepted stitching quotation into PLACED order with 50% advance, links order_id, and blocks duplicate conversion', async () => {
    const {
      repositories,
      stitchingService,
      orderService,
      buyerA,
      addressA,
      tailorAuth,
      tailorRecord,
      measurement,
    } = await setupOrderEnv();

    const uploaded = await stitchingService.uploadDesignImage(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]),
      'image/png',
    );
    const createdReq = await stitchingService.createRequest(buyerA.user.id, {
      tailor_id: tailorRecord.id,
      measurement_id: measurement.id,
      fabric_source: 'customer',
      design_image_urls: [uploaded.url],
    });
    const quoted = await stitchingService.sendQuotation(
      tailorAuth.user.id,
      createdReq.stitch_request.id,
      {
        price_paise: 240_000, // ₹2,400 -> 50% advance ₹1,200
        promised_date: '2026-12-31',
        expires_at: '2027-01-15T10:00:00.000Z',
      },
    );
    const quotationId = quoted.latest_quotation!.id;
    await stitchingService.acceptQuotation(
      buyerA.user.id,
      createdReq.stitch_request.id,
      quotationId,
    );

    const placed = await orderService.placeOrder(buyerA.user.id, {
      address_id: addressA.id,
      include_cart: false,
      stitch_request_ids: [createdReq.stitch_request.id],
    });

    expect(placed.orders).toHaveLength(1);
    const detail = placed.orders[0]!;
    expect(detail.order.status).toBe('PLACED');
    expect(detail.order.order_type).toBe('stitching');
    expect(detail.order.subtotal_paise).toBe(240_000);
    expect(detail.order.advance_paise).toBe(120_000);
    expect(detail.order.balance_paise).toBe(120_000);
    expect(detail.stitching[0]?.stitch_request_id).toBe(createdReq.stitch_request.id);
    expect(detail.stitching[0]?.tailor_id).toBe(tailorRecord.id);

    const linkedReq = await repositories.stitch_requests.findById(createdReq.stitch_request.id);
    expect(linkedReq?.order_id).toBe(detail.order.id);

    const tailorNotices = await repositories.notifications.findWhere(
      (n) => n.user_id === tailorAuth.user.id,
    );
    expect(tailorNotices.some((n) => n.message.includes(`order #${detail.order.id}`))).toBe(true);

    // Duplicate conversion fails cleanly with 409 ConflictError
    await expect(
      orderService.placeOrder(buyerA.user.id, {
        address_id: addressA.id,
        include_cart: false,
        stitch_request_ids: [createdReq.stitch_request.id],
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('UNIT-ORD-04: records single coupon redemption across multi-shop split and rolls back stock on partial failure', async () => {
    const {
      repositories,
      cartService,
      offerService,
      orderService,
      adminAuth,
      buyerA,
      addressA,
      variant1,
      variant2,
    } = await setupOrderEnv();

    const coupon = await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'ONCE10',
      type: 'percent',
      value: 10,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 5,
      per_customer_limit: 1,
      funded_by: 'platform',
    });

    await cartService.addItem(buyerA.user.id, variant1.id, 1);
    await cartService.addItem(buyerA.user.id, variant2.id, 1);

    // Reduce variant 2 stock directly after cart add to force failure on checkout
    await repositories.product_variants.update(variant2.id, { stock: 0 });
    await expect(
      orderService.placeOrder(buyerA.user.id, {
        address_id: addressA.id,
        coupon_code: 'ONCE10',
      }),
    ).rejects.toThrow(ConflictError);
    // Variant 1 stock must remain untouched (5) and zero coupon redemptions recorded
    expect((await repositories.product_variants.findById(variant1.id))?.stock).toBe(5);
    expect(
      (await repositories.coupon_redemptions.findWhere((r) => r.coupon_id === coupon.id)).length,
    ).toBe(0);

    // Restore stock for valid multi-seller checkout
    await repositories.product_variants.update(variant2.id, { stock: 2 });
    const placed = await orderService.placeOrder(buyerA.user.id, {
      address_id: addressA.id,
      coupon_code: 'ONCE10',
    });
    expect(placed.orders).toHaveLength(2);
    expect(placed.orders.every((o) => o.order.funded_by === 'platform')).toBe(true);

    // Only ONE redemption record written despite 2 split orders
    const redemptions = await repositories.coupon_redemptions.findWhere(
      (r) => r.coupon_id === coupon.id && r.user_id === buyerA.user.id,
    );
    expect(redemptions).toHaveLength(1);

    // Second order attempt with same per_customer_limit=1 coupon sees coupon rejected
    await cartService.addItem(buyerA.user.id, variant1.id, 1);
    const secondPreview = await orderService.previewCheckout(buyerA.user.id, {
      address_id: addressA.id,
      coupon_code: 'ONCE10',
    });
    expect(secondPreview.applied_offer).toBeNull();
    expect(secondPreview.rejected_coupon?.code).toBe('ONCE10');
  });

  it('UNIT-ORD-05: rejects mid-checkout price changes with 409 and handles idempotent retries + conflicting payloads cleanly', async () => {
    const { repositories, cartService, orderService, buyerA, addressA, product1, variant1 } =
      await setupOrderEnv();

    await cartService.addItem(buyerA.user.id, variant1.id, 1);
    const preview = await orderService.previewCheckout(buyerA.user.id, {
      address_id: addressA.id,
    });

    // Mid-checkout price hike by seller
    await repositories.products.update(product1.id, { price_paise: 145_000 });
    await expect(
      orderService.placeOrder(buyerA.user.id, {
        address_id: addressA.id,
        idempotency_key: 'idem-price-check-1',
        expected_total_paise: preview.expected_total_paise,
        expected_item_prices: preview.expected_item_prices,
      }),
    ).rejects.toThrow(ConflictError);

    // Stock and order count untouched after price-change rejection
    expect((await repositories.product_variants.findById(variant1.id))?.stock).toBe(5);
    expect((await repositories.orders.findByUserId(buyerA.user.id)).length).toBe(0);

    // Refresh preview & place order with new live price
    const freshPreview = await orderService.previewCheckout(buyerA.user.id, {
      address_id: addressA.id,
    });
    const idemPayload = {
      address_id: addressA.id,
      idempotency_key: 'idem-stable-key-1',
      expected_total_paise: freshPreview.expected_total_paise,
      expected_item_prices: freshPreview.expected_item_prices,
    };

    const first = await orderService.placeOrder(buyerA.user.id, idemPayload);
    expect(first.idempotent_replay).toBe(false);
    expect((await repositories.product_variants.findById(variant1.id))?.stock).toBe(4);

    // Retry with identical key & payload returns original order without deducting stock again
    const replay = await orderService.placeOrder(buyerA.user.id, idemPayload);
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.orders[0]?.order.id).toBe(first.orders[0]?.order.id);
    expect((await repositories.product_variants.findById(variant1.id))?.stock).toBe(4);
    expect((await repositories.orders.findByUserId(buyerA.user.id)).length).toBe(1);

    // Reuse same idempotency key with different payload -> 409 Conflict
    await expect(
      orderService.placeOrder(buyerA.user.id, {
        ...idemPayload,
        expected_total_paise: freshPreview.expected_total_paise + 100,
      }),
    ).rejects.toThrow(ConflictError);

    // Non-existent order lookup throws NotFoundError
    await expect(orderService.getCustomerOrder(buyerA.user.id, 999999)).rejects.toThrow(
      NotFoundError,
    );
  });

  it('API-ORD-01: two buyers racing via Promise.all for the last item in stock -> exactly one succeeds (201) and one gets 409 Conflict', async () => {
    const { app, repositories, cartService, buyerA, addressA, buyerB, addressB, variant2 } =
      await setupOrderEnv();

    // Variant 2 starts with stock = 1; both buyers add it to their carts
    await cartService.addItem(buyerA.user.id, variant2.id, 1);
    await cartService.addItem(buyerB.user.id, variant2.id, 1);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerA.accessToken}`)
        .set('Idempotency-Key', 'race-buyer-a')
        .send({ address_id: addressA.id }),
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${buyerB.accessToken}`)
        .set('Idempotency-Key', 'race-buyer-b')
        .send({ address_id: addressB.id }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winnerRes = resA.status === 201 ? resA : resB;
    const loserRes = resA.status === 201 ? resB : resA;
    expect(winnerRes.body.data.orders[0].order.status).toBe('PLACED');
    expect(loserRes.body.error.code).toBe('CONFLICT');

    // Final stock is strictly 0 and only 1 order exists
    expect((await repositories.product_variants.findById(variant2.id))?.stock).toBe(0);
    const allOrders = await repositories.orders.findWhere(() => true);
    expect(allOrders).toHaveLength(1);
  });

  it('API-ORD-02: enforces auth/RBAC, order ownership isolation, schema validation, and header Idempotency-Key', async () => {
    const { app, cartService, buyerA, addressA, buyerB, seller1Auth, variant1 } =
      await setupOrderEnv();

    await request(app).post('/api/v1/orders').send({ address_id: addressA.id }).expect(401);
    await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${seller1Auth.accessToken}`)
      .send({ address_id: addressA.id })
      .expect(403);

    await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .send({})
      .expect(400);

    await cartService.addItem(buyerA.user.id, variant1.id, 1);

    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .set('Idempotency-Key', 'http-header-idem-1')
      .send({ address_id: addressA.id })
      .expect(201);

    const orderId = createRes.body.data.orders[0].order.id as number;
    expect(createRes.body.data.idempotent_replay).toBe(false);

    // HTTP replay with Idempotency-Key header returns original order cleanly
    const replayRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .set('Idempotency-Key', 'http-header-idem-1')
      .send({ address_id: addressA.id })
      .expect(200);

    expect(replayRes.body.data.idempotent_replay).toBe(true);
    expect(replayRes.body.data.orders[0].order.id).toBe(orderId);

    // Buyer A sees the order; Buyer B gets 404
    const listRes = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .expect(200);
    expect(listRes.body.data).toHaveLength(1);

    await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .expect(200);

    await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${buyerB.accessToken}`)
      .expect(404);
  });

  it('E2E-ORD-01: customer completes preview, order placement, history listing, detail lookup, and replay via AccountApiClient', async () => {
    const { app, offerService, adminAuth, buyerA, addressA, variant1 } = await setupOrderEnv();

    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'E2ESAVE10',
      type: 'percent',
      value: 10,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 50,
      funded_by: 'platform',
    });

    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const session = buildStoredSession(buyerA);

    await api.addToCart(session, variant1.id, 1);

    const preview = await api.previewOrder(session, {
      address_id: addressA.id,
      coupon_code: 'E2ESAVE10',
    });
    expect(preview.splits).toHaveLength(1);
    expect(preview.applied_offer?.code).toBe('E2ESAVE10');
    expect(preview.discount_paise).toBe(12_000);

    const placement = await api.placeOrder(session, {
      address_id: addressA.id,
      coupon_code: 'E2ESAVE10',
      idempotency_key: 'e2e-checkout-key-1',
      expected_total_paise: preview.expected_total_paise,
      expected_item_prices: preview.expected_item_prices,
    });
    expect(placement.idempotent_replay).toBe(false);
    expect(placement.orders).toHaveLength(1);
    const createdId = placement.orders[0]!.order.id;

    const history = await api.listOrders(session);
    expect(history.map((o) => o.order.id)).toContain(createdId);

    const detail = await api.getOrder(session, createdId);
    expect(detail.order.status).toBe('PLACED');
    expect(detail.items[0]?.unit_price_paise).toBe(120_000);

    const replay = await api.placeOrder(session, {
      address_id: addressA.id,
      coupon_code: 'E2ESAVE10',
      idempotency_key: 'e2e-checkout-key-1',
      expected_total_paise: preview.expected_total_paise,
      expected_item_prices: preview.expected_item_prices,
    });
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.orders[0]?.order.id).toBe(createdId);
  });
});

describe('Stage 26: Order lifecycle and tracking (CUS-09, WF 6, PRD 6.2)', () => {
  it('UNIT-TRK-01: enforces valid order status transition graph per PRD Diagram 6.1 and rejects invalid jumps', async () => {
    const { orderService, buyerA, addressA, cartService, variant1, seller1Auth } =
      await setupOrderEnv();

    await cartService.addItem(buyerA.user.id, variant1.id, 1);
    const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
    const orderId = placed.orders[0]!.order.id;

    // Invalid jump from PLACED -> DELIVERED should be rejected
    await expect(
      orderService.updateOrderStatus(buyerA.user.id, 'customer', orderId, { status: 'DELIVERED' }),
    ).rejects.toThrow();

    // Seller confirms order: PLACED -> CONFIRMED
    const confirmed = await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
      status: 'CONFIRMED',
    });
    expect(confirmed.order.status).toBe('CONFIRMED');

    // Seller packs order: CONFIRMED -> PACKED
    const packed = await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
      status: 'PACKED',
    });
    expect(packed.order.status).toBe('PACKED');

    // Seller ships order: PACKED -> SHIPPED
    const shipped = await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
      status: 'SHIPPED',
    });
    expect(shipped.order.status).toBe('SHIPPED');

    // Seller out for delivery: SHIPPED -> OUT_FOR_DELIVERY
    const outForDelivery = await orderService.updateOrderStatus(
      seller1Auth.user.id,
      'seller',
      orderId,
      { status: 'OUT_FOR_DELIVERY' },
    );
    expect(outForDelivery.order.status).toBe('OUT_FOR_DELIVERY');

    // Seller delivers order: OUT_FOR_DELIVERY -> DELIVERED
    const delivered = await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
      status: 'DELIVERED',
    });
    expect(delivered.order.status).toBe('DELIVERED');

    // Customer requests return within window: DELIVERED -> RETURN_REQUESTED
    const returnReq = await orderService.updateOrderStatus(buyerA.user.id, 'customer', orderId, {
      status: 'RETURN_REQUESTED',
      reason: 'Wrong size',
    });
    expect(returnReq.order.status).toBe('RETURN_REQUESTED');
  });

  it('API-TRK-01: prevents customers from marking orders delivered (403) and tests HTTP endpoints', async () => {
    const { app, cartService, orderService, buyerA, addressA, seller1Auth, variant1 } =
      await setupOrderEnv();

    await cartService.addItem(buyerA.user.id, variant1.id, 1);
    const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
    const orderId = placed.orders[0]!.order.id;

    // Customer attempting to mark DELIVERED gets 403 Forbidden
    await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .send({ status: 'DELIVERED' })
      .expect(403);

    // Customer attempting an unauthorized fulfillment status update gets 403 Forbidden
    await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .send({ status: 'SHIPPED' })
      .expect(403);

    // Seller successfully confirms order (PLACED -> CONFIRMED)
    const confirmRes = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Auth.accessToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(200);

    expect(confirmRes.body.data.order.status).toBe('CONFIRMED');
  });

  describe('Stage 28: Cancel, return, refund, and rework (CUS-10, CUS-13, WF 2.3, WF 2.4, PRD 6.1)', () => {
    it('UNIT-RET-01: cancellation allowed until PACKED, blocked once PACKED, restores variant stock, and auto-refunds if paid', async () => {
      const { repositories, cartService, orderService, buyerA, addressA, seller1Auth, variant1 } =
        await setupOrderEnv();

      const initialStock = (await repositories.product_variants.findById(variant1.id))!.stock;
      await cartService.addItem(buyerA.user.id, variant1.id, 2);
      const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId = placed.orders[0]!.order.id;

      // Verify stock decremented
      expect((await repositories.product_variants.findById(variant1.id))!.stock).toBe(
        initialStock - 2,
      );

      // Cancel while PLACED (unpaid) -> transitions to CANCELLED and restores stock
      const cancelled = await orderService.cancelOrder(buyerA.user.id, 'customer', orderId, {
        reason: 'Ordered by mistake',
      });
      expect(cancelled.order.status).toBe('CANCELLED');
      expect((await repositories.product_variants.findById(variant1.id))!.stock).toBe(initialStock);

      // Cancel when CONFIRMED and paid -> transitions to REFUNDED and creates refund
      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed2 = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId2 = placed2.orders[0]!.order.id;

      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'CONFIRMED',
      });

      // Create a paid payment for orderId2
      const payment = await repositories.payments.create({
        order_id: orderId2,
        payment_phase: 'full',
        method: 'upi',
        amount_paise: placed2.orders[0]!.order.total_paise,
        status: 'paid',
        gateway_ref: 'upi_ref_test_123',
        failure_reason: null,
      });

      const cancelledPaid = await orderService.cancelOrder(buyerA.user.id, 'customer', orderId2, {
        reason: 'Found better option',
      });
      expect(cancelledPaid.order.status).toBe('REFUNDED');
      expect(cancelledPaid.refunds).toHaveLength(1);
      expect(cancelledPaid.refunds![0]!.payment_id).toBe(payment.id);
      expect(cancelledPaid.refunds![0]!.amount_paise).toBe(payment.amount_paise);
      expect(cancelledPaid.refunds![0]!.status).toBe('completed');

      // Verify stock restored
      expect((await repositories.product_variants.findById(variant1.id))!.stock).toBe(initialStock);

      // Verify that once PACKED, cancellation is blocked with ValidationError
      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed3 = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId3 = placed3.orders[0]!.order.id;

      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId3, {
        status: 'CONFIRMED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId3, {
        status: 'PACKED',
      });

      await expect(
        orderService.cancelOrder(buyerA.user.id, 'customer', orderId3, { reason: 'Too late' }),
      ).rejects.toThrow(ValidationError);
    });

    it('UNIT-RET-02: return window boundaries enforced (fails after expiration; succeeds within window); custom stitching requires defect flag', async () => {
      const { repositories, cartService, orderService, buyerA, addressA, seller1Auth, variant1 } =
        await setupOrderEnv();

      // 1. Ready-made order: deliver and test return window
      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId = placed.orders[0]!.order.id;

      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'CONFIRMED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'PACKED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'SHIPPED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'OUT_FOR_DELIVERY',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'DELIVERED',
      });

      // Succeeds within return window
      const retSuccess = await orderService.requestReturn(buyerA.user.id, orderId, {
        reason: 'Size does not fit well',
      });
      expect(retSuccess.order.status).toBe('RETURN_REQUESTED');
      expect(retSuccess.return_request).toBeDefined();
      expect(retSuccess.return_request!.status).toBe('requested');

      // 2. Test expiration of return window
      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed2 = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId2 = placed2.orders[0]!.order.id;
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'CONFIRMED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'PACKED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'SHIPPED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'OUT_FOR_DELIVERY',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId2, {
        status: 'DELIVERED',
      });

      // Simulate order delivered 10 days ago (window is 7 days)
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
      await repositories.orders.update(orderId2, { updated_at: tenDaysAgo });
      const shipments2 = await repositories.shipments.findWhere((s) => s.order_id === orderId2);
      for (const s of shipments2) {
        const events = await repositories.shipment_events.findWhere((e) => e.shipment_id === s.id);
        for (const ev of events) {
          await repositories.shipment_events.update(ev.id, { at: tenDaysAgo });
        }
      }

      await expect(
        orderService.requestReturn(buyerA.user.id, orderId2, { reason: 'Expired return request' }),
      ).rejects.toThrow(ValidationError);

      // 3. Custom stitching order: eligible only for rework unless is_defective: true
      const stitchOrder = await repositories.orders.create({
        user_id: buyerA.user.id,
        address_id: addressA.id,
        status: 'DELIVERED',
        subtotal_paise: 500_000,
        discount_paise: 0,
        delivery_paise: 0,
        tax_paise: 25_000,
        total_paise: 525_000,
        order_type: 'stitching',
        advance_paise: 262_500,
        balance_paise: 262_500,
        idempotency_key: null,
        idempotency_payload_hash: null,
        checkout_group_id: 'stitch-group-1',
      });

      // Without is_defective: true -> rejects with ValidationError
      await expect(
        orderService.requestReturn(buyerA.user.id, stitchOrder.id, {
          reason: 'Changed mind',
          is_defective: false,
        }),
      ).rejects.toThrow(ValidationError);

      // With is_defective: true -> succeeds
      const defectReturn = await orderService.requestReturn(buyerA.user.id, stitchOrder.id, {
        reason: 'Torn seam on arrival',
        is_defective: true,
      });
      expect(defectReturn.order.status).toBe('RETURN_REQUESTED');
    });

    it('UNIT-RET-03: double refund prevention (subsequent attempts to issue refund throw ConflictError)', async () => {
      const { repositories, cartService, orderService, buyerA, addressA, seller1Auth, variant1 } =
        await setupOrderEnv();

      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId = placed.orders[0]!.order.id;

      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'CONFIRMED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'PACKED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'SHIPPED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'OUT_FOR_DELIVERY',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'DELIVERED',
      });

      await repositories.payments.create({
        order_id: orderId,
        payment_phase: 'full',
        method: 'card',
        amount_paise: placed.orders[0]!.order.total_paise,
        status: 'paid',
        gateway_ref: 'card_ref_test_456',
        failure_reason: null,
      });

      await orderService.requestReturn(buyerA.user.id, orderId, {
        reason: 'Wrong colour received',
      });

      // Process return condition -> acceptable: true issues refund and transitions to REFUNDED
      const refunded = await orderService.processReturnCondition(
        seller1Auth.user.id,
        'seller',
        orderId,
        {
          acceptable: true,
        },
      );
      expect(refunded.order.status).toBe('REFUNDED');
      expect(refunded.refunds).toHaveLength(1);

      // Attempting to process return condition again throws ValidationError because order is no longer RETURN_REQUESTED
      await expect(
        orderService.processReturnCondition(seller1Auth.user.id, 'seller', orderId, {
          acceptable: true,
        }),
      ).rejects.toThrow(ValidationError);

      // Admin dispute decision resolving with refund when payment has already been refunded throws ConflictError
      const returnReqs = await repositories.return_requests.findWhere(
        (r) => r.order_id === orderId,
      );
      await repositories.orders.update(orderId, { status: 'RETURN_REQUESTED' });
      await repositories.return_requests.update(returnReqs[0]!.id, { status: 'dispute' });

      await expect(
        orderService.resolveDispute(1, 'admin', orderId, { decision: 'refund' }),
      ).rejects.toThrow(ConflictError);
    });

    it('API-RET-01: admin dispute decision (refund, rework, or reject reverting to DELIVERED) via HTTP endpoints', async () => {
      const { app, cartService, orderService, buyerA, addressA, seller1Auth, adminAuth, variant1 } =
        await setupOrderEnv();

      await cartService.addItem(buyerA.user.id, variant1.id, 1);
      const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
      const orderId = placed.orders[0]!.order.id;

      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'CONFIRMED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'PACKED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'SHIPPED',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'OUT_FOR_DELIVERY',
      });
      await orderService.updateOrderStatus(seller1Auth.user.id, 'seller', orderId, {
        status: 'DELIVERED',
      });

      // Customer requests return via HTTP POST /api/v1/orders/:id/return
      const returnRes = await request(app)
        .post(`/api/v1/orders/${orderId}/return`)
        .set('Authorization', `Bearer ${buyerA.accessToken}`)
        .send({ reason: 'Slight discoloration' })
        .expect(200);
      expect(returnRes.body.data.order.status).toBe('RETURN_REQUESTED');

      // Seller rejects item condition via HTTP POST /api/v1/orders/:id/return-condition
      const conditionRes = await request(app)
        .post(`/api/v1/orders/${orderId}/return-condition`)
        .set('Authorization', `Bearer ${seller1Auth.accessToken}`)
        .send({ acceptable: false, dispute_reason: 'Tags missing and used fabric' })
        .expect(200);
      expect(conditionRes.body.data.return_request.status).toBe('dispute');

      // Admin resolves dispute with decision 'reject' -> reverts order to DELIVERED
      const rejectRes = await request(app)
        .post(`/api/v1/orders/${orderId}/dispute-decision`)
        .set('Authorization', `Bearer ${adminAuth.accessToken}`)
        .send({ decision: 'reject', notes: 'Item tags missing, customer used product' })
        .expect(200);
      expect(rejectRes.body.data.order.status).toBe('DELIVERED');
      expect(rejectRes.body.data.return_request.status).toBe('rejected');
    });

    it('API-RET-02: customer requests rework for custom stitching order and tailor is notified', async () => {
      const { app, repositories, buyerA, addressA, tailorAuth, tailorRecord } =
        await setupOrderEnv();

      // Create a delivered stitching order
      const stitchOrder = await repositories.orders.create({
        user_id: buyerA.user.id,
        address_id: addressA.id,
        status: 'DELIVERED',
        subtotal_paise: 400_000,
        discount_paise: 0,
        delivery_paise: 0,
        tax_paise: 20_000,
        total_paise: 420_000,
        order_type: 'stitching',
        advance_paise: 210_000,
        balance_paise: 210_000,
        idempotency_key: null,
        idempotency_payload_hash: null,
        checkout_group_id: 'stitch-group-rework',
      });

      await repositories.stitch_requests.create({
        user_id: buyerA.user.id,
        tailor_id: tailorRecord.id,
        measurement_id: 1,
        fabric_source: 'customer',
        status: 'STITCHING',
        order_id: stitchOrder.id,
      });

      // Customer requests rework via HTTP POST /api/v1/orders/:id/rework
      const reworkRes = await request(app)
        .post(`/api/v1/orders/${stitchOrder.id}/rework`)
        .set('Authorization', `Bearer ${buyerA.accessToken}`)
        .send({ instructions: 'Chest fitting is too tight by 1 inch, please adjust side seams' })
        .expect(200);

      expect(reworkRes.body.data.order.id).toBe(stitchOrder.id);

      // Verify tailor received notification
      const notifications = await repositories.notifications.findWhere(
        (n) => n.user_id === tailorAuth.user.id,
      );
      const reworkNotif = notifications.find((n) => n.message.includes('rework'));
      expect(reworkNotif).toBeDefined();
      expect(reworkNotif?.message).toContain('Chest fitting is too tight');
    });
  });
});
