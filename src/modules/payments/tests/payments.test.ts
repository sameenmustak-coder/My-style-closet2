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
  UnauthorizedError,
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
import { pickOrderRepositories } from '../../orders/repository/order.repository.ts';
import { OrderService } from '../../orders/service/order.service.ts';
import { pickPricingRepositories } from '../../pricing/repository/pricing.repository.ts';
import { PricingService } from '../../pricing/service/pricing.service.ts';
import { pickSellerRepositories } from '../../sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../sellers/service/notification.hook.ts';
import { SellerService } from '../../sellers/service/seller.service.ts';
import { pickStitchingRepositories } from '../../stitching/repository/stitching.repository.ts';
import { StitchingService } from '../../stitching/service/stitching.service.ts';
import { pickTailorRepositories } from '../../tailors/repository/tailor.repository.ts';
import { TailorService } from '../../tailors/service/tailor.service.ts';
import { SandboxPaymentGateway } from '../gateway/payment.gateway.ts';
import { pickPaymentRepositories } from '../repository/payment.repository.ts';
import { loadPaymentConfig } from '../schema/payment.schema.ts';
import { PaymentService } from '../service/payment.service.ts';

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

async function setupPaymentEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-pay-test-'));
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
      tokenSecret: 'stage-25-payments-test-secret',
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

  const paymentConfig = loadPaymentConfig({
    NODE_ENV: 'test',
    PAYMENT_WEBHOOK_SECRET: 'sandbox-webhook-secret-25-verified',
  });
  const paymentGateway = new SandboxPaymentGateway(paymentConfig.webhookSecret);
  const paymentService = new PaymentService({
    repos: pickPaymentRepositories(repositories),
    orderService,
    pricingService,
    gateway: paymentGateway,
  });
  orderService.setPaymentReader(paymentService);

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
    paymentGateway,
    paymentService,
  });

  const adminReg = await authService.register({
    name: 'Admin',
    email: 'admin-pay@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin-pay@example.com',
    password: 'Password123!',
    device: 'web',
  });

  const buyerA = await authService.register({
    name: 'Ananya Rao',
    email: 'buyera-pay@example.com',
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
    email: 'buyerb-pay@example.com',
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

  const seller1Auth = await authService.register({
    name: 'Silk Looms Owner',
    email: 'seller1-pay@example.com',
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
    commission_percent: 10,
  }))!;
  const shop1 = await repositories.shops.create({
    seller_id: seller1.id,
    name: 'Silk Looms Atelier',
    city: 'Gokak',
    address: 'Weaver Colony',
    logo_url: null,
    active: true,
  });

  const seller2Auth = await authService.register({
    name: 'Cotton Craft Owner',
    email: 'seller2-pay@example.com',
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
    commission_percent: 10,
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

  // Affordable dress (₹1,500) -> within COD limit ₹5,000
  const dressLow = await repositories.products.create({
    shop_id: shop1.id,
    category_id: category.id,
    title: 'Everyday Cotton Kurti',
    description: 'Handloom cotton kurti',
    price_paise: 150_000,
    mrp_paise: 180_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variantLow = await repositories.product_variants.create({
    product_id: dressLow.id,
    size: 'M',
    colour: 'Sage',
    sku: 'KUR-LOW-M',
    stock: 8,
  });

  // Second shop item (₹2,000) -> multi-seller split tests
  const dressMid = await repositories.products.create({
    shop_id: shop2.id,
    category_id: category.id,
    title: 'Chanderi Dupatta Set',
    description: 'Chanderi weave',
    price_paise: 200_000,
    mrp_paise: 240_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variantMid = await repositories.product_variants.create({
    product_id: dressMid.id,
    size: 'L',
    colour: 'Cream',
    sku: 'CHND-MID-L',
    stock: 6,
  });

  // High-value bridal lehenga (₹6,000) -> exceeds default COD limit ₹5,000
  const dressHigh = await repositories.products.create({
    shop_id: shop1.id,
    category_id: category.id,
    title: 'Bridal Zari Lehenga',
    description: 'Handcrafted silk lehenga',
    price_paise: 600_000,
    mrp_paise: 700_000,
    gst_percent: 18,
    stitching_available: false,
    status: 'active',
  });
  const variantHigh = await repositories.product_variants.create({
    product_id: dressHigh.id,
    size: 'M',
    colour: 'Burgundy',
    sku: 'LEH-HIGH-M',
    stock: 4,
  });

  const tailorAuth = await authService.register({
    name: 'Master Tailor Zoya',
    email: 'tailor-pay@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const [tailorRow] = await repositories.tailors.findWhere((t) => t.user_id === tailorAuth.user.id);
  const tailorRecord = (await repositories.tailors.update(tailorRow!.id, {
    service_area: 'Gokak',
    turnaround_days: 7,
    status: 'approved',
    rating_avg: 4.9,
  }))!;

  const measurement = await measurementService.createProfile(buyerA.user.id, {
    label: 'Festive Fit',
    unit: 'inch',
    measurements: { bust: 36, waist: 30, hip: 38, length: 42 },
  });

  return {
    app,
    repositories,
    customerService,
    cartService,
    pricingService,
    stitchingService,
    orderService,
    paymentGateway,
    paymentService,
    adminAuth,
    buyerA,
    addressA,
    buyerB,
    addressB,
    seller1Auth,
    seller2Auth,
    tailorAuth,
    tailorRecord,
    measurement,
    variantLow,
    variantMid,
    variantHigh,
  };
}

async function createPlacedStitchOrder(
  env: Awaited<ReturnType<typeof setupPaymentEnv>>,
  pricePaise = 240_000,
) {
  const uploaded = await env.stitchingService.uploadDesignImage(
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]),
    'image/jpeg',
  );
  const reqView = await env.stitchingService.createRequest(env.buyerA.user.id, {
    tailor_id: env.tailorRecord.id,
    measurement_id: env.measurement.id,
    fabric_source: 'customer',
    design_image_urls: [uploaded.url],
  });
  const quoted = await env.stitchingService.sendQuotation(
    env.tailorAuth.user.id,
    reqView.stitch_request.id,
    {
      price_paise: pricePaise,
      promised_date: '2027-01-20',
      expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    },
  );
  await env.stitchingService.acceptQuotation(
    env.buyerA.user.id,
    reqView.stitch_request.id,
    quoted.latest_quotation!.id,
  );
  const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
    address_id: env.addressA.id,
    include_cart: false,
    stitch_request_ids: [reqView.stitch_request.id],
  });
  return placed.orders[0]!;
}

describe('Stage 25: Payments', () => {
  it('UNIT-PAY-01: verifies HMAC callback signatures and rejects missing, malformed, or tampered payloads & raw card fields', async () => {
    const env = await setupPaymentEnv();
    const payload = JSON.stringify({
      gateway_ref: 'pay_sbx_test_1',
      status: 'paid',
      amount_paise: 150_000,
    });
    const validSig = env.paymentGateway.signCallback(payload);

    expect(env.paymentGateway.verifyCallbackSignature(payload, validSig)).toBe(true);
    expect(env.paymentGateway.verifyCallbackSignature(payload, `sha256=${validSig}`)).toBe(true);
    expect(env.paymentGateway.verifyCallbackSignature(payload, undefined)).toBe(false);
    expect(env.paymentGateway.verifyCallbackSignature(payload, 'not-hex')).toBe(false);
    expect(
      env.paymentGateway.verifyCallbackSignature(payload.replace('150000', '100'), validSig),
    ).toBe(false);

    // Platform rejects any raw card details sent to payment initiate endpoint
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const res = await request(env.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${env.buyerA.accessToken}`)
      .send({
        order_id: placed.orders[0]!.order.id,
        method: 'card',
        card_number: '4111111111111111',
        cvv: '123',
      });
    expect(res.status).toBe(400);
  });

  it('UNIT-PAY-02: processes online payments (UPI, card, netbanking), confirms order, and never stores card details', async () => {
    const env = await setupPaymentEnv();

    for (const method of ['upi', 'card', 'netbanking'] as const) {
      await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
      const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
        address_id: env.addressA.id,
      });
      const orderId = placed.orders[0]!.order.id;

      const initiated = await env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: orderId,
        method,
        ...(method === 'upi' ? { upi_handle: 'ananya@upi' } : {}),
      });

      expect(initiated.requires_gateway_confirmation).toBe(true);
      expect(initiated.payments).toHaveLength(1);
      const payment = initiated.payments[0]!.payment;
      expect(payment.status).toBe('pending');
      expect(payment.method).toBe(method);

      const cbPayload = JSON.stringify({
        gateway_ref: payment.gateway_ref,
        status: 'paid',
        amount_paise: payment.amount_paise,
      });
      const sig = env.paymentGateway.signCallback(cbPayload);
      const settled = await env.paymentService.handleCallback(
        cbPayload,
        sig,
        JSON.parse(cbPayload),
      );

      expect(settled.outcome).toBe('paid');
      expect(settled.order_statuses).toEqual([{ order_id: orderId, status: 'CONFIRMED' }]);

      const refreshedOrder = await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId);
      expect(refreshedOrder.order.status).toBe('CONFIRMED');
      expect(refreshedOrder.payment_summary?.latest_status).toBe('paid');
      expect(refreshedOrder.payment_summary?.latest_method).toBe(method);

      // Re-initiating full payment for an already confirmed order is rejected
      await expect(
        env.paymentService.initiatePayment(env.buyerA.user.id, {
          order_id: orderId,
          method: 'upi',
        }),
      ).rejects.toThrow(ConflictError);
    }
  });

  it('UNIT-PAY-03: enforces COD limit for ready-made orders and blocks COD for high totals or custom stitching', async () => {
    const env = await setupPaymentEnv();

    // 1. Ready-made order within COD limit (₹1,500 + ₹0 delivery + 5% GST = ₹1,575 <= ₹5,000) -> allowed
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const lowPlaced = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const lowOrderId = lowPlaced.orders[0]!.order.id;

    const codInit = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: lowOrderId,
      method: 'cod',
    });
    expect(codInit.requires_gateway_confirmation).toBe(false);
    expect(codInit.payments[0]!.payment.method).toBe('cod');
    expect(codInit.payments[0]!.payment.status).toBe('pending');
    expect(codInit.payments[0]!.order_status).toBe('CONFIRMED');

    const codOrder = await env.orderService.getCustomerOrder(env.buyerA.user.id, lowOrderId);
    expect(codOrder.order.status).toBe('CONFIRMED');
    expect(codOrder.payment_summary?.cod_confirmed).toBe(true);

    // 2. Ready-made order exceeding COD limit (₹6,000 + 18% GST = ₹7,080 > ₹5,000) -> blocked
    await env.cartService.addItem(env.buyerA.user.id, env.variantHigh.id, 1);
    const highPlaced = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    await expect(
      env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: highPlaced.orders[0]!.order.id,
        method: 'cod',
      }),
    ).rejects.toThrow(ValidationError);

    // 3. Lowering COD limit via admin settings blocks a previously eligible ₹1,575 order
    await env.pricingService.updateSettings(env.adminAuth.user.id, { cod_limit_paise: 100_000 });
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const midPlaced = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    await expect(
      env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: midPlaced.orders[0]!.order.id,
        method: 'cod',
      }),
    ).rejects.toThrow(ValidationError);

    // 4. Custom stitching order -> COD blocked regardless of price
    const stitchOrder = await createPlacedStitchOrder(env, 80_000);
    await expect(
      env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: stitchOrder.order.id,
        method: 'cod',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('UNIT-PAY-04: collects 50% advance for stitching orders and settles remaining 50% balance before delivery', async () => {
    const env = await setupPaymentEnv();
    const stitchOrder = await createPlacedStitchOrder(env, 240_000);
    const orderId = stitchOrder.order.id;

    // Cannot pay balance before advance is settled
    await expect(
      env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: orderId,
        method: 'upi',
        phase: 'balance',
      }),
    ).rejects.toThrow(ConflictError);

    // Pay 50% advance (₹1,200)
    const advInit = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderId,
      method: 'upi',
      phase: 'advance',
    });
    expect(advInit.phase).toBe('advance');
    expect(advInit.total_amount_paise).toBe(120_000);

    await env.paymentService.sandboxCompletePayment(
      env.buyerA.user.id,
      advInit.payments[0]!.payment.id,
      { outcome: 'paid' },
    );

    const afterAdvance = await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId);
    expect(afterAdvance.order.status).toBe('CONFIRMED');
    expect(afterAdvance.payment_summary?.advance_paid).toBe(true);
    expect(afterAdvance.payment_summary?.balance_paid).toBe(false);
    expect(afterAdvance.payment_summary?.can_pay_balance).toBe(true);
    expect(afterAdvance.payment_summary?.remaining_balance_paise).toBe(120_000);

    // Pay remaining 50% balance before delivery (₹1,200)
    const balInit = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderId,
      method: 'netbanking',
      phase: 'balance',
    });
    expect(balInit.phase).toBe('balance');
    expect(balInit.total_amount_paise).toBe(120_000);

    await env.paymentService.sandboxCompletePayment(
      env.buyerA.user.id,
      balInit.payments[0]!.payment.id,
      { outcome: 'paid' },
    );

    const afterBalance = await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId);
    expect(afterBalance.order.status).toBe('CONFIRMED');
    expect(afterBalance.payment_summary?.paid_paise).toBe(240_000);
    expect(afterBalance.payment_summary?.balance_paid).toBe(true);
    expect(afterBalance.payment_summary?.can_pay_balance).toBe(false);
    expect(afterBalance.payment_summary?.remaining_balance_paise).toBe(0);

    // Duplicate balance initiation blocked
    await expect(
      env.paymentService.initiatePayment(env.buyerA.user.id, {
        order_id: orderId,
        method: 'upi',
        phase: 'balance',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('API-PAY-01: enforces ownership and executes HTTP initiate, signed callback, and order payments lookup across split orders', async () => {
    const env = await setupPaymentEnv();
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    await env.cartService.addItem(env.buyerA.user.id, env.variantMid.id, 1);

    const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    expect(placed.orders).toHaveLength(2);
    const orderIds = placed.orders.map((o) => o.order.id);

    // Buyer B cannot initiate payment for Buyer A's order
    const forbiddenInit = await request(env.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${env.buyerB.accessToken}`)
      .send({ order_id: orderIds[0], method: 'upi' });
    expect(forbiddenInit.status).toBe(404);

    // Buyer A initiates payment across both split orders via gateway_order_id
    const initRes = await request(env.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${env.buyerA.accessToken}`)
      .send({ order_ids: orderIds, method: 'upi', upi_handle: 'ananya@okaxis' });
    expect(initRes.status).toBe(201);
    expect(initRes.body.data.payments).toHaveLength(2);
    const gwOrderId = initRes.body.data.gateway_order_id as string;
    const totalAmount = initRes.body.data.total_amount_paise as number;

    const cbBody = JSON.stringify({
      gateway_order_id: gwOrderId,
      status: 'paid',
      amount_paise: totalAmount,
    });
    const sig = env.paymentGateway.signCallback(cbBody);

    const cbRes = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', sig)
      .send(cbBody);
    expect(cbRes.status).toBe(200);
    expect(cbRes.body.data.outcome).toBe('paid');
    expect(
      cbRes.body.data.order_statuses.every((s: { status: string }) => s.status === 'CONFIRMED'),
    ).toBe(true);

    // Buyer A sees payments; Buyer B gets 404
    const listA = await request(env.app)
      .get(`/api/v1/payments/orders/${orderIds[0]}`)
      .set('Authorization', `Bearer ${env.buyerA.accessToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data).toHaveLength(1);
    expect(listA.body.data[0].status).toBe('paid');

    const listB = await request(env.app)
      .get(`/api/v1/payments/orders/${orderIds[0]}`)
      .set('Authorization', `Bearer ${env.buyerB.accessToken}`);
    expect(listB.status).toBe(404);
  });

  it('API-PAY-02: handles failed callback cleanly while keeping stock reserved for retry until paid', async () => {
    const env = await setupPaymentEnv();
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const orderId = placed.orders[0]!.order.id;

    // Attempt 1 (UPI) fails
    const attempt1 = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderId,
      method: 'upi',
    });
    const failBody = JSON.stringify({
      gateway_ref: attempt1.payments[0]!.payment.gateway_ref,
      status: 'failed',
      failure_reason: 'UPI collect request expired',
    });
    const failRes = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', env.paymentGateway.signCallback(failBody))
      .send(failBody);

    expect(failRes.status).toBe(200);
    expect(failRes.body.data.outcome).toBe('failed');

    const afterFail = await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId);
    expect(afterFail.order.status).toBe('PLACED');
    expect(afterFail.payment_summary?.latest_status).toBe('failed');
    expect(afterFail.payment_summary?.can_retry_payment).toBe(true);
    // Stock remains reserved (8 - 1 = 7)
    expect((await env.repositories.product_variants.findById(env.variantLow.id))?.stock).toBe(7);

    // Attempt 2 (Card) succeeds
    const attempt2 = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderId,
      method: 'card',
    });
    const paidRes = await env.paymentService.sandboxCompletePayment(
      env.buyerA.user.id,
      attempt2.payments[0]!.payment.id,
      { outcome: 'paid' },
    );
    expect(paidRes.outcome).toBe('paid');

    const afterRetry = await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId);
    expect(afterRetry.order.status).toBe('CONFIRMED');
    expect(afterRetry.payment_summary?.can_retry_payment).toBe(false);
    expect((await env.repositories.product_variants.findById(env.variantLow.id))?.stock).toBe(7);
  });

  it('API-PAY-03: ignores duplicate callbacks idempotently and rejects tampered signatures without mutating state', async () => {
    const env = await setupPaymentEnv();
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const placed = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const orderId = placed.orders[0]!.order.id;

    const init = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderId,
      method: 'netbanking',
    });
    const pay = init.payments[0]!.payment;

    const validPayload = JSON.stringify({
      gateway_ref: pay.gateway_ref,
      status: 'paid',
      amount_paise: pay.amount_paise,
    });
    const validSig = env.paymentGateway.signCallback(validPayload);

    // Tampered signature rejected (401) and state untouched
    const tamperedSigRes = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', 'a'.repeat(64))
      .send(validPayload);
    expect(tamperedSigRes.status).toBe(401);
    expect((await env.repositories.payments.findById(pay.id))?.status).toBe('pending');
    expect(
      (await env.orderService.getCustomerOrder(env.buyerA.user.id, orderId)).order.status,
    ).toBe('PLACED');

    // Tampered body with previous signature rejected (401)
    const tamperedBody = JSON.stringify({
      gateway_ref: pay.gateway_ref,
      status: 'paid',
      amount_paise: 1,
    });
    const tamperedBodyRes = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', validSig)
      .send(tamperedBody);
    expect(tamperedBodyRes.status).toBe(401);
    expect((await env.repositories.payments.findById(pay.id))?.status).toBe('pending');

    // First valid callback processes
    const firstCb = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', validSig)
      .send(validPayload);
    expect(firstCb.status).toBe(200);
    expect(firstCb.body.data.processed).toBe(true);
    expect(firstCb.body.data.idempotent_replay).toBe(false);

    const notifCountAfterFirst = (
      await env.repositories.notifications.findWhere((n) => n.user_id === env.buyerA.user.id)
    ).length;

    // Duplicate callback ignored idempotently without extra notifications
    const dupCb = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', validSig)
      .send(validPayload);
    expect(dupCb.status).toBe(200);
    expect(dupCb.body.data.processed).toBe(false);
    expect(dupCb.body.data.idempotent_replay).toBe(true);
    expect(dupCb.body.data.outcome).toBe('replayed');
    expect(
      (await env.repositories.notifications.findWhere((n) => n.user_id === env.buyerA.user.id))
        .length,
    ).toBe(notifCountAfterFirst);

    await expect(
      env.paymentService.handleCallback(validPayload, '0'.repeat(64), JSON.parse(validPayload)),
    ).rejects.toThrow(UnauthorizedError);
    await expect(env.paymentService.listOrderPayments(env.buyerB.user.id, orderId)).rejects.toThrow(
      NotFoundError,
    );
  });

  it('API-PAY-04: handles late callbacks safely (cancelled order auto-refunded, already-settled order auto-refunded, late failure ignored)', async () => {
    const env = await setupPaymentEnv();

    // Case A: Late 'paid' callback arrives AFTER order was CANCELLED -> must stay CANCELLED and queue refund
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const placedA = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const orderAId = placedA.orders[0]!.order.id;
    const initA = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderAId,
      method: 'upi',
    });
    await env.repositories.orders.update(orderAId, { status: 'CANCELLED' });

    const latePaidCancelled = JSON.stringify({
      gateway_ref: initA.payments[0]!.payment.gateway_ref,
      status: 'paid',
      amount_paise: initA.payments[0]!.payment.amount_paise,
    });
    const resA = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', env.paymentGateway.signCallback(latePaidCancelled))
      .send(latePaidCancelled);

    expect(resA.status).toBe(200);
    expect(resA.body.data.late_callback).toBe(true);
    expect(resA.body.data.outcome).toBe('refunded_late');
    expect(resA.body.data.refund_ids).toHaveLength(1);
    expect(
      (await env.orderService.getCustomerOrder(env.buyerA.user.id, orderAId)).order.status,
    ).toBe('CANCELLED');
    expect((await env.repositories.payments.findById(initA.payments[0]!.payment.id))?.status).toBe(
      'refunded',
    );

    // Case B & C: Two attempts created; attempt 2 settles order CONFIRMED, then late paid on attempt 1 auto-refunds & late failed on attempt 3 is ignored without regressing CONFIRMED
    await env.cartService.addItem(env.buyerA.user.id, env.variantLow.id, 1);
    const placedB = await env.orderService.placeOrder(env.buyerA.user.id, {
      address_id: env.addressA.id,
    });
    const orderBId = placedB.orders[0]!.order.id;
    const attempt1 = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderBId,
      method: 'upi',
    });
    const attempt2 = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderBId,
      method: 'card',
    });
    const attempt3 = await env.paymentService.initiatePayment(env.buyerA.user.id, {
      order_id: orderBId,
      method: 'netbanking',
    });

    await env.paymentService.sandboxCompletePayment(
      env.buyerA.user.id,
      attempt2.payments[0]!.payment.id,
      { outcome: 'paid' },
    );

    // Late paid on attempt 1 -> auto-refunded
    const latePaidDup = JSON.stringify({
      gateway_ref: attempt1.payments[0]!.payment.gateway_ref,
      status: 'paid',
    });
    const resB = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', env.paymentGateway.signCallback(latePaidDup))
      .send(latePaidDup);
    expect(resB.status).toBe(200);
    expect(resB.body.data.late_callback).toBe(true);
    expect(resB.body.data.outcome).toBe('refunded_late');
    expect(resB.body.data.refund_ids).toHaveLength(1);

    // Late failure on attempt 3 -> recorded as failed, order stays CONFIRMED
    const lateFail = JSON.stringify({
      gateway_ref: attempt3.payments[0]!.payment.gateway_ref,
      status: 'failed',
      failure_reason: 'Timed out after retry succeeded',
    });
    const resC = await request(env.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', env.paymentGateway.signCallback(lateFail))
      .send(lateFail);
    expect(resC.status).toBe(200);
    expect(resC.body.data.late_callback).toBe(true);
    expect(resC.body.data.outcome).toBe('ignored_late_failure');
    expect(
      (await env.orderService.getCustomerOrder(env.buyerA.user.id, orderBId)).order.status,
    ).toBe('CONFIRMED');
  });

  it('E2E-PAY-01: runs customer payment flows via AccountApiClient for ready-made online, COD, and stitching advance + balance', async () => {
    const env = await setupPaymentEnv();
    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(env.app) });
    const session = buildStoredSession(env.buyerA);

    // 1. Ready-made COD via AccountApiClient
    await api.addToCart(session, env.variantLow.id, 1);
    const codPlaced = await api.placeOrder(session, { address_id: env.addressA.id });
    const codInit = await api.initiatePayment(session, {
      order_id: codPlaced.orders[0]!.order.id,
      method: 'cod',
    });
    expect(codInit.requires_gateway_confirmation).toBe(false);
    const codOrder = await api.getOrder(session, codPlaced.orders[0]!.order.id);
    expect(codOrder.order.status).toBe('CONFIRMED');
    expect(codOrder.payment_summary?.cod_confirmed).toBe(true);

    // 2. Custom stitching 50% advance + 50% balance before delivery via AccountApiClient
    const stitchOrder = await createPlacedStitchOrder(env, 200_000);
    const advInit = await api.initiatePayment(session, {
      order_id: stitchOrder.order.id,
      method: 'upi',
      phase: 'advance',
      upi_handle: 'ananya@upi',
    });
    expect(advInit.requires_gateway_confirmation).toBe(true);
    const advSettled = await api.sandboxCompletePayment(session, advInit.payments[0]!.payment.id, {
      outcome: 'paid',
    });
    expect(advSettled.outcome).toBe('paid');

    const afterAdv = await api.getOrder(session, stitchOrder.order.id);
    expect(afterAdv.order.status).toBe('CONFIRMED');
    expect(afterAdv.payment_summary?.can_pay_balance).toBe(true);

    const balInit = await api.initiatePayment(session, {
      order_id: stitchOrder.order.id,
      method: 'card',
      phase: 'balance',
    });
    await api.sandboxCompletePayment(session, balInit.payments[0]!.payment.id, { outcome: 'paid' });

    const finalStitch = await api.getOrder(session, stitchOrder.order.id);
    expect(finalStitch.payment_summary?.balance_paid).toBe(true);
    expect(finalStitch.payment_summary?.paid_paise).toBe(200_000);

    const paymentRows = await api.listOrderPayments(session, stitchOrder.order.id);
    expect(paymentRows).toHaveLength(2);
  });
});
