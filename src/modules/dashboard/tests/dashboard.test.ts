import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  ConflictError,
  createRepositories,
  ForbiddenError,
  loadConfig,
  LocalDiskImageStorage,
} from '../../../shared/index.ts';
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
import { pickDashboardRepositories } from '../repository/dashboard.repository.ts';
import { calculateTdsPaise, DashboardService } from '../service/dashboard.service.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupDashboardEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-dashboard-test-'));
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
      tokenSecret: 'stage-31-dashboard-test-secret',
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
  const dashboardService = new DashboardService(pickDashboardRepositories(repositories));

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
    dashboardService,
  });

  const adminReg = await authService.register({
    name: 'Platform Admin',
    email: 'admin-dash@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const admin = await authService.loginWithPassword({
    email: 'admin-dash@example.com',
    password: 'Password123!',
    device: 'web',
  });
  const customer = await authService.register({
    name: 'Ananya Rao',
    email: 'ananya-dash@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const address = await customerService.addAddress(customer.user.id, {
    label: 'Home',
    line1: '14 MG Road',
    city: 'Gokak',
    state: 'Karnataka',
    pincode: '591307',
    is_default: true,
  });

  const sellerAuth = await authService.register({
    name: 'Silk Looms Owner',
    email: 'seller-dash@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const existingSellers = await repositories.sellers.findWhere(
    (s) => s.user_id === sellerAuth.user.id,
  );
  const sellerRecord = (await repositories.sellers.update(existingSellers[0]!.id, {
    legal_name: 'Silk Looms Atelier',
    gstin: '29ABCDE1234F1Z5',
    pan: 'ABCDE1234F',
    status: 'approved',
    commission_percent: 10,
  }))!;
  await repositories.bank_accounts.create({
    seller_id: sellerRecord.id,
    account_ref: '123456789012',
    upi_id: 'silklooms@upi',
  });
  const shop = await repositories.shops.create({
    seller_id: sellerRecord.id,
    name: 'Silk Looms Atelier',
    city: 'Gokak',
    address: 'Weaver Colony',
    logo_url: null,
    active: true,
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Kurtis',
    slug: 'kurtis',
  });
  const product = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Kanjivaram Kurti',
    description: 'Handwoven silk kurti',
    price_paise: 200_000,
    mrp_paise: 250_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variantLow = await repositories.product_variants.create({
    product_id: product.id,
    size: 'M',
    colour: 'Maroon',
    sku: 'SILK-M-MAR',
    stock: 4,
  });
  const variantZero = await repositories.product_variants.create({
    product_id: product.id,
    size: 'S',
    colour: 'Ivory',
    sku: 'SILK-S-IVR',
    stock: 0,
  });
  const variantHealthy = await repositories.product_variants.create({
    product_id: product.id,
    size: 'L',
    colour: 'Teal',
    sku: 'SILK-L-TEL',
    stock: 20,
  });

  // Tailor setup
  const tailorAuth = await authService.register({
    name: 'Master Ravi',
    email: 'tailor-dash@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const existingTailors = await repositories.tailors.findWhere(
    (t) => t.user_id === tailorAuth.user.id,
  );
  const tailorRecord = (await repositories.tailors.update(existingTailors[0]!.id, {
    status: 'approved',
    turnaround_days: 5,
    service_area: 'Gokak',
    rating_avg: 4.9,
  }))!;
  await repositories.tailor_services.create({
    tailor_id: tailorRecord.id,
    garment_type: 'Blouse',
    base_price_paise: 80_000,
  });

  return {
    app,
    repositories,
    cartService,
    orderService,
    offerService,
    dashboardService,
    admin,
    customer,
    address,
    sellerAuth,
    sellerRecord,
    shop,
    product,
    variantLow,
    variantZero,
    variantHealthy,
    tailorAuth,
    tailorRecord,
  };
}

describe('Stage 31: Seller and Tailor Dashboard (SEL-04–06; PRD 6.1; DB 5)', () => {
  it('UNIT-DASH-01: computes exact dashboard totals, 0.1% TDS under 194-O, stock alerts, and payouts matching underlying orders', async () => {
    const {
      repositories,
      cartService,
      orderService,
      dashboardService,
      admin,
      customer,
      address,
      sellerAuth,
      sellerRecord,
      shop,
      variantLow,
      variantHealthy,
    } = await setupDashboardEnv();

    // Verify 0.1% TDS formula (PRD §6.1 Section 194-O)
    expect(calculateTdsPaise(100_000)).toBe(100); // ₹1,000 -> ₹1.00 TDS
    expect(calculateTdsPaise(400_000)).toBe(400); // ₹4,000 -> ₹4.00 TDS
    expect(calculateTdsPaise(0)).toBe(0);

    // Order 1: qty 2 of ₹2,000 = ₹4,000 (400,000 paise), delivered
    await cartService.addItem(customer.user.id, variantHealthy.id, 2);
    const placed1 = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    const order1Id = placed1.orders[0]!.order.id;
    const order1Items = await repositories.order_items.findByOrderId(order1Id);
    const order1Gross = order1Items.reduce((sum, i) => sum + i.quantity * i.unit_price_paise, 0);
    const order1Commission = order1Items.reduce((sum, i) => sum + i.commission_paise, 0);
    await repositories.orders.update(order1Id, { status: 'DELIVERED' });

    // Order 2: qty 1 of ₹2,000 = ₹2,000, cancelled (must be EXCLUDED from earnings & payouts)
    await cartService.addItem(customer.user.id, variantLow.id, 1);
    const placed2 = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    const order2Id = placed2.orders[0]!.order.id;
    await repositories.orders.update(order2Id, { status: 'CANCELLED' });

    // Create a shop-level offer (SEL-06)
    await repositories.coupons.create({
      code: 'SILK10',
      type: 'percent',
      value: 10,
      max_discount_paise: 50_000,
      min_order_paise: 100_000,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 50,
      per_customer_limit: 1,
      funded_by: 'seller',
      shop_id: shop.id,
      active: true,
    });

    const dash = await dashboardService.getSellerDashboard(sellerAuth.user.id);

    // Totals match underlying order data exactly
    expect(dash.earnings.total_orders).toBe(2);
    expect(dash.earnings.eligible_orders_count).toBe(1);
    expect(dash.earnings.delivered_orders_count).toBe(1);
    expect(dash.earnings.cancelled_orders_count).toBe(1);
    expect(dash.earnings.gross_sales_paise).toBe(order1Gross);
    expect(dash.earnings.gross_sales_paise).toBe(400_000);
    expect(dash.earnings.commission_paise).toBe(order1Commission);
    expect(dash.earnings.tds_rate_percent).toBe(0.1);
    expect(dash.earnings.tds_section).toBe('194-O');
    expect(dash.earnings.tds_deducted_paise).toBe(400);
    expect(dash.earnings.net_earnings_paise).toBe(
      order1Gross - order1Commission - dash.earnings.tds_deducted_paise,
    );

    // Stock alerts catch stock=0 (out_of_stock) and stock=3 (after order 2, low_stock)
    expect(dash.stock_alerts.some((a) => a.severity === 'out_of_stock' && a.stock === 0)).toBe(
      true,
    );
    expect(dash.stock_alerts.some((a) => a.severity === 'low_stock' && a.stock <= 5)).toBe(true);

    // Shop offers included
    expect(dash.shop_offers).toHaveLength(1);
    expect(dash.shop_offers[0]!.code).toBe('SILK10');

    // Bank account masked
    expect(dash.bank_account_masked?.account_ref_masked).toBe('****9012');

    // Generate payout statement and assert exact payout equation:
    // net_paise = gross_paise - commission_paise - tax_deducted_paise
    const payout = await dashboardService.generateSellerPayout(sellerRecord.id, admin.user.id);
    expect(payout.gross_paise).toBe(order1Gross);
    expect(payout.commission_paise).toBe(order1Commission);
    expect(payout.tax_deducted_paise).toBe(400); // 0.1% TDS
    expect(payout.net_paise).toBe(
      payout.gross_paise - payout.commission_paise - payout.tax_deducted_paise,
    );
    expect(payout.status).toBe('pending');

    // Admin marks payout paid; duplicate mark-paid throws ConflictError
    const paid = await dashboardService.markPayoutPaid(payout.id, admin.user.id);
    expect(paid.status).toBe('paid');
    await expect(dashboardService.markPayoutPaid(payout.id, admin.user.id)).rejects.toThrow(
      ConflictError,
    );
  });

  it('UNIT-DASH-02: deducts seller-funded coupon discounts while preserving platform-funded payouts', async () => {
    const {
      repositories,
      cartService,
      orderService,
      dashboardService,
      customer,
      address,
      sellerAuth,
      sellerRecord,
      variantHealthy,
    } = await setupDashboardEnv();

    // Place order worth ₹2,000 (200,000 paise) with seller-funded ₹200 discount (20,000 paise)
    await cartService.addItem(customer.user.id, variantHealthy.id, 1);
    const placed = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    const orderId = placed.orders[0]!.order.id;
    await repositories.orders.update(orderId, {
      status: 'DELIVERED',
      discount_paise: 20_000,
      funded_by: 'seller',
    });

    const dash = await dashboardService.getSellerDashboard(sellerAuth.user.id);
    expect(dash.earnings.gross_sales_paise).toBe(200_000);
    expect(dash.earnings.seller_discount_paise).toBe(20_000);
    expect(dash.earnings.tds_deducted_paise).toBe(200); // 0.1% of 200,000
    expect(dash.earnings.net_earnings_paise).toBe(
      200_000 - dash.earnings.commission_paise - 20_000 - 200,
    );

    const payout = await dashboardService.generateSellerPayout(sellerRecord.id, sellerAuth.user.id);
    expect(payout.tax_deducted_paise).toBe(20_200); // TDS (200) + seller-funded discount (20,000)
    expect(payout.net_paise).toBe(
      payout.gross_paise - payout.commission_paise - payout.tax_deducted_paise,
    );
  });

  it('UNIT-DASH-03: computes tailor dashboard requests and earnings from accepted quotations', async () => {
    const { repositories, dashboardService, customer, tailorAuth, tailorRecord } =
      await setupDashboardEnv();

    const measurement = await repositories.measurement_profiles.create({
      user_id: customer.user.id,
      label: 'Standard Fit',
      measurements: { chest: 36, waist: 30 },
      unit: 'inch',
    });
    const sr = await repositories.stitch_requests.create({
      user_id: customer.user.id,
      tailor_id: tailorRecord.id,
      measurement_id: measurement.id,
      fabric_source: 'customer',
      status: 'STITCHING',
    });
    await repositories.quotations.create({
      stitch_request_id: sr.id,
      price_paise: 150_000,
      promised_date: '2026-12-30',
      expires_at: '2026-12-28T23:59:59.000Z',
      status: 'accepted',
    });

    const tailorDash = await dashboardService.getTailorDashboard(tailorAuth.user.id);
    expect(tailorDash.earnings.total_requests).toBe(1);
    expect(tailorDash.earnings.active_jobs_count).toBe(1);
    expect(tailorDash.earnings.gross_earnings_paise).toBe(150_000);
    expect(tailorDash.earnings.commission_paise).toBe(15_000); // 10%
    expect(tailorDash.earnings.tds_deducted_paise).toBe(150); // 0.1% of 150,000
    expect(tailorDash.earnings.net_earnings_paise).toBe(150_000 - 15_000 - 150);
    expect(tailorDash.services).toHaveLength(1);
  });

  it('API-DASH-01: enforces role guards, serves seller packing slip, payout generation, and tailor dashboard', async () => {
    const {
      app,
      repositories,
      cartService,
      orderService,
      dashboardService,
      admin,
      customer,
      address,
      sellerAuth,
      tailorAuth,
      variantHealthy,
    } = await setupDashboardEnv();

    await cartService.addItem(customer.user.id, variantHealthy.id, 1);
    const placed = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    const orderId = placed.orders[0]!.order.id;
    await repositories.orders.update(orderId, { status: 'DELIVERED' });

    // Customer cannot access seller or tailor dashboard
    await request(app)
      .get('/api/v1/dashboard/seller')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/dashboard/tailor')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);

    // Seller fetches dashboard
    const sellerRes = await request(app)
      .get('/api/v1/dashboard/seller')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .expect(200);
    expect(sellerRes.body.data.earnings.gross_sales_paise).toBe(200_000);
    expect(sellerRes.body.data.earnings.tds_deducted_paise).toBe(200);

    // Seller fetches packing slip (SEL-04)
    const slipRes = await request(app)
      .get(`/api/v1/dashboard/seller/orders/${orderId}/packing-slip`)
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .expect(200);
    expect(slipRes.body.data.order_id).toBe(orderId);
    expect(slipRes.body.data.total_items_qty).toBe(1);
    expect(slipRes.body.data.shop_name).toBe('Silk Looms Atelier');

    // Other seller cannot read packing slip
    const otherSeller = await authServiceHelper(app, '9876581099', 'seller');
    await expect(dashboardService.getSellerPackingSlip(otherSeller.id, orderId)).rejects.toThrow(
      ForbiddenError,
    );

    // Seller generates payout statement via API
    const payoutRes = await request(app)
      .post('/api/v1/dashboard/seller/payouts/generate')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .send({})
      .expect(201);
    const payoutId = payoutRes.body.data.id;
    expect(payoutRes.body.data.status).toBe('pending');

    // Non-admin cannot mark payout paid
    await request(app)
      .post(`/api/v1/dashboard/payouts/${payoutId}/mark-paid`)
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .expect(403);

    // Admin marks payout paid
    const paidRes = await request(app)
      .post(`/api/v1/dashboard/payouts/${payoutId}/mark-paid`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(paidRes.body.data.status).toBe('paid');

    // Tailor dashboard API
    const tailorRes = await request(app)
      .get('/api/v1/dashboard/tailor')
      .set('Authorization', `Bearer ${tailorAuth.accessToken}`)
      .expect(200);
    expect(tailorRes.body.data.tailor.service_area).toBe('Gokak');
  });

  it('UNIT-DASH-04: handles returned/refunded exclusion, empty payouts, not-found errors, and all tailor states', async () => {
    const {
      repositories,
      cartService,
      orderService,
      dashboardService,
      admin,
      customer,
      address,
      sellerAuth,
      sellerRecord,
      tailorAuth,
      tailorRecord,
      variantHealthy,
    } = await setupDashboardEnv();

    // Missing seller/tailor/payout guards
    await expect(dashboardService.getSellerDashboard(99999)).rejects.toThrow(/Seller profile/);
    await expect(dashboardService.getSellerDashboardBySellerId(99999)).rejects.toThrow(
      /Seller not found/,
    );
    await expect(dashboardService.getTailorDashboard(99999)).rejects.toThrow(/Tailor profile/);
    await expect(dashboardService.markPayoutPaid(99999, admin.user.id)).rejects.toThrow(
      /Payout statement not found/,
    );
    await expect(dashboardService.getSellerPackingSlip(sellerAuth.user.id, 99999)).rejects.toThrow(
      /Order not found/,
    );
    await expect(
      dashboardService.generateSellerPayout(sellerRecord.id, admin.user.id),
    ).rejects.toThrow(ConflictError);

    // Placed order (eligible when includeAllEligibleStatuses=true) + RETURNED order (excluded)
    await cartService.addItem(customer.user.id, variantHealthy.id, 1);
    const placedA = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    const orderAId = placedA.orders[0]!.order.id;

    await cartService.addItem(customer.user.id, variantHealthy.id, 1);
    const placedB = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    await repositories.orders.update(placedB.orders[0]!.order.id, { status: 'RETURNED' });

    const byIdDash = await dashboardService.getSellerDashboardBySellerId(sellerRecord.id, {
      lowStockThreshold: 2,
    });
    expect(byIdDash.earnings.returned_or_refunded_orders_count).toBe(1);
    expect(byIdDash.low_stock_threshold).toBe(2);

    const payout = await dashboardService.generateSellerPayout(sellerRecord.id, admin.user.id, {
      includeAllEligibleStatuses: true,
    });
    expect(payout.gross_paise).toBeGreaterThan(0);
    expect(orderAId).toBeGreaterThan(0);

    // Tailor QUOTE_REQUESTED & READY states
    const measurement = await repositories.measurement_profiles.create({
      user_id: customer.user.id,
      label: 'Party Fit',
      measurements: { chest: 34 },
      unit: 'inch',
    });
    await repositories.stitch_requests.create({
      user_id: customer.user.id,
      tailor_id: tailorRecord.id,
      measurement_id: measurement.id,
      fabric_source: 'customer',
      status: 'QUOTE_REQUESTED',
    });
    await repositories.stitch_requests.create({
      user_id: customer.user.id,
      tailor_id: tailorRecord.id,
      measurement_id: measurement.id,
      fabric_source: 'seller',
      status: 'READY',
    });

    const tailorDash = await dashboardService.getTailorDashboard(tailorAuth.user.id);
    expect(tailorDash.earnings.pending_quotes_count).toBe(1);
    expect(tailorDash.earnings.completed_jobs_count).toBe(1);
  });
});

async function authServiceHelper(app: ReturnType<typeof createApp>, identifier: string, role: string) {
  const email = identifier.includes('@') ? identifier : `${identifier}@example.com`;
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      name: 'Other Seller',
      email,
      password: 'Password123!',
      role,
      device: 'web',
    })
    .expect(201);
  return res.body.data.user as { id: number };
}
