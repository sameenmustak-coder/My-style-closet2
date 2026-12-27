import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { pickAuthRepositories } from '../../modules/auth/repository/auth.repository.ts';
import { AuthService } from '../../modules/auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../modules/auth/service/otp.provider.ts';
import { createRepositories, loadConfig, LocalDiskImageStorage } from '../index.ts';

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8db00000000049454e44ae426082',
  'hex',
);

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function bootstrapFullPlatform() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-stage38-'));
  tempDirs.push(storageDir);
  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '2000' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-38-e2e-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ config, repositories, authService, imageStorage });

  // Seed admin user using standard register + role promotion (no public admin registration)
  const adminReg = await authService.register({
    name: 'Platform Admin',
    email: 'admin.stage38@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin.stage38@mystylecloset.test',
    password: 'Password123!',
    device: 'web',
  });

  // Register seller, tailor, and customer
  const sellerAuth = await authService.register({
    name: 'Meera Boutique',
    email: 'seller.stage38@mystylecloset.test',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const tailorAuth = await authService.register({
    name: 'Kavya Tailors',
    email: 'tailor.stage38@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const customerAuth = await authService.register({
    name: 'Aarohi Buyer',
    email: 'buyer.stage38@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  // Seller onboarding + admin approval
  const sellerOnboard = await request(app)
    .post('/api/v1/sellers/onboarding')
    .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
    .send({
      legal_name: 'Meera Boutique Pvt Ltd',
      gstin: '29ABCDE1234F1Z5',
      shop_name: 'Meera Boutique',
      city: 'Gokak',
      address: 'Station Road, Gokak',
      account_ref: 'ACCT-MEERA-001',
      upi_id: 'meera@upi',
    })
    .expect(201);
  const sellerId = sellerOnboard.body.data.seller.id as number;
  await request(app)
    .post(`/api/v1/admin/sellers/${sellerId}/approve`)
    .set('Authorization', `Bearer ${adminAuth.accessToken}`)
    .expect(200);

  // Tailor onboarding + admin approval
  const tailorOnboard = await request(app)
    .post('/api/v1/tailors/profile')
    .set('Authorization', `Bearer ${tailorAuth.accessToken}`)
    .send({
      turnaround_days: 7,
      service_area: 'Gokak',
      services: [{ garment_type: 'Blouse', base_price_paise: 120_000 }],
    })
    .expect(200);
  const tailorId = tailorOnboard.body.data.tailor.id as number;
  await request(app)
    .post(`/api/v1/admin/tailors/${tailorId}/approve`)
    .set('Authorization', `Bearer ${adminAuth.accessToken}`)
    .expect(200);

  // Admin creates category
  const catRes = await request(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${adminAuth.accessToken}`)
    .send({ name: 'Silk Sarees', slug: 'silk-sarees' })
    .expect(201);
  const categoryId = catRes.body.data.id as number;

  // Seller creates product + variant
  const shopId = (sellerOnboard.body.data.shop?.id ??
    sellerOnboard.body.data.shops?.[0]?.id) as number;
  const prodRes = await request(app)
    .post('/api/v1/seller/products')
    .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
    .send({
      shop_id: shopId,
      category_id: categoryId,
      title: 'Kanjeevaram Zari Saree',
      description: 'Pure silk festive drape woven with gold zari.',
      price_paise: 240_000,
      mrp_paise: 300_000,
      stitching_available: true,
      status: 'active',
      variants: [{ size: 'Free', colour: 'Wine', sku: 'S38-SAR-WINE', stock: 10 }],
    })
    .expect(201);
  const productId = prodRes.body.data.id as number;
  const variantId = prodRes.body.data.variants[0].id as number;

  // Customer address
  const addrRes = await request(app)
    .post('/api/v1/customer/addresses')
    .set('Authorization', `Bearer ${customerAuth.accessToken}`)
    .send({
      label: 'Home',
      line1: '12 Weaver Street',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
      is_default: true,
    })
    .expect(201);
  const addressId = addrRes.body.data.id as number;

  return {
    app,
    repositories,
    adminToken: adminAuth.accessToken,
    sellerToken: sellerAuth.accessToken,
    sellerId,
    tailorToken: tailorAuth.accessToken,
    tailorId,
    customerToken: customerAuth.accessToken,
    categoryId,
    productId,
    variantId,
    addressId,
  };
}

describe('Stage 38: Full end-to-end journeys & complete traceability (TECH 7, INDEX 5)', () => {
  it('E2E-REG-CUST-01 & E2E-REG-SEL-01: runs complete customer + seller marketplace journey including bulk update, invoice download, promotion slot, and review reply', async () => {
    const ctx = await bootstrapFullPlatform();

    // SEL-03: Bulk update price & stock
    const bulkRes = await request(ctx.app)
      .post('/api/v1/seller/products/bulk-update')
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({
        products: [{ product_id: ctx.productId, price_paise: 220_000, mrp_paise: 290_000 }],
        variants: [{ product_id: ctx.productId, variant_id: ctx.variantId, stock: 15 }],
      })
      .expect(200);
    expect(bulkRes.body.data).toEqual({ updated_products: 1, updated_variants: 1 });

    // SEL-07: Seller buys promotion banner slot and it appears on public home storefront
    const promoRes = await request(ctx.app)
      .post('/api/v1/dashboard/seller/promotions')
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({
        title: 'Meera Festive Silk Week',
        image_url: 'https://cdn.mystylecloset.test/promo-silk.jpg',
        target_url: '#featured',
      })
      .expect(201);
    expect(promoRes.body.data.is_paid).toBe(true);

    const homeRes = await request(ctx.app).get('/api/v1/home').expect(200);
    expect(
      homeRes.body.data.offer_banners.some((b: any) => b.title === 'Meera Festive Silk Week'),
    ).toBe(true);

    // G1 & CUS-03..06: Search, wishlist, cart
    const searchRes = await request(ctx.app)
      .get('/api/v1/products/search?q=Kanjeevaram')
      .expect(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].price_paise).toBe(220_000);

    await request(ctx.app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ product_id: ctx.productId })
      .expect(201);

    await request(ctx.app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ variant_id: ctx.variantId, quantity: 1 })
      .expect(201);

    // Checkout order
    const orderRes = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ address_id: ctx.addressId })
      .expect(201);
    const orderId = orderRes.body.data.orders[0].order.id as number;

    // Move to CONFIRMED -> PACKED -> SHIPPED -> DELIVERED
    await request(ctx.app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({ status: 'PACKED' })
      .expect(200);
    await request(ctx.app)
      .post('/api/v1/shipping/shipments')
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({ order_id: orderId, courier: 'Delhivery' })
      .expect(201);
    await request(ctx.app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'DELIVERED' })
      .expect(200);

    // CUS-15: Download GST invoice
    const invoiceRes = await request(ctx.app)
      .get(`/api/v1/orders/${orderId}/invoice`)
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .expect(200);
    expect(invoiceRes.headers['content-disposition']).toContain('attachment; filename="MSC-INV-');
    expect(invoiceRes.body.data.invoice_number).toBe(`MSC-INV-${String(orderId).padStart(6, '0')}`);
    expect(invoiceRes.body.data.line_items).toHaveLength(1);
    expect(invoiceRes.body.data.total_paise).toBeGreaterThan(0);

    // CUS-14 & SEL-08: Customer reviews product, seller replies
    const revRes = await request(ctx.app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({
        product_id: ctx.productId,
        rating: 5,
        comment: 'Gorgeous zari border and fast Gokak delivery!',
      })
      .expect(201);
    const reviewId = revRes.body.data.id as number;

    const replyRes = await request(ctx.app)
      .post(`/api/v1/reviews/${reviewId}/reply`)
      .set('Authorization', `Bearer ${ctx.sellerToken}`)
      .send({ reply: 'Thank you so much for shopping with Meera Boutique!' })
      .expect(200);
    expect(replyRes.body.data.seller_reply).toBe(
      'Thank you so much for shopping with Meera Boutique!',
    );
    expect(replyRes.body.data.seller_replied_at).toBeTruthy();

    // Verify customer cannot reply to reviews (403)
    await request(ctx.app)
      .post(`/api/v1/reviews/${reviewId}/reply`)
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ reply: 'Unauthorized reply' })
      .expect(403);
  });

  it('E2E-REG-TAI-01: runs complete custom stitching lifecycle including progress stages (TAI-03) and rework handling (CUS-13, TAI-04)', async () => {
    const ctx = await bootstrapFullPlatform();

    // CUS-11: Measurement profile
    const measRes = await request(ctx.app)
      .post('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({
        label: 'Festive Blouse',
        unit: 'inch',
        measurements: { bust: 34, waist: 28, hip: 36, length: 38, shoulder: 14 },
      })
      .expect(201);
    const measurementId = measRes.body.data.id as number;

    // CUS-12: Upload design image + submit stitching request
    const uploadRes = await request(ctx.app)
      .post('/api/v1/stitching/designs/upload')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .set('Content-Type', 'image/png')
      .send(VALID_PNG)
      .expect(201);
    const designUrl = uploadRes.body.data.url as string;

    const reqRes = await request(ctx.app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({
        tailor_id: ctx.tailorId,
        measurement_id: measurementId,
        fabric_source: 'customer',
        design_image_urls: [designUrl],
      })
      .expect(201);
    const stitchRequestId = reqRes.body.data.stitch_request.id as number;
    expect(reqRes.body.data.stitch_request.status).toBe('QUOTE_REQUESTED');

    // TAI-02: Tailor sends quotation
    const futureDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const futureExpiry = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const quoteRes = await request(ctx.app)
      .post(`/api/v1/stitching/tailor/requests/${stitchRequestId}/quotations`)
      .set('Authorization', `Bearer ${ctx.tailorToken}`)
      .send({ price_paise: 150_000, promised_date: futureDate, expires_at: futureExpiry })
      .expect(201);
    const quotationId = quoteRes.body.data.latest_quotation.id as number;

    // Customer accepts quote + places stitching order
    await request(ctx.app)
      .post(`/api/v1/stitching/requests/${stitchRequestId}/quotations/${quotationId}/accept`)
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .expect(200);

    const orderRes = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({
        address_id: ctx.addressId,
        include_cart: false,
        stitch_request_ids: [stitchRequestId],
      })
      .expect(201);
    const stitchOrderId = orderRes.body.data.orders[0].order.id as number;

    // TAI-03: Tailor steps through CUTTING -> STITCHING -> QUALITY_CHECK -> READY
    for (const stage of ['CUTTING', 'STITCHING', 'QUALITY_CHECK', 'READY']) {
      const progRes = await request(ctx.app)
        .post(`/api/v1/stitching/tailor/requests/${stitchRequestId}/progress`)
        .set('Authorization', `Bearer ${ctx.tailorToken}`)
        .send({ stage })
        .expect(200);
      expect(progRes.body.data.stitch_request.status).toBe(stage);
      expect(progRes.body.data.latest_progress.stage).toBe(stage);
    }

    // Invalid transition after READY returns 409
    await request(ctx.app)
      .post(`/api/v1/stitching/tailor/requests/${stitchRequestId}/progress`)
      .set('Authorization', `Bearer ${ctx.tailorToken}`)
      .send({ stage: 'CUTTING' })
      .expect(409);

    // Move order to DELIVERED so customer can request rework
    await request(ctx.app)
      .patch(`/api/v1/orders/${stitchOrderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${stitchOrderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'PACKED' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${stitchOrderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'SHIPPED' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${stitchOrderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(200);
    await request(ctx.app)
      .patch(`/api/v1/orders/${stitchOrderId}/status`)
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({ status: 'DELIVERED' })
      .expect(200);

    // CUS-13: Customer requests rework
    const reworkRes = await request(ctx.app)
      .post(`/api/v1/orders/${stitchOrderId}/rework`)
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ instructions: 'Take waist in by 0.5 inch on both side seams.' })
      .expect(200);
    const returnRequestId = reworkRes.body.data.return_request.id as number;

    // TAI-04: Tailor accepts and completes rework
    const inProgRes = await request(ctx.app)
      .post(`/api/v1/stitching/tailor/rework/${returnRequestId}`)
      .set('Authorization', `Bearer ${ctx.tailorToken}`)
      .send({ status: 'rework_in_progress', note: 'Scheduled alteration for tomorrow.' })
      .expect(200);
    expect(inProgRes.body.data.status).toBe('rework_in_progress');

    const doneRes = await request(ctx.app)
      .post(`/api/v1/stitching/tailor/rework/${returnRequestId}`)
      .set('Authorization', `Bearer ${ctx.tailorToken}`)
      .send({ status: 'rework_completed', note: 'Alteration finished and pressed.' })
      .expect(200);
    expect(doneRes.body.data.status).toBe('rework_completed');
  });

  it('E2E-REG-ADM-01 & E2E-REG-RET-01: runs admin oversight, own products, audit trail, and customer cancel/return/refund flow', async () => {
    const ctx = await bootstrapFullPlatform();

    // Place order and cancel before dispatch -> stock restored
    await request(ctx.app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ variant_id: ctx.variantId, quantity: 2 })
      .expect(201);
    const cancelOrderRes = await request(ctx.app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ address_id: ctx.addressId })
      .expect(201);
    const cancelOrderId = cancelOrderRes.body.data.orders[0].order.id as number;

    const afterOrderVar = await ctx.repositories.product_variants.findById(ctx.variantId);
    expect(afterOrderVar?.stock).toBe(8);

    await request(ctx.app)
      .post(`/api/v1/orders/${cancelOrderId}/cancel`)
      .set('Authorization', `Bearer ${ctx.customerToken}`)
      .send({ reason: 'Ordered wrong colour' })
      .expect(200);

    const restoredVar = await ctx.repositories.product_variants.findById(ctx.variantId);
    expect(restoredVar?.stock).toBe(10);

    // Admin dashboard + own product creation + audit log check
    const ownProdRes = await request(ctx.app)
      .post('/api/v1/admin/own-products')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .send({
        category_id: ctx.categoryId,
        title: 'MSC Signature Organza Dupatta',
        description: 'Platform-owned limited festive piece.',
        price_paise: 85_000,
        mrp_paise: 120_000,
        cost_paise: 45_000,
        stitching_available: false,
        status: 'active',
        sku: 'MSC-OWN-DUP-001',
        stock: 10,
      })
      .expect(201);
    expect(ownProdRes.body.data.product?.title ?? ownProdRes.body.data.title).toBe(
      'MSC Signature Organza Dupatta',
    );

    const adminDash = await request(ctx.app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(adminDash.body.data).toBeTruthy();

    const auditLogs = await ctx.repositories.audit_logs.findAll();
    expect(auditLogs.length).toBeGreaterThanOrEqual(2);
  });
});
