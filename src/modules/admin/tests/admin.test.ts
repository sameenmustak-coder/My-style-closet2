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
} from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickAdminRepositories } from '../repository/admin.repository.ts';
import { AdminService } from '../service/admin.service.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupAdminEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-admin-test-'));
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
      tokenSecret: 'stage-32-admin-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const adminService = new AdminService(pickAdminRepositories(repositories));
  const app = createApp({ config, repositories, authService, imageStorage, adminService });

  const adminReg = await authService.register({
    name: 'Super Admin',
    email: 'admin-mod@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const admin = await authService.loginWithPassword({
    email: 'admin-mod@example.com',
    password: 'Password123!',
    device: 'web',
  });

  const customer = await authService.register({
    name: 'Priya Nair',
    email: 'priya-mod@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const sellerAuth = await authService.register({
    name: 'Loom House',
    email: 'loomhouse-mod@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const tailorAuth = await authService.register({
    name: 'Master Kiran',
    email: 'kiran-mod@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });

  const sellerRecord = (
    await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id)
  )[0]!;
  await repositories.sellers.update(sellerRecord.id, {
    legal_name: 'Loom House Studio',
    status: 'pending',
    commission_percent: 10,
  });
  const shop = await repositories.shops.create({
    seller_id: sellerRecord.id,
    name: 'Loom House Studio',
    city: 'Gokak',
    address: 'Main Market',
    logo_url: null,
    active: true,
  });
  const tailorRecord = (
    await repositories.tailors.findWhere((t) => t.user_id === tailorAuth.user.id)
  )[0]!;
  await repositories.tailors.update(tailorRecord.id, {
    status: 'pending',
    service_area: 'Gokak',
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Sarees',
    slug: 'sarees',
  });
  const product = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Ilkal Silk Saree',
    description: 'Traditional handloom weave',
    price_paise: 300_000,
    mrp_paise: 350_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variant = await repositories.product_variants.create({
    product_id: product.id,
    size: 'Free',
    colour: 'Wine',
    sku: 'ILK-WINE-01',
    stock: 10,
  });
  const address = await repositories.addresses.create({
    user_id: customer.user.id,
    label: 'Home',
    line1: '10 Station Road',
    city: 'Gokak',
    state: 'Karnataka',
    pincode: '591307',
    is_default: true,
  });
  const order = await repositories.orders.create({
    user_id: customer.user.id,
    address_id: address.id,
    status: 'RETURN_REQUESTED',
    subtotal_paise: 300_000,
    discount_paise: 0,
    delivery_paise: 0,
    tax_paise: 15_000,
    total_paise: 315_000,
  });
  await repositories.order_items.create({
    order_id: order.id,
    variant_id: variant.id,
    shop_id: shop.id,
    quantity: 1,
    unit_price_paise: 300_000,
    commission_paise: 30_000,
  });
  await repositories.payments.create({
    order_id: order.id,
    method: 'upi',
    status: 'paid',
    gateway_ref: 'GW-ADM-001',
    amount_paise: 315_000,
  });
  const dispute = await repositories.return_requests.create({
    order_id: order.id,
    user_id: customer.user.id,
    reason: 'Blouse shade mismatch',
    photos: [],
    status: 'open',
    refund_id: null,
  });
  const review = await repositories.reviews.create({
    product_id: product.id,
    user_id: customer.user.id,
    rating: 2,
    comment: 'Flagged spam comment',
    abuse_reported: true,
  });
  await repositories.coupons.create({
    code: 'FESTIVE10',
    type: 'percent',
    value: 10,
    max_discount_paise: 50_000,
    min_order_paise: 100_000,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_to: '2027-12-31T23:59:59.000Z',
    usage_limit: 100,
    funded_by: 'platform',
    active: true,
  });

  return {
    app,
    repositories,
    adminService,
    admin,
    customer,
    sellerAuth,
    tailorAuth,
    sellerRecord,
    tailorRecord,
    category,
    product,
    order,
    dispute,
    review,
  };
}

describe('Stage 32: Admin Panel (ADM-01 to ADM-10; WF 5)', () => {
  it('API-ADM-01: enforces admin-only access on every admin endpoint', async () => {
    const {
      app,
      customer,
      sellerAuth,
      tailorAuth,
      sellerRecord,
      category,
      product,
      dispute,
      review,
    } = await setupAdminEnv();

    const endpoints: Array<{
      method: 'get' | 'post' | 'put' | 'patch';
      url: string;
      body?: object;
    }> = [
      { method: 'get', url: '/api/v1/admin/overview' },
      { method: 'get', url: '/api/v1/admin/approvals' },
      { method: 'get', url: '/api/v1/admin/commission' },
      { method: 'put', url: '/api/v1/admin/commission/default', body: { commission_percent: 12 } },
      {
        method: 'put',
        url: `/api/v1/admin/commission/categories/${category.id}`,
        body: { commission_percent: 8 },
      },
      {
        method: 'put',
        url: `/api/v1/admin/commission/sellers/${sellerRecord.id}`,
        body: { commission_percent: 15 },
      },
      { method: 'get', url: '/api/v1/admin/offers' },
      { method: 'get', url: '/api/v1/admin/monitor' },
      { method: 'get', url: '/api/v1/admin/disputes' },
      {
        method: 'post',
        url: `/api/v1/admin/disputes/${dispute.id}/resolve`,
        body: { decision: 'refund' },
      },
      { method: 'get', url: '/api/v1/admin/reviews/flagged' },
      {
        method: 'patch',
        url: `/api/v1/admin/products/${product.id}/moderate`,
        body: { status: 'hidden' },
      },
      {
        method: 'patch',
        url: `/api/v1/admin/reviews/${review.id}/moderate`,
        body: { action: 'approve' },
      },
      { method: 'get', url: '/api/v1/admin/reports' },
      { method: 'get', url: '/api/v1/admin/platform-products' },
      {
        method: 'post',
        url: '/api/v1/admin/platform-products',
        body: {
          category_id: category.id,
          title: 'Own Brand Kurta',
          description: 'Platform exclusive',
          price_paise: 150_000,
          mrp_paise: 180_000,
          sku: 'MSC-OWN-001',
        },
      },
      { method: 'get', url: '/api/v1/admin/audit-logs' },
    ];

    for (const ep of endpoints) {
      await request(app)[ep.method](ep.url).send(ep.body).expect(401);
      for (const nonAdmin of [customer, sellerAuth, tailorAuth]) {
        await request(app)
          [ep.method](ep.url)
          .set('Authorization', `Bearer ${nonAdmin.accessToken}`)
          .send(ep.body)
          .expect(403);
      }
    }
  });

  it('API-ADM-02: executes every admin action and records all mutations in audit_logs', async () => {
    const {
      app,
      repositories,
      admin,
      sellerRecord,
      tailorRecord,
      category,
      product,
      dispute,
      review,
    } = await setupAdminEnv();
    const auth = `Bearer ${admin.accessToken}`;

    // Approvals (via existing admin/sellers & admin/tailors endpoints + admin overview)
    const approvalsBefore = await request(app)
      .get('/api/v1/admin/approvals')
      .set('Authorization', auth)
      .expect(200);
    expect(approvalsBefore.body.data.sellers).toHaveLength(1);
    expect(approvalsBefore.body.data.tailors).toHaveLength(1);

    await request(app)
      .post(`/api/v1/admin/sellers/${sellerRecord.id}/approve`)
      .set('Authorization', auth)
      .expect(200);
    await request(app)
      .post(`/api/v1/admin/tailors/${tailorRecord.id}/approve`)
      .set('Authorization', auth)
      .expect(200);

    // Commission settings: global, per category, per seller (ADM-03)
    await request(app)
      .put('/api/v1/admin/commission/default')
      .set('Authorization', auth)
      .send({ commission_percent: 12 })
      .expect(200);
    await request(app)
      .put('/api/v1/admin/commission/default')
      .set('Authorization', auth)
      .send({ commission_percent: 11 })
      .expect(200);
    await request(app)
      .put(`/api/v1/admin/commission/categories/${category.id}`)
      .set('Authorization', auth)
      .send({ commission_percent: 9 })
      .expect(200);
    await request(app)
      .put(`/api/v1/admin/commission/sellers/${sellerRecord.id}`)
      .set('Authorization', auth)
      .send({ commission_percent: 14 })
      .expect(200);

    const comm = await request(app)
      .get('/api/v1/admin/commission')
      .set('Authorization', auth)
      .expect(200);
    expect(comm.body.data.default_commission_percent).toBe(11);
    expect(comm.body.data.category_commissions[0].commission_percent).toBe(9);
    expect(comm.body.data.seller_commissions[0].commission_percent).toBe(14);

    // Offers, monitor, flagged reviews (ADM-04, ADM-05)
    const offers = await request(app)
      .get('/api/v1/admin/offers')
      .set('Authorization', auth)
      .expect(200);
    expect(offers.body.data).toHaveLength(1);

    const monitor = await request(app)
      .get('/api/v1/admin/monitor')
      .set('Authorization', auth)
      .expect(200);
    expect(monitor.body.data.summary.total_orders).toBe(1);
    expect(monitor.body.data.summary.paid_payments).toBe(1);

    // Dispute resolution: refund (ADM-06)
    const disputeRes = await request(app)
      .post(`/api/v1/admin/disputes/${dispute.id}/resolve`)
      .set('Authorization', auth)
      .send({ decision: 'refund', reason: 'Verified shade mismatch' })
      .expect(200);
    expect(disputeRes.body.data.status).toBe('resolved_refund');
    expect(disputeRes.body.data.order_status).toBe('REFUNDED');
    expect(disputeRes.body.data.refund_id).toBeTruthy();

    // Product & review moderation (ADM-07)
    const modProd = await request(app)
      .patch(`/api/v1/admin/products/${product.id}/moderate`)
      .set('Authorization', auth)
      .send({ status: 'hidden' })
      .expect(200);
    expect(modProd.body.data.status).toBe('hidden');

    const modRev = await request(app)
      .patch(`/api/v1/admin/reviews/${review.id}/moderate`)
      .set('Authorization', auth)
      .send({ action: 'remove' })
      .expect(200);
    expect(modRev.body.data.removed).toBe(true);

    // Platform's own product (ADM-09)
    const ownProd = await request(app)
      .post('/api/v1/admin/platform-products')
      .set('Authorization', auth)
      .send({
        category_id: category.id,
        title: 'MSC Signature Kurti',
        description: 'Official collection',
        price_paise: 199_900,
        mrp_paise: 249_900,
        sku: 'MSC-SIG-001',
        stock: 25,
      })
      .expect(201);
    expect(ownProd.body.data.product.title).toBe('MSC Signature Kurti');

    const ownList = await request(app)
      .get('/api/v1/admin/platform-products')
      .set('Authorization', auth)
      .expect(200);
    expect(ownList.body.data).toHaveLength(1);

    // Reports & overview (ADM-08)
    const reports = await request(app)
      .get('/api/v1/admin/reports')
      .set('Authorization', auth)
      .expect(200);
    expect(reports.body.data.sales.returned_or_refunded_orders).toBe(1);
    expect(reports.body.data.sales.return_rate_percent).toBe(100);

    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', auth)
      .expect(200);
    expect(overview.body.data.audit_logs.length).toBeGreaterThanOrEqual(8);

    // Audit log filtering (ADM-10)
    const filteredLogs = await request(app)
      .get(`/api/v1/admin/audit-logs?entity=settings&userId=${admin.user.id}&limit=10`)
      .set('Authorization', auth)
      .expect(200);
    expect(filteredLogs.body.data.length).toBeGreaterThanOrEqual(1);

    const actions = (await repositories.audit_logs.findAll()).map((l) => l.action);
    expect(actions).toContain('ADMIN_SET_DEFAULT_COMMISSION');
    expect(actions).toContain('ADMIN_SET_CATEGORY_COMMISSION');
    expect(actions).toContain('ADMIN_SET_SELLER_COMMISSION');
    expect(actions).toContain('ADMIN_RESOLVE_DISPUTE:refund');
    expect(actions).toContain('ADMIN_MODERATE_PRODUCT:hidden');
    expect(actions).toContain('ADMIN_MODERATE_REVIEW:remove');
    expect(actions).toContain('ADMIN_CREATE_PLATFORM_PRODUCT');
  });

  it('UNIT-ADM-01: covers seller/tailor approval helpers, rework/reject disputes, top sellers, and error guards', async () => {
    const {
      repositories,
      adminService,
      admin,
      customer,
      sellerRecord,
      tailorRecord,
      order,
      dispute,
      review,
    } = await setupAdminEnv();

    // Direct approval/reject/suspend methods on AdminService
    await expect(adminService.approveSeller(admin.user.id, 99999)).rejects.toThrow(NotFoundError);
    await expect(adminService.rejectSeller(admin.user.id, 99999)).rejects.toThrow(NotFoundError);
    await expect(adminService.suspendSeller(admin.user.id, 99999)).rejects.toThrow(NotFoundError);
    await expect(adminService.approveTailor(admin.user.id, 99999)).rejects.toThrow(NotFoundError);
    await expect(adminService.rejectTailor(admin.user.id, 99999)).rejects.toThrow(NotFoundError);
    await expect(adminService.suspendTailor(admin.user.id, 99999)).rejects.toThrow(NotFoundError);

    expect((await adminService.approveSeller(admin.user.id, sellerRecord.id)).status).toBe(
      'approved',
    );
    expect(
      (await adminService.rejectSeller(admin.user.id, sellerRecord.id, 'Bad docs')).status,
    ).toBe('rejected');
    expect(
      (await adminService.suspendSeller(admin.user.id, sellerRecord.id, 'Policy')).status,
    ).toBe('suspended');
    expect((await adminService.approveTailor(admin.user.id, tailorRecord.id)).status).toBe(
      'approved',
    );
    expect(
      (await adminService.rejectTailor(admin.user.id, tailorRecord.id, 'Incomplete')).status,
    ).toBe('rejected');
    expect((await adminService.suspendTailor(admin.user.id, tailorRecord.id, 'Late')).status).toBe(
      'suspended',
    );

    // Error guards
    await expect(adminService.setCategoryCommission(admin.user.id, 99999, 10)).rejects.toThrow(
      NotFoundError,
    );
    await expect(adminService.setSellerCommission(admin.user.id, 99999, 10)).rejects.toThrow(
      NotFoundError,
    );
    await expect(adminService.moderateProduct(admin.user.id, 99999, 'hidden')).rejects.toThrow(
      NotFoundError,
    );
    await expect(adminService.moderateReview(admin.user.id, 99999, 'approve')).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      adminService.resolveDispute(admin.user.id, 99999, { decision: 'reject' }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      adminService.createPlatformProduct(admin.user.id, {
        category_id: 99999,
        title: 'Bad Cat',
        description: 'No category',
        price_paise: 1000,
        mrp_paise: 1200,
        gst_percent: 5,
        stitching_available: false,
        status: 'active',
        size: 'M',
        colour: 'Red',
        sku: 'BAD-CAT',
        stock: 1,
      }),
    ).rejects.toThrow(NotFoundError);

    // Approve flagged review (clears abuse_reported)
    const kept = await adminService.moderateReview(admin.user.id, review.id, 'approve');
    expect(kept.removed).toBe(false);
    expect((await repositories.reviews.findById(review.id))?.abuse_reported).toBe(false);

    // Resolve dispute as rework + duplicate throws ConflictError
    const rework = await adminService.resolveDispute(admin.user.id, dispute.id, {
      decision: 'rework',
    });
    expect(rework.status).toBe('resolved_rework');
    expect(rework.order_status).toBe('CONFIRMED');
    await expect(
      adminService.resolveDispute(admin.user.id, dispute.id, { decision: 'reject' }),
    ).rejects.toThrow(ConflictError);

    // Second dispute rejected
    const dispute2 = await repositories.return_requests.create({
      order_id: order.id,
      user_id: customer.user.id,
      reason: 'Minor crease',
      photos: [],
      status: 'open',
      refund_id: null,
    });
    await repositories.orders.update(order.id, { status: 'RETURN_REQUESTED' });
    const rejected = await adminService.resolveDispute(admin.user.id, dispute2.id, {
      decision: 'reject',
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.order_status).toBe('DELIVERED');

    // Reports now include top seller, delivered order, cancelled order, and payouts
    await repositories.orders.create({
      user_id: customer.user.id,
      address_id: (await repositories.addresses.findAll())[0]!.id,
      status: 'CANCELLED',
      subtotal_paise: 100_000,
      discount_paise: 0,
      delivery_paise: 0,
      tax_paise: 5_000,
      total_paise: 105_000,
    });
    await repositories.payments.create({
      order_id: order.id,
      method: 'upi',
      status: 'failed',
      gateway_ref: 'GW-ADM-FAIL',
      amount_paise: 100_000,
    });
    await repositories.payouts.create({
      seller_id: sellerRecord.id,
      gross_paise: 100_000,
      commission_paise: 10_000,
      tax_deducted_paise: 100,
      net_paise: 89_900,
      status: 'pending',
    });
    await repositories.payouts.create({
      seller_id: sellerRecord.id,
      gross_paise: 200_000,
      commission_paise: 20_000,
      tax_deducted_paise: 200,
      net_paise: 179_800,
      status: 'paid',
    });

    const reports = await adminService.getReports();
    expect(reports.sales.delivered_orders).toBe(1);
    expect(reports.sales.cancelled_orders).toBe(1);
    expect(reports.sales.pending_payouts_paise).toBe(89_900);
    expect(reports.sales.paid_payouts_paise).toBe(179_800);
    expect(reports.top_sellers).toHaveLength(1);
    expect(reports.top_sellers[0]!.gross_sales_paise).toBe(300_000);

    const monitor = await adminService.getOperationsMonitor();
    expect(monitor.summary.failed_payments).toBe(1);

    // No-reason reject/suspend & action filter
    await adminService.rejectSeller(admin.user.id, sellerRecord.id);
    await adminService.suspendSeller(admin.user.id, sellerRecord.id);
    await adminService.rejectTailor(admin.user.id, tailorRecord.id);
    await adminService.suspendTailor(admin.user.id, tailorRecord.id);

    const filteredByAction = await adminService.listAuditLogs({ action: 'SUSPEND' });
    expect(filteredByAction.length).toBeGreaterThanOrEqual(2);
    const nonMatching = await adminService.listAuditLogs({ action: 'NO_SUCH_ACTION_XYZ' });
    expect(nonMatching).toHaveLength(0);

    // Invalid ID route guard
    const invalidIdApp = await setupAdminEnv();
    await request(invalidIdApp.app)
      .put('/api/v1/admin/commission/categories/abc')
      .set('Authorization', `Bearer ${invalidIdApp.admin.accessToken}`)
      .send({ commission_percent: 5 })
      .expect((r) => expect([400, 422]).toContain(r.status));
    await request(invalidIdApp.app)
      .get('/api/v1/admin/audit-logs?action=COMMISSION&entity=settings&userId=1&limit=5')
      .set('Authorization', `Bearer ${invalidIdApp.admin.accessToken}`)
      .expect(200);
  });

  it('API-ADM-03: lists customers, updates customer status, and lists all marketplace products', async () => {
    const { app, repositories, admin, customer, product } = await setupAdminEnv();
    const auth = `Bearer ${admin.accessToken}`;

    const customersRes = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', auth)
      .expect(200);
    expect(customersRes.body.data.length).toBeGreaterThanOrEqual(1);
    const listedCustomer = customersRes.body.data.find(
      (c: { id: number }) => c.id === customer.user.id,
    );
    expect(listedCustomer).toBeDefined();
    expect(listedCustomer.orders_count).toBeGreaterThanOrEqual(1);

    const blockedRes = await request(app)
      .patch(`/api/v1/admin/customers/${customer.user.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'blocked' })
      .expect(200);
    expect(blockedRes.body.data.status).toBe('blocked');

    await request(app)
      .patch('/api/v1/admin/customers/999999/status')
      .set('Authorization', auth)
      .send({ status: 'active' })
      .expect(404);

    const productsRes = await request(app)
      .get('/api/v1/admin/products')
      .set('Authorization', auth)
      .expect(200);
    const listedProduct = productsRes.body.data.find((p: { id: number }) => p.id === product.id);
    expect(listedProduct).toBeDefined();
    expect(listedProduct.shop_name).toBeTruthy();
    expect(listedProduct.category_name).toBeTruthy();
    expect(typeof listedProduct.total_stock).toBe('number');
    await expect(repositories.users.findById(customer.user.id)).resolves.toMatchObject({
      status: 'blocked',
    });
  });
});
