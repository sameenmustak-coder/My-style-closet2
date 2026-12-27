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
  NotFoundError,
  ValidationError,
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
import { pickPricingRepositories } from '../../pricing/repository/pricing.repository.ts';
import { PricingService } from '../../pricing/service/pricing.service.ts';
import { pickSellerRepositories } from '../../sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../sellers/service/notification.hook.ts';
import { SellerService } from '../../sellers/service/seller.service.ts';
import { pickStitchingRepositories } from '../../stitching/repository/stitching.repository.ts';
import { StitchingService } from '../../stitching/service/stitching.service.ts';
import { pickTailorRepositories } from '../../tailors/repository/tailor.repository.ts';
import { TailorService } from '../../tailors/service/tailor.service.ts';
import { pickOrderRepositories } from '../../orders/repository/order.repository.ts';
import { OrderService } from '../../orders/service/order.service.ts';
import { ReviewService } from '../service/review.service.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupReviewEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-review-test-'));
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
      tokenSecret: 'stage-29-review-test-secret',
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
  const reviewService = new ReviewService({
    reviews: repositories.reviews,
    orders: repositories.orders,
    order_items: repositories.order_items,
    products: repositories.products,
    product_variants: repositories.product_variants,
    users: repositories.users,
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
    reviewService,
  });

  const buyerA = await authService.register({
    name: 'Ananya Rao',
    email: 'ananya.reviews@mystylecloset.test',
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
    email: 'meera.reviews@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const sellerAuth = await authService.register({
    name: 'Silk Looms Owner',
    email: 'seller.reviews@mystylecloset.test',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [sellerRow] = await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id);
  await repositories.sellers.update(sellerRow!.id, {
    legal_name: 'Silk Looms Atelier',
    status: 'approved',
  });
  const shop = await repositories.shops.create({
    seller_id: sellerRow!.id,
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
    stock: 10,
  });

  return {
    app,
    repositories,
    authService,
    cartService,
    orderService,
    reviewService,
    buyerA,
    buyerB,
    addressA,
    product,
    variant,
  };
}

describe('Stage 29: Reviews and Ratings (CUS-14, DB 6)', () => {
  it('UNIT-REV-01: verified buyers only can review once per product; calculates average rating correctly', async () => {
    const {
      repositories,
      cartService,
      orderService,
      reviewService,
      buyerA,
      buyerB,
      addressA,
      product,
      variant,
    } = await setupReviewEnv();

    // Buyer B has NOT purchased product -> trying to review throws ForbiddenError
    await expect(
      reviewService.createReview(buyerB.user.id, {
        product_id: product.id,
        rating: 5,
        comment: 'Fake review without purchase',
      }),
    ).rejects.toThrow(ForbiddenError);

    // Buyer A purchases product and order is delivered
    await cartService.addItem(buyerA.user.id, variant.id, 1);
    const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
    const orderId = placed.orders[0]!.order.id;

    await orderService
      .updateOrderStatus(buyerA.user.id, 'customer', orderId, { status: 'CANCELLED' })
      .catch(() => {});
    // Force order to delivered state for test
    await repositories.orders.update(orderId, { status: 'DELIVERED' });

    // Buyer A successfully reviews product
    const rev1 = await reviewService.createReview(buyerA.user.id, {
      product_id: product.id,
      rating: 5,
      comment: 'Exquisite craftsmanship and rich fabric!',
    });
    expect(rev1.rating).toBe(5);
    expect(rev1.verified_buyer).toBe(true);
    expect(rev1.reviewer_name).toBe('Ananya Rao');

    // Duplicate review by same buyer on same product throws ConflictError
    await expect(
      reviewService.createReview(buyerA.user.id, {
        product_id: product.id,
        rating: 4,
        comment: 'Second review attempt',
      }),
    ).rejects.toThrow(ConflictError);

    // Verify rating summary average updates correctly
    const summary = await reviewService.getProductReviews(product.id);
    expect(summary.total_reviews).toBe(1);
    expect(summary.average_rating).toBe(5.0);
    expect(summary.rating_distribution[5]).toBe(1);
  });

  it('API-REV-01: tests review API endpoints, verified buyer restriction, and abuse reporting', async () => {
    const { app, cartService, orderService, buyerA, buyerB, addressA, product, variant } =
      await setupReviewEnv();

    // Buyer B attempts POST /api/v1/reviews without purchase -> 403 Forbidden
    await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${buyerB.accessToken}`)
      .send({ product_id: product.id, rating: 5, comment: 'Unverified review' })
      .expect(403);

    // Buyer A purchases and order is delivered
    await cartService.addItem(buyerA.user.id, variant.id, 1);
    const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addressA.id });
    const orderId = placed.orders[0]!.order.id;
    await reviewServiceTestHelperForceDelivered(orderService, orderId);

    // Buyer A successfully posts review via API (201)
    const postRes = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .send({ product_id: product.id, rating: 4, comment: 'Great fit and fast delivery' })
      .expect(201);

    const reviewId = postRes.body.data.id;
    expect(postRes.body.data.rating).toBe(4);

    // Get product reviews summary via GET /api/v1/reviews/products/:productId (200)
    const getRes = await request(app).get(`/api/v1/reviews/products/${product.id}`).expect(200);

    expect(getRes.body.data.total_reviews).toBe(1);
    expect(getRes.body.data.average_rating).toBe(4.0);
    expect(getRes.body.data.reviews[0].comment).toContain('Great fit');

    // Report abuse on review via POST /api/v1/reviews/:id/abuse (200)
    const abuseRes = await request(app)
      .post(`/api/v1/reviews/${reviewId}/abuse`)
      .set('Authorization', `Bearer ${buyerB.accessToken}`)
      .send({ reason: 'Inappropriate language' })
      .expect(200);

    expect(abuseRes.body.data.abuse_reported).toBe(true);
  });
});

async function reviewServiceTestHelperForceDelivered(orderService: OrderService, orderId: number) {
  await orderService['repos'].orders.update(orderId, { status: 'DELIVERED' });
}
