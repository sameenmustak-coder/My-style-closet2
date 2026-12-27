import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
  NotFoundError,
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
import { pickOwnProductsRepositories } from '../repository/ownProducts.repository.ts';
import { OwnProductsService } from '../service/ownProducts.service.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupOwnProductsEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-own-test-'));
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
      tokenSecret: 'stage-33-own-products-secret',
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
  const ownProductsService = new OwnProductsService(pickOwnProductsRepositories(repositories));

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
    ownProductsService,
  });

  const adminReg = await authService.register({
    name: 'Platform Admin',
    email: 'admin.own@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const admin = await authService.loginWithPassword({
    email: 'admin.own@mystylecloset.test',
    password: 'Password123!',
    device: 'web',
  });

  const customer = await authService.register({
    name: 'Meera Joshi',
    email: 'meera.own@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const address = await customerService.addAddress(customer.user.id, {
    label: 'Home',
    line1: '7 College Road',
    city: 'Gokak',
    state: 'Karnataka',
    pincode: '591307',
    is_default: true,
  });

  const sellerAuth = await authService.register({
    name: 'External Boutique',
    email: 'seller.own@mystylecloset.test',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const externalSeller = (
    await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id)
  )[0]!;
  await repositories.sellers.update(externalSeller.id, {
    legal_name: 'External Boutique',
    status: 'approved',
    commission_percent: 10,
  });
  const externalShop = await repositories.shops.create({
    seller_id: externalSeller.id,
    name: 'External Boutique',
    city: 'Gokak',
    address: 'Bazaar Street',
    logo_url: null,
    active: true,
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Kurtis',
    slug: 'kurtis',
  });
  const externalProduct = await repositories.products.create({
    shop_id: externalShop.id,
    category_id: category.id,
    title: 'Seller Cotton Kurti',
    description: 'Third-party seller item',
    price_paise: 100_000,
    mrp_paise: 120_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const externalVariant = await repositories.product_variants.create({
    product_id: externalProduct.id,
    size: 'M',
    colour: 'Sage',
    sku: 'EXT-KUR-01',
    stock: 15,
  });

  return {
    app,
    repositories,
    cartService,
    orderService,
    ownProductsService,
    admin,
    customer,
    sellerAuth,
    address,
    category,
    externalShop,
    externalProduct,
    externalVariant,
  };
}

describe('Stage 33: Own-products module (ADM-09; PRD 1.7)', () => {
  it('E2E-OWN-01: charges zero commission on platform own products while charging normal commission on third-party sellers in the same checkout', async () => {
    const {
      repositories,
      cartService,
      orderService,
      ownProductsService,
      admin,
      customer,
      address,
      category,
      externalShop,
      externalVariant,
    } = await setupOwnProductsEnv();

    // Ensure global default commission is non-zero (12%) to prove own products NEVER fall back to it
    await repositories.settings.create({ key: 'default_commission_percent', value: '12' });

    const created = await ownProductsService.createOwnProduct(admin.user.id, {
      category_id: category.id,
      title: 'MSC Signature Silk Kurti',
      description: 'Platform-owned curated silk kurti',
      price_paise: 200_000, // ₹2,000
      mrp_paise: 250_000,
      cost_paise: 120_000, // ₹1,200 -> ₹800 unit margin (40%)
      sku: 'MSC-OWN-SILK-01',
      stock: 20,
    });
    expect(created.shop.is_platform_owned).toBe(true);
    expect(created.product.unit_margin_paise).toBe(80_000);
    expect(created.product.margin_percent).toBe(40);
    expect(created.product.commission_percent).toBe(0);

    // Mixed cart: qty 2 own-product (₹4,000 revenue, ₹2,400 cost -> ₹1,600 margin, ₹0 commission)
    //           + qty 1 external seller item (₹1,000 revenue -> ₹100 commission at 10%)
    await cartService.addItem(customer.user.id, created.variant.id, 2);
    await cartService.addItem(customer.user.id, externalVariant.id, 1);

    const placed = await orderService.placeOrder(customer.user.id, { address_id: address.id });
    expect(placed.orders).toHaveLength(2);

    const ownOrder = placed.orders.find((o) => o.shop_id === created.shop.id)!;
    const extOrder = placed.orders.find((o) => o.shop_id === externalShop.id)!;

    // Own product order has ZERO commission
    expect(ownOrder.order.subtotal_paise).toBe(400_000);
    expect(ownOrder.items[0]!.commission_paise).toBe(0);

    // External seller order STILL gets 10% commission
    expect(extOrder.order.subtotal_paise).toBe(100_000);
    expect(extOrder.items[0]!.commission_paise).toBe(10_000);

    // Cancelled own-product order must be excluded from eligible margin totals
    await cartService.addItem(customer.user.id, created.variant.id, 1);
    const cancelledPlaced = await orderService.placeOrder(customer.user.id, {
      address_id: address.id,
    });
    await repositories.orders.update(cancelledPlaced.orders[0]!.order.id, { status: 'CANCELLED' });

    const report = await ownProductsService.getMarginReport();
    expect(report.summary.total_orders).toBe(2);
    expect(report.summary.eligible_orders).toBe(1);
    expect(report.summary.units_sold).toBe(2);
    expect(report.summary.revenue_paise).toBe(400_000);
    expect(report.summary.cost_of_goods_paise).toBe(240_000);
    expect(report.summary.margin_paise).toBe(160_000);
    expect(report.summary.margin_percent).toBe(40);
    expect(report.summary.total_commission_paise).toBe(0);
  });

  it('API-OWN-01 & UNIT-OWN-01: enforces admin-only access, updates cost, audits actions, and handles empty/error states', async () => {
    const {
      app,
      repositories,
      ownProductsService,
      admin,
      customer,
      sellerAuth,
      category,
      externalProduct,
    } = await setupOwnProductsEnv();

    // Empty state before own shop is created
    expect(await ownProductsService.listOwnProducts()).toHaveLength(0);
    const emptyReport = await ownProductsService.getMarginReport();
    expect(emptyReport.shop_id).toBeNull();
    expect(emptyReport.summary.total_commission_paise).toBe(0);

    // Auth guards (401 unauthenticated, 403 non-admin)
    await request(app).get('/api/v1/admin/own-products').expect(401);
    await request(app)
      .get('/api/v1/admin/own-products')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/admin/own-products/margins')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .expect(403);

    const auth = `Bearer ${admin.accessToken}`;
    const createRes = await request(app)
      .post('/api/v1/admin/own-products')
      .set('Authorization', auth)
      .send({
        category_id: category.id,
        title: 'MSC Linen Dress',
        description: 'Breathable summer weave',
        price_paise: 150_000,
        mrp_paise: 180_000,
        cost_paise: 90_000,
        sku: 'MSC-OWN-LIN-01',
      })
      .expect(201);
    const productId = createRes.body.data.product.product_id;
    expect(createRes.body.data.product.unit_margin_paise).toBe(60_000);
    expect(createRes.body.data.product.commission_percent).toBe(0);

    // Invalid id guard
    await request(app)
      .patch('/api/v1/admin/own-products/notanid/cost')
      .set('Authorization', auth)
      .send({ cost_paise: 100_000 })
      .expect((r) => expect([400, 422]).toContain(r.status));

    // Update cost -> margin recalculates
    const patchRes = await request(app)
      .patch(`/api/v1/admin/own-products/${productId}/cost`)
      .set('Authorization', auth)
      .send({ cost_paise: 100_000 })
      .expect(200);
    expect(patchRes.body.data.unit_margin_paise).toBe(50_000);

    // Cannot update cost of an external seller product via own-products service
    await expect(
      ownProductsService.updateOwnProductCost(admin.user.id, externalProduct.id, 50_000),
    ).rejects.toThrow(NotFoundError);
    await expect(
      ownProductsService.createOwnProduct(admin.user.id, {
        category_id: 99999,
        title: 'Missing Cat',
        description: 'Invalid',
        price_paise: 1000,
        mrp_paise: 1200,
        cost_paise: 500,
        sku: 'BAD-OWN',
      }),
    ).rejects.toThrow(NotFoundError);

    const listRes = await request(app)
      .get('/api/v1/admin/own-products')
      .set('Authorization', auth)
      .expect(200);
    expect(listRes.body.data).toHaveLength(1);

    const marginRes = await request(app)
      .get('/api/v1/admin/own-products/margins')
      .set('Authorization', auth)
      .expect(200);
    expect(marginRes.body.data.summary.total_commission_paise).toBe(0);

    // Audit logs recorded
    const actions = (await repositories.audit_logs.findAll()).map((l) => l.action);
    expect(actions).toContain('OWN_PRODUCT_CREATED');
    expect(actions).toContain('OWN_PRODUCT_COST_UPDATED');
  });
});
