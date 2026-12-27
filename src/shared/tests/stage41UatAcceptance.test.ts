import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { pickAuthRepositories } from '../../modules/auth/repository/auth.repository.ts';
import { AuthService } from '../../modules/auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../modules/auth/service/otp.provider.ts';
import { SandboxPaymentGateway } from '../../modules/payments/gateway/payment.gateway.ts';
import {
  createDatabaseBackup,
  createPostgresRepositoriesWithClient,
  loadConfig,
  LocalDiskImageStorage,
  MonitoringCollector,
  restoreDatabaseBackup,
} from '../index.ts';

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8db00000000049454e44ae426082',
  'hex',
);

const PAYMENT_WEBHOOK_SECRET = 'uat-gokak-payment-webhook-secret-2026';
const COURIER_WEBHOOK_SECRET = 'uat-gokak-courier-webhook-secret-2026';

const cleanupCallbacks: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanupCallbacks.length > 0) {
    const fn = cleanupCallbacks.pop()!;
    await fn();
  }
});

function signHmac(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

async function bootstrapGokakPostgresUat() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-stage41-uat-'));
  const prevPaymentSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const prevCourierSecret = process.env.COURIER_WEBHOOK_SECRET;
  process.env.PAYMENT_WEBHOOK_SECRET = PAYMENT_WEBHOOK_SECRET;
  process.env.COURIER_WEBHOOK_SECRET = COURIER_WEBHOOK_SECRET;

  const pgHandle = createPostgresRepositoriesWithClient();
  await pgHandle.migrate();

  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });

  const config = loadConfig({
    NODE_ENV: 'test',
    STORAGE_MODE: 'postgresql',
    RATE_LIMIT_MAX: '5000',
  });

  const otpProvider = new FakeOtpProvider();
  const authService = new AuthService({
    repos: pickAuthRepositories(pgHandle.repositories),
    otpProvider,
    config: {
      tokenSecret: 'stage-41-gokak-uat-token-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const paymentGateway = new SandboxPaymentGateway(PAYMENT_WEBHOOK_SECRET);
  const monitoring = new MonitoringCollector({ storage: 'postgresql' });

  const app = createApp({
    config,
    repositories: pgHandle.repositories,
    authService,
    imageStorage,
    paymentGateway,
    monitoring,
  });

  cleanupCallbacks.push(async () => {
    await pgHandle.close();
    await rm(storageDir, { recursive: true, force: true });
    if (prevPaymentSecret === undefined) {
      delete process.env.PAYMENT_WEBHOOK_SECRET;
    } else {
      process.env.PAYMENT_WEBHOOK_SECRET = prevPaymentSecret;
    }
    if (prevCourierSecret === undefined) {
      delete process.env.COURIER_WEBHOOK_SECRET;
    } else {
      process.env.COURIER_WEBHOOK_SECRET = prevCourierSecret;
    }
  });

  // Seed default platform pricing settings
  const defaultSettings: Array<[string, string]> = [
    ['default_commission_percent', '10'],
    ['pricing.gst_threshold_paise', '100000'],
    ['pricing.gst_low_percent', '5'],
    ['pricing.gst_high_percent', '12'],
    ['pricing.delivery_fee_paise', '4900'],
    ['pricing.delivery_free_above_paise', '199900'],
    ['pricing.cod_limit_paise', '500000'],
  ];
  for (const [key, value] of defaultSettings) {
    if (!(await pgHandle.repositories.settings.findByKey(key))) {
      await pgHandle.repositories.settings.create({ key, value });
    }
  }

  // Seed Gokak Platform Admin
  const adminReg = await authService.register({
    name: 'Gokak Launch Admin',
    email: 'admin.uat@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await pgHandle.repositories.users.update(adminReg.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin.uat@mystylecloset.test',
    password: 'Password123!',
    device: 'web',
  });

  return {
    app,
    pgHandle,
    repositories: pgHandle.repositories,
    otpProvider,
    monitoring,
    adminToken: adminAuth.accessToken,
    adminUserId: adminAuth.user.id,
  };
}

describe('Stage 41 — Gokak First-City PostgreSQL UAT (WF 1–7, PRD §1.6)', () => {
  it('UAT-WF1-01: executes customer OTP auth, Gokak seller & tailor onboarding, approval/rejection, and notifications on PostgreSQL', async () => {
    const ctx = await bootstrapGokakPostgresUat();

    // WF 1.1 & WF 1.2: Customer registration + email OTP request/verify
    await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Kavita Deshpande',
        email: 'kavita.uat@mystylecloset.test',
        password: 'Password123!',
        role: 'customer',
        device: 'android',
      })
      .expect(201);

    await request(ctx.app)
      .post('/api/v1/auth/otp/request')
      .send({ email: 'kavita.uat@mystylecloset.test' })
      .expect(200);

    const otpCode = ctx.otpProvider.getLatestOtp('kavita.uat@mystylecloset.test');
    expect(otpCode).toMatch(/^\d{6}$/);

    const otpVerifyRes = await request(ctx.app)
      .post('/api/v1/auth/otp/verify')
      .send({ email: 'kavita.uat@mystylecloset.test', otp: otpCode, device: 'android' })
      .expect(200);
    const customerToken = otpVerifyRes.body.data.accessToken as string;
    const customerMe = await request(ctx.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(customerMe.body.data.user.email).toBe('kavita.uat@mystylecloset.test');

    // WF 1.2: Gokak seller onboarding -> pending -> approved
    const sellerReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Lakshmi Devi',
        email: 'lakshmi.uat@mystylecloset.test',
        password: 'Password123!',
        role: 'seller',
        device: 'web',
      })
      .expect(201);
    const sellerToken = sellerReg.body.data.accessToken as string;

    const sellerOnboard = await request(ctx.app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        legal_name: 'Lakshmi Silk Emporium',
        gstin: '29AABCL1234D1Z9',
        shop_name: 'Lakshmi Silk Emporium',
        city: 'Gokak',
        address: 'MG Road, Near Basaveshwar Circle, Gokak',
        account_ref: 'ACCT-LAKSHMI-GKK',
        upi_id: 'lakshmisilk@upi',
      })
      .expect(201);
    const sellerId = sellerOnboard.body.data.seller.id as number;
    expect(sellerOnboard.body.data.seller.status).toBe('pending');

    // Pending seller cannot list products yet
    const catRes = await request(ctx.app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ name: 'Ilkal & Silk Sarees', slug: 'ilkal-silk-sarees' })
      .expect(201);
    const categoryId = catRes.body.data.id as number;
    const shopId = (sellerOnboard.body.data.shop?.id ??
      sellerOnboard.body.data.shops?.[0]?.id) as number;

    await request(ctx.app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        shop_id: shopId,
        category_id: categoryId,
        title: 'Blocked Before Approval Saree',
        description: 'Should be blocked while pending',
        price_paise: 150_000,
        mrp_paise: 180_000,
        variants: [{ size: 'Free', colour: 'Red', sku: 'PENDING-1', stock: 5 }],
      })
      .expect(403);

    // Admin approves Lakshmi Silk Emporium
    const approveSellerRes = await request(ctx.app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(approveSellerRes.body.data.seller.status).toBe('approved');

    // Verify seller receives approval notification
    const sellerNotifs = await request(ctx.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    expect(sellerNotifs.body.data.length).toBeGreaterThanOrEqual(1);

    // Second seller applicant rejected cleanly
    const rejectedSellerReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Incomplete Seller',
        email: 'rejected.uat@mystylecloset.test',
        password: 'Password123!',
        role: 'seller',
      })
      .expect(201);
    const rejectedOnboard = await request(ctx.app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${rejectedSellerReg.body.data.accessToken}`)
      .send({
        legal_name: 'Unverified Fabrics',
        shop_name: 'Unverified Fabrics',
        city: 'Gokak',
        address: 'Market Yard, Gokak',
        account_ref: 'ACCT-UNVER-01',
      })
      .expect(201);
    const rejectedRes = await request(ctx.app)
      .post(`/api/v1/admin/sellers/${rejectedOnboard.body.data.seller.id}/reject`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ reason: 'Missing GST verification and bank KYC proof' })
      .expect(200);
    expect(rejectedRes.body.data.seller.status).toBe('rejected');

    // Tailor onboarding & approval in Gokak
    const tailorReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Annapurna Master Tailoring',
        email: 'annapurna.uat@mystylecloset.test',
        password: 'Password123!',
        role: 'tailor',
        device: 'android',
      })
      .expect(201);
    const tailorToken = tailorReg.body.data.accessToken as string;
    const tailorProfileRes = await request(ctx.app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailorToken}`)
      .send({
        turnaround_days: 5,
        service_area: 'Gokak',
        services: [{ garment_type: 'Designer Blouse', base_price_paise: 140_000 }],
      })
      .expect(200);
    const tailorId = tailorProfileRes.body.data.tailor.id as number;

    await request(ctx.app)
      .post(`/api/v1/admin/tailors/${tailorId}/approve`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);

    const gokakTailorsRes = await request(ctx.app)
      .get('/api/v1/tailors?service_area=Gokak')
      .expect(200);
    expect(gokakTailorsRes.body.data).toHaveLength(1);
    expect(gokakTailorsRes.body.data[0].tailor.service_area).toBe('Gokak');
  }, 15_000);

  it('UAT-WF2-01 & UAT-WF4-01 & UAT-WF6-01: runs ready-made purchase, coupon, signed payment webhook idempotency, courier tracking, cancel, return/dispute, invoice & payouts on PostgreSQL', async () => {
    const ctx = await bootstrapGokakPostgresUat();

    // Setup approved Gokak seller & customer
    const sellerReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Lakshmi Silk',
        email: 'lakshmi.wf2@mystylecloset.test',
        password: 'Password123!',
        role: 'seller',
      })
      .expect(201);
    const sellerToken = sellerReg.body.data.accessToken as string;

    const custReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Shruti Patil',
        email: 'shruti.wf2@mystylecloset.test',
        password: 'Password123!',
        role: 'customer',
      })
      .expect(201);
    const custToken = custReg.body.data.accessToken as string;

    const onboard = await request(ctx.app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        legal_name: 'Lakshmi Silk Emporium',
        gstin: '29AABCL1234D1Z9',
        shop_name: 'Lakshmi Silk Emporium',
        city: 'Gokak',
        address: 'MG Road, Gokak',
        account_ref: 'ACCT-LAKSHMI-01',
        upi_id: 'lakshmi@upi',
      })
      .expect(201);
    const sellerId = onboard.body.data.seller.id as number;
    const shopId = (onboard.body.data.shop?.id ?? onboard.body.data.shops?.[0]?.id) as number;

    await request(ctx.app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);

    const catRes = await request(ctx.app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ name: 'Handloom Sarees', slug: 'handloom-sarees' })
      .expect(201);
    const categoryId = catRes.body.data.id as number;

    const prodRes = await request(ctx.app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        shop_id: shopId,
        category_id: categoryId,
        title: 'Gokak Kasuti Ilkal Silk Saree',
        description: 'Authentic North Karnataka handloom silk saree with Kasuti embroidery.',
        price_paise: 250_000,
        mrp_paise: 320_000,
        stitching_available: true,
        status: 'active',
        variants: [{ size: 'Free', colour: 'Crimson', sku: 'GKK-ILKAL-01', stock: 12 }],
      })
      .expect(201);
    const productId = prodRes.body.data.id as number;
    const variantId = prodRes.body.data.variants[0].id as number;

    // Upload product image
    await request(ctx.app)
      .post(`/api/v1/seller/products/${productId}/images`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .set('Content-Type', 'image/png')
      .send(VALID_PNG)
      .expect(201);

    // SEL-03: Bulk update price/stock before launch day
    await request(ctx.app)
      .post('/api/v1/seller/products/bulk-update')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        products: [{ product_id: productId, price_paise: 240_000, mrp_paise: 310_000 }],
        variants: [{ product_id: productId, variant_id: variantId, stock: 10 }],
      })
      .expect(200);

    // Admin creates GOKAK10 launch offer (10% off up to ₹300)
    await request(ctx.app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({
        code: 'GOKAK10',
        type: 'percent',
        value: 10,
        max_discount_paise: 30_000,
        min_order_paise: 100_000,
        valid_from: new Date(Date.now() - 86_400_000).toISOString(),
        valid_to: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        usage_limit: 500,
        funded_by: 'platform',
        description: 'Gokak launch celebration 10% off',
      })
      .expect(201);

    // Customer saves address, searches product, wishlists, adds to cart
    const addrRes = await request(ctx.app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        label: 'Home',
        line1: '24 Raviwar Peth',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
        is_default: true,
      })
      .expect(201);
    const addressId = addrRes.body.data.id as number;

    const searchRes = await request(ctx.app).get('/api/v1/products/search?q=Kasuti').expect(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].price_paise).toBe(240_000);

    await request(ctx.app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ product_id: productId })
      .expect(201);

    await request(ctx.app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ variant_id: variantId, quantity: 1 })
      .expect(201);

    // WF 2.2 Checkout with coupon + Idempotency-Key
    const previewRes = await request(ctx.app)
      .post('/api/v1/orders/preview')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ address_id: addressId, coupon_code: 'GOKAK10' })
      .expect(200);
    expect(previewRes.body.data.discount_paise).toBe(24_000);

    const placeRes = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'uat-gokak-order-1')
      .send({
        address_id: addressId,
        coupon_code: 'GOKAK10',
        expected_total_paise: previewRes.body.data.expected_total_paise,
      })
      .expect(201);
    const order1Id = placeRes.body.data.orders[0].order.id as number;

    // Duplicate placement with same Idempotency-Key replays cleanly without extra order/stock loss
    const replayPlaceRes = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'uat-gokak-order-1')
      .send({
        address_id: addressId,
        coupon_code: 'GOKAK10',
        expected_total_paise: previewRes.body.data.expected_total_paise,
      })
      .expect(200);
    expect(replayPlaceRes.body.data.idempotent_replay).toBe(true);
    expect(replayPlaceRes.body.data.orders[0].order.id).toBe(order1Id);

    // Payment initiation + unsigned webhook rejection (401) + signed callback + duplicate replay
    const initPayRes = await request(ctx.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ order_id: order1Id, method: 'upi', upi_handle: 'shruti@okaxis' })
      .expect(201);
    const gatewayRef = initPayRes.body.data.payments[0].payment.gateway_ref as string;
    const payAmount = initPayRes.body.data.total_amount_paise as number;

    const payCallbackBody = JSON.stringify({
      gateway_ref: gatewayRef,
      status: 'paid',
      amount_paise: payAmount,
      event_id: 'evt-uat-pay-1',
    });

    await request(ctx.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', 'invalid-signature')
      .send(payCallbackBody)
      .expect(401);

    const paySig = signHmac(PAYMENT_WEBHOOK_SECRET, payCallbackBody);
    const cbRes = await request(ctx.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', paySig)
      .send(payCallbackBody)
      .expect(200);
    expect(cbRes.body.data.outcome).toBe('paid');
    expect(cbRes.body.data.order_statuses[0].status).toBe('CONFIRMED');

    // Duplicate callback is idempotent
    const cbReplayRes = await request(ctx.app)
      .post('/api/v1/payments/callback')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', paySig)
      .send(payCallbackBody)
      .expect(200);
    expect(cbReplayRes.body.data.idempotent_replay).toBe(true);

    // WF 4.1 + WF 6.1: Seller packs, prints packing slip, books shipment, courier webhook updates timeline
    await request(ctx.app)
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'PACKED' })
      .expect(200);

    const slipRes = await request(ctx.app)
      .get(`/api/v1/dashboard/seller/orders/${order1Id}/packing-slip`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    expect(slipRes.body.data.order_id).toBe(order1Id);

    const shipRes = await request(ctx.app)
      .post('/api/v1/shipping/shipments')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ order_id: order1Id, courier: 'Delhivery', tracking_no: 'DLV-GKK-10001' })
      .expect(201);
    expect(shipRes.body.data.shipment.tracking_no).toBe('DLV-GKK-10001');

    // Unsigned courier event rejected (401)
    await request(ctx.app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .send({ tracking_no: 'DLV-GKK-10001', status: 'OUT_FOR_DELIVERY' })
      .expect(401);

    for (const evtStatus of ['OUT_FOR_DELIVERY', 'DELIVERED']) {
      const evtBody = JSON.stringify({ tracking_no: 'DLV-GKK-10001', status: evtStatus });
      const evtSig = signHmac(COURIER_WEBHOOK_SECRET, evtBody);
      await request(ctx.app)
        .post('/api/v1/shipping/events')
        .set('Content-Type', 'application/json')
        .set('x-courier-signature', evtSig)
        .send(evtBody)
        .expect(200);
    }

    const trackingRes = await request(ctx.app)
      .get(`/api/v1/shipping/orders/${order1Id}`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    expect(trackingRes.body.data.shipment.status).toBe('DELIVERED');
    expect(trackingRes.body.data.events.map((e: { status: string }) => e.status)).toEqual([
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // CUS-15 Invoice + CUS-14 Review + SEL-08 Seller Reply
    const invRes = await request(ctx.app)
      .get(`/api/v1/orders/${order1Id}/invoice`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    expect(invRes.body.data.invoice_number).toBe(`MSC-INV-${String(order1Id).padStart(6, '0')}`);

    const revRes = await request(ctx.app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        product_id: productId,
        rating: 5,
        comment: 'Exquisite Kasuti border and quick Gokak delivery!',
      })
      .expect(201);
    expect(revRes.body.data.verified_buyer).toBe(true);

    await request(ctx.app)
      .post(`/api/v1/reviews/${revRes.body.data.id}/reply`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ reply: 'Dhanyavaadagalu! Glad you loved our Gokak handloom saree.' })
      .expect(200);

    // WF 4.2 Seller payouts (commission + TDS)
    const payoutRes = await request(ctx.app)
      .post('/api/v1/dashboard/seller/payouts/generate')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({})
      .expect(201);
    const payoutId = payoutRes.body.data.id as number;
    expect(payoutRes.body.data.status).toBe('pending');
    expect(payoutRes.body.data.net_paise).toBeGreaterThan(0);
    expect(payoutRes.body.data.commission_paise).toBeGreaterThan(0);
    expect(payoutRes.body.data.tax_deducted_paise).toBeGreaterThan(0);

    const markPaidRes = await request(ctx.app)
      .post(`/api/v1/dashboard/payouts/${payoutId}/mark-paid`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(markPaidRes.body.data.status).toBe('paid');

    // WF 2.3 Cancel paid order before dispatch -> stock restored & refund issued
    await request(ctx.app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ variant_id: variantId, quantity: 2 })
      .expect(201);
    const order2Place = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ address_id: addressId })
      .expect(201);
    const order2Id = order2Place.body.data.orders[0].order.id as number;
    const pay2 = await request(ctx.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ order_id: order2Id, method: 'card' })
      .expect(201);
    await request(ctx.app)
      .post(`/api/v1/payments/${pay2.body.data.payments[0].payment.id}/sandbox-complete`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'paid' })
      .expect(200);

    const cancelRes = await request(ctx.app)
      .post(`/api/v1/orders/${order2Id}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Changed occasion plans' })
      .expect(200);
    expect(cancelRes.body.data.order.status).toBe('REFUNDED');
    expect(cancelRes.body.data.refunds.length).toBeGreaterThanOrEqual(1);
    expect((await ctx.repositories.product_variants.findById(variantId))?.stock).toBe(9);

    // WF 2.4 Return + disputed return resolved by Admin
    await request(ctx.app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ variant_id: variantId, quantity: 1 })
      .expect(201);
    const order3Place = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ address_id: addressId })
      .expect(201);
    const order3Id = order3Place.body.data.orders[0].order.id as number;
    const pay3 = await request(ctx.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ order_id: order3Id, method: 'upi' })
      .expect(201);
    await request(ctx.app)
      .post(`/api/v1/payments/${pay3.body.data.payments[0].payment.id}/sandbox-complete`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'paid' })
      .expect(200);

    for (const st of ['PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      await request(ctx.app)
        .patch(`/api/v1/orders/${order3Id}/status`)
        .set('Authorization', `Bearer ${ctx.adminToken}`)
        .send({ status: st })
        .expect(200);
    }

    const retReqRes = await request(ctx.app)
      .post(`/api/v1/orders/${order3Id}/return`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Zari thread loose along pallu', is_defective: true })
      .expect(200);
    const returnRequestId = retReqRes.body.data.return_request.id as number;

    // Seller disputes condition -> Admin resolves with refund
    await request(ctx.app)
      .post(`/api/v1/orders/${order3Id}/return-condition`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ acceptable: false, dispute_reason: 'Price tag detached' })
      .expect(200);

    const resolveRes = await request(ctx.app)
      .post(`/api/v1/admin/disputes/${returnRequestId}/resolve`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ decision: 'refund', reason: 'Verified loose zari weave photo evidence' })
      .expect(200);
    expect(resolveRes.body.data.order_status).toBe('REFUNDED');
    expect(resolveRes.body.data.status).toBe('resolved_refund');
    expect(resolveRes.body.data.refund_id).toBeGreaterThan(0);
  }, 20_000);

  it('UAT-WF3-01 & UAT-WF5-01: executes custom stitching (50% advance + 50% balance + rework), admin oversight, monitoring & backup/restore on PostgreSQL', async () => {
    const ctx = await bootstrapGokakPostgresUat();

    // Register & approve tailor + customer
    const tailorReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Annapurna Master Tailoring',
        email: 'annapurna.wf3@mystylecloset.test',
        password: 'Password123!',
        role: 'tailor',
      })
      .expect(201);
    const tailorToken = tailorReg.body.data.accessToken as string;

    const custReg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Deepa Kulkarni',
        email: 'deepa.wf3@mystylecloset.test',
        password: 'Password123!',
        role: 'customer',
      })
      .expect(201);
    const custToken = custReg.body.data.accessToken as string;

    const tailorProf = await request(ctx.app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailorToken}`)
      .send({
        turnaround_days: 6,
        service_area: 'Gokak',
        services: [{ garment_type: 'Lehenga Blouse', base_price_paise: 180_000 }],
      })
      .expect(200);
    const tailorId = tailorProf.body.data.tailor.id as number;
    await request(ctx.app)
      .post(`/api/v1/admin/tailors/${tailorId}/approve`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);

    // WF 3.1: Measurement + design upload + quote + 50% advance + progress + 50% balance + rework
    const addrRes = await request(ctx.app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        label: 'Home',
        line1: '8 Vidya Nagar',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
        is_default: true,
      })
      .expect(201);
    const addressId = addrRes.body.data.id as number;

    const measRes = await request(ctx.app)
      .post('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        label: 'Deepa Festive Blouse',
        unit: 'inch',
        measurements: { bust: 36, waist: 30, hip: 38, length: 15, shoulder: 14.5 },
      })
      .expect(201);

    const designRes = await request(ctx.app)
      .post('/api/v1/stitching/designs/upload')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Content-Type', 'image/png')
      .send(VALID_PNG)
      .expect(201);

    const stitchReqRes = await request(ctx.app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        tailor_id: tailorId,
        measurement_id: measRes.body.data.id,
        fabric_source: 'customer',
        design_image_urls: [designRes.body.data.url],
      })
      .expect(201);
    const stitchReqId = stitchReqRes.body.data.stitch_request.id as number;

    const quoteRes = await request(ctx.app)
      .post(`/api/v1/stitching/tailor/requests/${stitchReqId}/quotations`)
      .set('Authorization', `Bearer ${tailorToken}`)
      .send({
        price_paise: 180_000,
        promised_date: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
        expires_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      })
      .expect(201);
    const quotationId = quoteRes.body.data.latest_quotation.id as number;

    await request(ctx.app)
      .post(`/api/v1/stitching/requests/${stitchReqId}/quotations/${quotationId}/accept`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);

    const orderPlace = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ address_id: addressId, include_cart: false, stitch_request_ids: [stitchReqId] })
      .expect(201);
    const stitchOrderId = orderPlace.body.data.orders[0].order.id as number;

    // 50% advance payment
    const advInit = await request(ctx.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ order_id: stitchOrderId, method: 'upi', phase: 'advance' })
      .expect(201);
    await request(ctx.app)
      .post(`/api/v1/payments/${advInit.body.data.payments[0].payment.id}/sandbox-complete`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'paid' })
      .expect(200);

    // Tailor updates stitching progress
    for (const stage of ['CUTTING', 'STITCHING', 'QUALITY_CHECK', 'READY']) {
      await request(ctx.app)
        .post(`/api/v1/stitching/tailor/requests/${stitchReqId}/progress`)
        .set('Authorization', `Bearer ${tailorToken}`)
        .send({ stage })
        .expect(200);
    }

    // Remaining 50% balance payment before delivery
    const balInit = await request(ctx.app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ order_id: stitchOrderId, method: 'card', phase: 'balance' })
      .expect(201);
    await request(ctx.app)
      .post(`/api/v1/payments/${balInit.body.data.payments[0].payment.id}/sandbox-complete`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'paid' })
      .expect(200);

    for (const st of ['PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      await request(ctx.app)
        .patch(`/api/v1/orders/${stitchOrderId}/status`)
        .set('Authorization', `Bearer ${ctx.adminToken}`)
        .send({ status: st })
        .expect(200);
    }

    // Rework request & completion
    const reworkReq = await request(ctx.app)
      .post(`/api/v1/orders/${stitchOrderId}/rework`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ instructions: 'Shorten sleeve length by 0.5 inch' })
      .expect(200);
    const returnRequestId = reworkReq.body.data.return_request.id as number;
    await request(ctx.app)
      .post(`/api/v1/stitching/tailor/rework/${returnRequestId}`)
      .set('Authorization', `Bearer ${tailorToken}`)
      .send({ status: 'rework_in_progress', note: 'Received blouse for alteration' })
      .expect(200);
    await request(ctx.app)
      .post(`/api/v1/stitching/tailor/rework/${returnRequestId}`)
      .set('Authorization', `Bearer ${tailorToken}`)
      .send({ status: 'rework_completed', note: 'Completed sleeve alteration' })
      .expect(200);

    // WF 5.1: Admin commission rule, platform own product, reports, audit logs, health & metrics
    const catRes = await request(ctx.app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ name: 'Platform Exclusives', slug: 'platform-exclusives' })
      .expect(201);
    const categoryId = catRes.body.data.id as number;

    await request(ctx.app)
      .put('/api/v1/admin/commission/default')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ commission_percent: 12 })
      .expect(200);
    await request(ctx.app)
      .put(`/api/v1/admin/commission/categories/${categoryId}`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ commission_percent: 8 })
      .expect(200);

    await request(ctx.app)
      .post('/api/v1/admin/own-products')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({
        category_id: categoryId,
        title: 'MSC Gokak Silk Stole',
        description: 'Platform-owned curated silk stole',
        price_paise: 99_000,
        mrp_paise: 129_000,
        cost_paise: 52_000,
        stitching_available: false,
        status: 'active',
        sku: 'MSC-GKK-STOLE-1',
        stock: 25,
      })
      .expect(201);

    const ownListRes = await request(ctx.app)
      .get('/api/v1/admin/own-products')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(ownListRes.body.data).toHaveLength(1);

    const marginsRes = await request(ctx.app)
      .get('/api/v1/admin/own-products/margins')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(marginsRes.body.data.shop_name).toBeTruthy();
    expect(marginsRes.body.data.summary).toBeDefined();

    const monitorRes = await request(ctx.app)
      .get('/api/v1/admin/monitor')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(monitorRes.body.data.summary.total_orders).toBeGreaterThanOrEqual(1);
    expect(monitorRes.body.data.summary.paid_payments).toBeGreaterThanOrEqual(2);

    const auditRes = await request(ctx.app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(3);

    const readyRes = await request(ctx.app).get('/health/ready').expect(200);
    expect(readyRes.body.data.ready).toBe(true);
    expect(readyRes.body.data.storage).toBe('postgresql');

    const metricsRes = await request(ctx.app).get('/health/metrics').expect(200);
    expect(metricsRes.body.data.requests_total).toBeGreaterThan(10);

    // Verified PostgreSQL backup & clean-instance restore round-trip after UAT load
    const snapshot = await createDatabaseBackup(ctx.pgHandle.client);
    expect(snapshot.total_rows).toBeGreaterThan(10);
    expect(snapshot.row_counts.orders).toBeGreaterThanOrEqual(1);
    expect(snapshot.row_counts.payments).toBeGreaterThanOrEqual(2);
    expect(snapshot.row_counts.audit_logs).toBeGreaterThanOrEqual(3);

    const recoveryHandle = createPostgresRepositoriesWithClient();
    try {
      const restored = await restoreDatabaseBackup(recoveryHandle.client, snapshot);
      expect(restored.verified_checksum).toBe(true);
      expect(restored.total_rows_restored).toBe(snapshot.total_rows);

      // Sequence continues cleanly after restored IDs
      const extraUser = await recoveryHandle.repositories.users.create({
        role: 'customer',
        name: 'Post-Recovery Customer',
        phone: null,
        email: 'recovery.uat@mystylecloset.test',
        password_hash: 'hash-123',
        status: 'active',
      });
      expect(extraUser.id).toBeGreaterThan(0);
    } finally {
      await recoveryHandle.close();
    }
  }, 20_000);
});
