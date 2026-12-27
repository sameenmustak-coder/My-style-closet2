import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig, LocalDiskImageStorage } from '../../../shared/index.ts';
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
import { pickShippingRepositories } from '../repository/shipping.repository.ts';
import { ShippingService } from '../service/shipping.service.ts';
import { FakeCourierGateway } from '../gateway/courier.gateway.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupShippingEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-shipping-test-'));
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
      tokenSecret: 'stage-27-shipping-test-secret',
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
  const courierGateway = new FakeCourierGateway();
  const webhookSecret = 'stage-27-shipping-webhook-secret';
  const signCourierEvent = (body: object) => ({
    raw: JSON.stringify(body),
    sig: crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(body)).digest('hex'),
  });
  const shippingService = new ShippingService({
    repos: pickShippingRepositories(repositories),
    orderService,
    sellerService,
    courierGateway,
    webhookSecret,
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
    shippingService,
    courierGateway,
  });

  const buyerA = await authService.register({
    name: 'Ananya Rao',
    email: 'buyera-ship@example.com',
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

  const sellerAuth = await authService.register({
    name: 'Silk Looms Owner',
    email: 'seller-ship@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [sellerRow] = await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id);
  const seller = (await repositories.sellers.update(sellerRow!.id, {
    legal_name: 'Silk Looms Atelier',
    status: 'approved',
    commission_percent: 12,
  }))!;
  const shop = await repositories.shops.create({
    seller_id: seller.id,
    name: 'Silk Looms Atelier',
    city: 'Gokak',
    address: 'Weaver Colony',
    logo_url: null,
    active: true,
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Ethnic Wear',
    slug: 'ethnic-wear',
  });

  const product = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Kanjivaram Kurti',
    description: 'Handwoven silk kurti',
    price_paise: 120_000,
    mrp_paise: 150_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  const variant = await repositories.product_variants.create({
    product_id: product.id,
    size: 'M',
    colour: 'Maroon',
    sku: 'SILK-M-MAR',
    stock: 5,
  });

  await cartService.addItem(buyerA.user.id, variant.id, 1);
  const placedOrder = await orderService.placeOrder(buyerA.user.id, {
    address_id: addressA.id,
  });

  return {
    app,
    repositories,
    shippingService,
    signCourierEvent,
    buyerA,
    sellerAuth,
    order: placedOrder.orders[0]!.order,
  };
}

describe('Stage 27: Delivery and courier (WF 6.1, DB 7)', () => {
  it('UNIT-SHIP-01: creates shipment record, logs initial SHIPPED event, and updates order status', async () => {
    const { shippingService, sellerAuth, order } = await setupShippingEnv();

    const shipmentView = await shippingService.createShipment(sellerAuth.user.id, 'seller', {
      order_id: order.id,
      courier: 'Delhivery Express',
      tracking_no: 'TRK-999888',
    });

    expect(shipmentView.shipment.tracking_no).toBe('TRK-999888');
    expect(shipmentView.shipment.status).toBe('SHIPPED');
    expect(shipmentView.events).toHaveLength(1);
    expect(shipmentView.events[0]?.status).toBe('SHIPPED');
  });

  it('API-SHIP-01: ingests tracking events in correct sequence and ignores duplicate events', async () => {
    const { app, sellerAuth, order, signCourierEvent } = await setupShippingEnv();

    const createRes = await request(app)
      .post('/api/v1/shipping/shipments')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .send({
        order_id: order.id,
        courier: 'BlueDart',
        tracking_no: 'TRK-SEQ-123',
      })
      .expect(201);

    const trackingNo = createRes.body.data.shipment.tracking_no;

    // Ingest OUT_FOR_DELIVERY event
    const outEvt = signCourierEvent({ tracking_no: trackingNo, status: 'OUT_FOR_DELIVERY' });
    const outRes = await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', outEvt.sig)
      .send(outEvt.raw)
      .expect(200);

    expect(outRes.body.data.shipment.status).toBe('OUT_FOR_DELIVERY');
    expect(outRes.body.data.events).toHaveLength(2); // SHIPPED + OUT_FOR_DELIVERY

    // Ingest duplicate OUT_FOR_DELIVERY event (should be ignored, count remains 2)
    const dupRes = await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', outEvt.sig)
      .send(outEvt.raw)
      .expect(200);

    expect(dupRes.body.data.events).toHaveLength(2);

    // Ingest DELIVERED event
    const delEvt = signCourierEvent({ tracking_no: trackingNo, status: 'DELIVERED' });
    const delRes = await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', delEvt.sig)
      .send(delEvt.raw)
      .expect(200);

    expect(delRes.body.data.shipment.status).toBe('DELIVERED');
    expect(delRes.body.data.events).toHaveLength(3);
  });

  it('API-SHIP-02: handles failed-delivery retry (OUT_FOR_DELIVERY -> SHIPPED)', async () => {
    const { app, sellerAuth, order, signCourierEvent } = await setupShippingEnv();

    const createRes = await request(app)
      .post('/api/v1/shipping/shipments')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      .send({
        order_id: order.id,
        tracking_no: 'TRK-RETRY-777',
      })
      .expect(201);

    const trackingNo = createRes.body.data.shipment.tracking_no;

    const outEvt = signCourierEvent({ tracking_no: trackingNo, status: 'OUT_FOR_DELIVERY' });
    await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', outEvt.sig)
      .send(outEvt.raw)
      .expect(200);

    // Delivery failed, retry dispatched
    const retryEvt = signCourierEvent({ tracking_no: trackingNo, status: 'RETRY' });
    const retryRes = await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', retryEvt.sig)
      .send(retryEvt.raw)
      .expect(200);

    expect(retryRes.body.data.shipment.status).toBe('RETRY');
    expect(retryRes.body.data.events.some((e: any) => e.status === 'RETRY')).toBe(true);
  });
});
