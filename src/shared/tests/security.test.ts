import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import {
  clearSession,
  loadSession,
  saveSession,
} from '../../modules/account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../modules/auth/repository/auth.repository.ts';
import { AuthService } from '../../modules/auth/service/auth.service.ts';
import { issueSignedToken, verifySignedToken } from '../../modules/auth/service/crypto.ts';
import { FakeOtpProvider } from '../../modules/auth/service/otp.provider.ts';
import { pickCartRepositories } from '../../modules/cart/repository/cart.repository.ts';
import { CartService } from '../../modules/cart/service/cart.service.ts';
import { pickCatalogueRepositories } from '../../modules/catalogue/repository/catalogue.repository.ts';
import { ProductService } from '../../modules/catalogue/service/product.service.ts';
import { pickCustomerRepositories } from '../../modules/customer/repository/customer.repository.ts';
import { CustomerService } from '../../modules/customer/service/customer.service.ts';
import { pickMeasurementRepositories } from '../../modules/measurements/repository/measurement.repository.ts';
import { MeasurementService } from '../../modules/measurements/service/measurement.service.ts';
import { pickOfferRepositories } from '../../modules/offers/repository/offer.repository.ts';
import { OfferService } from '../../modules/offers/service/offer.service.ts';
import { pickOrderRepositories } from '../../modules/orders/repository/order.repository.ts';
import { OrderService } from '../../modules/orders/service/order.service.ts';
import { pickPricingRepositories } from '../../modules/pricing/repository/pricing.repository.ts';
import { PricingService } from '../../modules/pricing/service/pricing.service.ts';
import { pickSellerRepositories } from '../../modules/sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../modules/sellers/service/notification.hook.ts';
import { SellerService } from '../../modules/sellers/service/seller.service.ts';
import { FakeCourierGateway } from '../../modules/shipping/gateway/courier.gateway.ts';
import { pickShippingRepositories } from '../../modules/shipping/repository/shipping.repository.ts';
import { loadShippingConfig } from '../../modules/shipping/schema/shipping.schema.ts';
import { ShippingService } from '../../modules/shipping/service/shipping.service.ts';
import { pickStitchingRepositories } from '../../modules/stitching/repository/stitching.repository.ts';
import { StitchingService } from '../../modules/stitching/service/stitching.service.ts';
import { pickTailorRepositories } from '../../modules/tailors/repository/tailor.repository.ts';
import { TailorService } from '../../modules/tailors/service/tailor.service.ts';
import {
  createRateLimiter,
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
  redactMeta,
  validateObject,
  ValidationError,
} from '../index.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  clearSession();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupSecurityApp(options?: { authRateLimitMax?: number; webhookSecret?: string }) {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-sec-test-'));
  tempDirs.push(storageDir);
  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const tokenSecret = 'stage-35-security-token-secret';
  const webhookSecret = options?.webhookSecret ?? 'stage-35-courier-webhook-secret';
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret,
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
  const shippingService = new ShippingService({
    repos: pickShippingRepositories(repositories),
    orderService,
    sellerService,
    courierGateway: new FakeCourierGateway(),
    webhookSecret,
  });
  const authRateLimiter = options?.authRateLimitMax
    ? createRateLimiter({ windowMs: 60_000, max: options.authRateLimitMax })
    : undefined;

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
    authRateLimiter,
  });

  return {
    app,
    repositories,
    authService,
    customerService,
    cartService,
    orderService,
    shippingService,
    tokenSecret,
    webhookSecret,
  };
}

describe('Stage 35: Security hardening (OWASP ASVS Level 2; TECH 3)', () => {
  it('SEC-WH-01: rejects unsigned or tampered courier webhook events and accepts valid HMAC-SHA256 signatures', async () => {
    const { app, webhookSecret } = await setupSecurityApp();
    const payload = JSON.stringify({ tracking_no: 'TRK-DOES-NOT-EXIST', status: 'DELIVERED' });

    // Missing signature -> 401
    await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(401);

    // Invalid signature -> 401
    await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', '0'.repeat(64))
      .send(payload)
      .expect(401);

    // Valid signature passes auth guard and reaches business lookup (404)
    const validSig = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
    await request(app)
      .post('/api/v1/shipping/events')
      .set('Content-Type', 'application/json')
      .set('x-courier-signature', validSig)
      .send(payload)
      .expect(404);
  });

  it('SEC-IDOR-01: prevents cross-user and cross-seller shipment reads on GET /api/v1/shipping/orders/:orderId', async () => {
    const { app, repositories, authService, customerService, cartService, orderService } =
      await setupSecurityApp();

    const buyerA = await authService.register({
      name: 'Buyer One',
      email: 'buyer1.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'customer',
      device: 'web',
    });
    const buyerB = await authService.register({
      name: 'Buyer Two',
      email: 'buyer2.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'customer',
      device: 'web',
    });
    const sellerA = await authService.register({
      name: 'Seller One',
      email: 'seller1.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'seller',
      device: 'web',
    });
    const sellerB = await authService.register({
      name: 'Seller Two',
      email: 'seller2.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'seller',
      device: 'web',
    });
    const adminBase = await authService.register({
      name: 'Platform Admin',
      email: 'admin.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'customer',
      device: 'web',
    });
    await repositories.users.update(adminBase.user.id, { role: 'admin' });
    const adminAuth = await authService.loginWithPassword({
      email: 'admin.sec@mystylecloset.test',
      password: 'Password123!',
      device: 'web',
    });

    const [sellerRec] = await repositories.sellers.findWhere((s) => s.user_id === sellerA.user.id);
    await repositories.sellers.update(sellerRec!.id, {
      legal_name: 'Shop A',
      status: 'approved',
      commission_percent: 10,
    });
    const shop = await repositories.shops.create({
      seller_id: sellerRec!.id,
      name: 'Shop A',
      city: 'Gokak',
      address: 'Market Rd',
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
      title: 'Cotton Kurti',
      description: 'Soft cotton weave',
      price_paise: 100_000,
      mrp_paise: 120_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });
    const variant = await repositories.product_variants.create({
      product_id: product.id,
      size: 'M',
      colour: 'Blue',
      sku: 'SEC-KUR-1',
      stock: 5,
    });
    const addr = await customerService.addAddress(buyerA.user.id, {
      label: 'Home',
      line1: '10 Main Rd',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
      is_default: true,
    });
    await cartService.addItem(buyerA.user.id, variant.id, 1);
    const placed = await orderService.placeOrder(buyerA.user.id, { address_id: addr.id });
    const orderId = placed.orders[0]!.order.id;

    await request(app)
      .post('/api/v1/shipping/shipments')
      .set('Authorization', `Bearer ${sellerA.accessToken}`)
      .send({ order_id: orderId, tracking_no: 'TRK-IDOR-1' })
      .expect(201);

    // Owner customer, owning seller, and admin succeed
    await request(app)
      .get(`/api/v1/shipping/orders/${orderId}`)
      .set('Authorization', `Bearer ${buyerA.accessToken}`)
      .expect(200);
    await request(app)
      .get(`/api/v1/shipping/orders/${orderId}`)
      .set('Authorization', `Bearer ${sellerA.accessToken}`)
      .expect(200);
    await request(app)
      .get(`/api/v1/shipping/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .expect(200);

    // Other customer and other seller are forbidden
    await request(app)
      .get(`/api/v1/shipping/orders/${orderId}`)
      .set('Authorization', `Bearer ${buyerB.accessToken}`)
      .expect(403);
    await request(app)
      .get(`/api/v1/shipping/orders/${orderId}`)
      .set('Authorization', `Bearer ${sellerB.accessToken}`)
      .expect(403);

    // Unauthenticated caller gets 401
    await request(app).get(`/api/v1/shipping/orders/${orderId}`).expect(401);

    // Non-existent order returns 404 (not 400) for admin
    await request(app)
      .get('/api/v1/shipping/orders/99999')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .expect(404);
  });

  it('SEC-INJ-01: blocks prototype pollution keys and inherited property names in validateObject', () => {
    const schema = { name: { type: 'string' as const, required: true } };

    // Inherited Object.prototype key "toString" must be rejected as unknown
    expect(() => validateObject({ name: 'ok', toString: 'bad' }, schema)).toThrow(ValidationError);
    expect(() => validateObject({ name: 'ok', constructor: 'bad' }, schema)).toThrow(
      ValidationError,
    );

    const protoPayload = JSON.parse('{"name":"ok","__proto__":{"isAdmin":true}}');
    expect(() => validateObject(protoPayload, schema)).toThrow(ValidationError);
  });

  it('SEC-LOG-01: redacts PII, credentials, financial keys, and nested arrays in logs', () => {
    const redacted = redactMeta({
      user: {
        phone: '9876543210',
        email: 'user@example.com',
        gstin: '29ABCDE1234F1Z5',
        ifsc: 'HDFC0000123',
        account_number: '123456789012',
        address: '12 MG Road',
      },
      items: [{ orderId: 42, signature: 'abcdef', refreshToken: 'secret-rt' }],
      safeField: 'visible',
    });

    const user = redacted.user as Record<string, unknown>;
    expect(user.phone).toBe('[REDACTED]');
    expect(user.email).toBe('[REDACTED]');
    expect(user.gstin).toBe('[REDACTED]');
    expect(user.ifsc).toBe('[REDACTED]');
    expect(user.account_number).toBe('[REDACTED]');
    expect(user.address).toBe('[REDACTED]');

    const items = redacted.items as Array<Record<string, unknown>>;
    expect(items[0]?.orderId).toBe(42);
    expect(items[0]?.signature).toBe('[REDACTED]');
    expect(items[0]?.refreshToken).toBe('[REDACTED]');
    expect(redacted.safeField).toBe('visible');
  });

  it('SEC-JWT-01: rejects tokens with altered JWT header even if validly HMAC-signed', () => {
    const secret = 'stage-35-jwt-pin-secret';
    const nowMs = Date.now();
    const valid = issueSignedToken(
      { sub: 1, role: 'customer', sid: 1, typ: 'access' },
      900,
      secret,
      nowMs,
    );
    expect(verifySignedToken(valid, secret, 'access', nowMs)).not.toBeNull();

    const [, payload] = valid.split('.');
    const spoofedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    const spoofedSig = crypto
      .createHmac('sha256', secret)
      .update(`${spoofedHeader}.${payload}`)
      .digest('base64url');
    expect(
      verifySignedToken(`${spoofedHeader}.${payload}.${spoofedSig}`, secret, 'access', nowMs),
    ).toBeNull();
  });

  it('SEC-RL-01: enforces dedicated brute-force rate limit on auth endpoints', async () => {
    const { app } = await setupSecurityApp({ authRateLimitMax: 2 });
    const body = { email: 'missing.sec@mystylecloset.test', password: 'WrongPassword1!' };

    await request(app).post('/api/v1/auth/login').send(body).expect(401);
    await request(app).post('/api/v1/auth/login').send(body).expect(401);
    const limited = await request(app).post('/api/v1/auth/login').send(body).expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('SEC-SES-01: keeps session tokens in memory only and falls back to ephemeral secrets when env vars are unset', () => {
    const cfg = loadShippingConfig({});
    expect(cfg.webhookSecret.length).toBeGreaterThanOrEqual(32);

    saveSession({
      accessToken: 'in-mem-access',
      refreshToken: 'in-mem-refresh',
      expiresAtMs: Date.now() + 60_000,
      user: {
        id: 1,
        role: 'customer',
        name: 'Kavya',
        phone: null,
        email: 'kavya.sec@mystylecloset.test',
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });
    expect(loadSession()?.accessToken).toBe('in-mem-access');
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('SEC-UPL-01: rejects path traversal on media serving and rejects non-admin access on admin routes', async () => {
    const { app, authService } = await setupSecurityApp();
    const customer = await authService.register({
      name: 'Regular Customer',
      email: 'customer.sec@mystylecloset.test',
      password: 'Password123!',
      role: 'customer',
      device: 'web',
    });

    // Traversal attempts blocked
    await request(app).get('/api/v1/media/..%2Fpackage.json').expect(404);
    await request(app).get('/api/v1/media/not-a-uuid.png').expect(404);

    // Self-registration cannot escalate role to admin
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Attacker',
        email: 'attacker.sec@mystylecloset.test',
        password: 'Password123!',
        role: 'admin',
      })
      .expect(400);

    // Admin routes reject non-admin callers
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/admin/own-products')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);
  });

  it('SEC-AUTH-02: rotates refresh tokens and revokes session on replay of rotated-out refresh token', async () => {
    const { app } = await setupSecurityApp();
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Meera Buyer',
        email: 'meera.sec@mystylecloset.test',
        password: 'Password123!',
      })
      .expect(201);

    const firstRefreshToken = reg.body.data.refreshToken as string;
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefreshToken })
      .expect(200);

    const secondRefreshToken = rotated.body.data.refreshToken as string;
    expect(secondRefreshToken).not.toBe(firstRefreshToken);

    // Replay of the superseded refresh token fails and revokes the session
    await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefreshToken })
      .expect(401);

    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.body.data.accessToken}`)
      .expect(401);
  });

  it('SEC-RL-02: enforces brute-force guard on /api/v1/auth/refresh and isolates proxied client IPs', async () => {
    const { app } = await setupSecurityApp({ authRateLimitMax: 2 });

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ refreshToken: 'bad.tok.en' })
      .expect(401);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ refreshToken: 'bad.tok.en' })
      .expect(401);

    const throttled = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ refreshToken: 'bad.tok.en' })
      .expect(429);
    expect(throttled.body.error.code).toBe('RATE_LIMITED');

    // Separate proxied client IP is NOT locked out by the first client's 429
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ refreshToken: 'bad.tok.en' })
      .expect(401);
  });

  it('SEC-XSS-URL-01: blocks javascript:, data:, and protocol-relative URLs on promotions and product images', async () => {
    const { app, repositories, authService } = await setupSecurityApp();
    const seller = await authService.register({
      name: 'Verified Boutique',
      email: 'seller.xss@mystylecloset.test',
      password: 'Password123!',
      role: 'seller',
      device: 'web',
    });
    const [sellerRec] = await repositories.sellers.findWhere((s) => s.user_id === seller.user.id);
    await repositories.sellers.update(sellerRec!.id, {
      legal_name: 'Verified Boutique',
      status: 'approved',
      commission_percent: 10,
    });
    const shop = await repositories.shops.create({
      seller_id: sellerRec!.id,
      name: 'Verified Boutique',
      city: 'Bengaluru',
      address: '1 MG Road',
      logo_url: null,
      active: true,
    });
    const cat = await repositories.categories.create({
      parent_id: null,
      name: 'Sarees',
      slug: 'sarees-sec',
    });
    const prod = await repositories.products.create({
      shop_id: shop.id,
      category_id: cat.id,
      title: 'Silk Saree',
      description: 'Pure silk weave',
      price_paise: 150_000,
      mrp_paise: 180_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });

    await request(app)
      .post('/api/v1/dashboard/seller/promotions')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .send({
        title: 'Promo Banner',
        image_url: 'javascript:alert(1)',
        target_url: '#featured',
      })
      .expect(400);

    await request(app)
      .post('/api/v1/dashboard/seller/promotions')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .send({
        title: 'Promo Banner',
        image_url: 'https://cdn.mystylecloset.test/banner.jpg',
        target_url: '//evil.example.com/phish',
      })
      .expect(400);

    await request(app)
      .post(`/api/v1/seller/products/${prod.id}/images`)
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .set('Content-Type', 'application/json')
      .send({ url: 'data:text/html,<script>alert(1)</script>' })
      .expect(400);
  });

  it('SEC-SURF-01: serves hardened headers, no-store on auth routes, and clean robots/security/llms/sitemap endpoints', async () => {
    const { app } = await setupSecurityApp();

    const healthMetrics = await request(app).get('/health/metrics').expect(200);
    expect(healthMetrics.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(healthMetrics.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(healthMetrics.headers['x-permitted-cross-domain-policies']).toBe('none');
    expect(healthMetrics.headers['origin-agent-cluster']).toBe('?1');

    const authMe = await request(app).get('/api/v1/auth/me').expect(401);
    expect(authMe.headers['cache-control']).toContain('no-store');
    expect(authMe.headers['x-robots-tag']).toBe('noindex, nofollow');

    const adminOverview = await request(app).get('/api/v1/admin/overview').expect(401);
    expect(adminOverview.headers['cache-control']).toContain('no-store');
    expect(adminOverview.headers['x-robots-tag']).toBe('noindex, nofollow');

    const robots = await request(app).get('/robots.txt').expect(200);
    expect(robots.text).toContain('Disallow: /api/');
    expect(robots.text).toContain('Disallow: /health');
    expect(robots.text).toContain('Sitemap: /sitemap.xml');

    const sitemap = await request(app).get('/sitemap.xml').expect(200);
    expect(sitemap.headers['content-type']).toContain('application/xml');
    expect(sitemap.text).toContain('<urlset');

    const secTxt = await request(app).get('/.well-known/security.txt').expect(200);
    expect(secTxt.text).toContain('Contact:');
    expect(secTxt.text).toContain('Expires:');
    expect(secTxt.headers['x-robots-tag']).toBe('noindex, nofollow');

    const favicon = await request(app).get('/favicon.ico').expect(200);
    expect(favicon.headers['content-type']).toContain('image/svg+xml');

    const llms = await request(app).get('/llms.txt').expect(200);
    expect(llms.text).toContain('MY STYLE CLOSET');
  });

  it('SEC-RECON-01: blocks reconnaissance exposure of config manifests, dotfiles, server entrypoint, docs, and source maps', async () => {
    const { app } = await setupSecurityApp();

    const blockedPaths = [
      '/server.ts',
      '/package.json',
      '/tsconfig.json',
      '/vitest.config.ts',
      '/docker-compose.yml',
      '/Dockerfile',
      '/.env',
      '/.env.example',
      '/.git/HEAD',
      '/.gitignore',
      '/docs/01_PRD.md',
      '/assets/aistudio/01_PRD_f9b863aa.md',
      '/assets/aistudio/SKILL_6be50d69.md',
      '/assets/index-abc123.js.map',
      '/docs/../package.json',
      '/%2eenv',
      '/.well-known/internal.json',
    ];

    for (const p of blockedPaths) {
      const res = await request(app).get(p).expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    }
  });
});
