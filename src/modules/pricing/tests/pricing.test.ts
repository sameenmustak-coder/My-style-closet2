import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig } from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickOfferRepositories } from '../../offers/repository/offer.repository.ts';
import { OfferService } from '../../offers/service/offer.service.ts';
import { pickPricingRepositories } from '../repository/pricing.repository.ts';
import { DEFAULT_PRICING_SETTINGS } from '../schema/pricing.schema.ts';
import { PricingService } from '../service/pricing.service.ts';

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

async function setupPricingEnv() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-20-pricing-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const offerService = new OfferService({ repos: pickOfferRepositories(repositories) });
  const pricingService = new PricingService({
    repos: pickPricingRepositories(repositories),
    offerService,
  });
  const app = createApp({ config, repositories, authService, offerService, pricingService });

  const adminReg = await authService.register({
    name: 'Admin User',
    email: 'admin.pricing@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin.pricing@mystylecloset.test',
    password: 'Password123!',
    device: 'web',
  });

  const customerAuth = await authService.register({
    name: 'Kavya Patil',
    email: 'kavya.pricing@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const sellerAuth = await authService.register({
    name: 'Boutique Owner',
    email: 'seller.pricing@mystylecloset.test',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [sellerRow] = await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id);
  const seller = (await repositories.sellers.update(sellerRow!.id, {
    legal_name: 'Gokak Threads',
    status: 'approved',
    commission_percent: 10,
  }))!;
  const shop = await repositories.shops.create({
    seller_id: seller.id,
    name: 'Gokak Threads',
    city: 'Gokak',
    address: 'Bazaar Road',
    logo_url: null,
    active: true,
  });
  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Dresses',
    slug: 'dresses',
  });

  async function createPricedProduct(title: string, pricePaise: number) {
    return repositories.products.create({
      shop_id: shop.id,
      category_id: category.id,
      title,
      description: title,
      price_paise: pricePaise,
      mrp_paise: pricePaise + 20_000,
      gst_percent: pricePaise <= DEFAULT_PRICING_SETTINGS.gst_threshold_paise ? 5 : 18,
      stitching_available: false,
      status: 'active',
    });
  }

  return {
    app,
    repositories,
    offerService,
    pricingService,
    adminAuth,
    customerAuth,
    createPricedProduct,
  };
}

describe('Stage 20: Tax, delivery charge and price calculation (PRD 6.1, DB 1 & 7)', () => {
  const boundaryCases: Array<{
    label: string;
    pricePaise: number;
    quantity: number;
    expectedGstPercent: number;
    expectedTaxPaise: number;
    expectedDeliveryPaise: number;
  }> = [
    {
      label: '₹2,499 per piece -> 5% GST, free delivery',
      pricePaise: 249_900,
      quantity: 1,
      expectedGstPercent: 5,
      expectedTaxPaise: 12_495,
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹2,500 exact boundary per piece -> 5% GST, free delivery',
      pricePaise: 250_000,
      quantity: 1,
      expectedGstPercent: 5,
      expectedTaxPaise: 12_500,
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹2,500 × 2 pieces (₹5,000 subtotal) -> per-piece still 5% GST',
      pricePaise: 250_000,
      quantity: 2,
      expectedGstPercent: 5,
      expectedTaxPaise: 25_000,
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹2,500.01 (1 paisa above threshold) -> 18% GST with rounding',
      pricePaise: 250_001,
      quantity: 1,
      expectedGstPercent: 18,
      expectedTaxPaise: 45_000, // 250001 * 0.18 = 45000.18 -> 45000
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹2,501 per piece -> 18% GST, free delivery',
      pricePaise: 250_100,
      quantity: 1,
      expectedGstPercent: 18,
      expectedTaxPaise: 45_018,
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹998.99 below ₹999 threshold -> delivery charged, 5% GST half-up rounding',
      pricePaise: 99_899,
      quantity: 1,
      expectedGstPercent: 5,
      expectedTaxPaise: 4_995, // 99899 * 0.05 = 4994.95 -> 4995
      expectedDeliveryPaise: 4_900,
    },
    {
      label: '₹999 exact free-delivery boundary -> delivery free, 5% GST',
      pricePaise: 99_900,
      quantity: 1,
      expectedGstPercent: 5,
      expectedTaxPaise: 4_995,
      expectedDeliveryPaise: 0,
    },
    {
      label: '₹100.10 half-paisa boundary (500.5 -> rounds half up to 501 paise)',
      pricePaise: 10_010,
      quantity: 1,
      expectedGstPercent: 5,
      expectedTaxPaise: 501,
      expectedDeliveryPaise: 4_900,
    },
  ];

  it.each(boundaryCases)('UNIT-PRC-01: $label', async (tc) => {
    const { pricingService, customerAuth, createPricedProduct } = await setupPricingEnv();
    const product = await createPricedProduct(tc.label, tc.pricePaise);

    const res = await pricingService.calculate(customerAuth.user.id, {
      items: [{ product_id: product.id, quantity: tc.quantity }],
    });

    const expectedSubtotal = tc.pricePaise * tc.quantity;
    expect(res.subtotal_paise).toBe(expectedSubtotal);
    expect(res.discount_paise).toBe(0);
    expect(res.delivery_paise).toBe(tc.expectedDeliveryPaise);
    expect(res.items[0]?.gst_percent).toBe(tc.expectedGstPercent);
    expect(res.tax_paise).toBe(tc.expectedTaxPaise);
    expect(res.total_paise).toBe(
      res.subtotal_paise - res.discount_paise + res.delivery_paise + res.tax_paise,
    );
  });

  it('UNIT-PRC-02: combines mixed 5%/18% items, allocates coupon discount proportionally with exact paise sum, and applies free_delivery coupons', async () => {
    const { offerService, pricingService, adminAuth, customerAuth, createPricedProduct } =
      await setupPricingEnv();

    const itemLow = await createPricedProduct('Kurti 2499', 249_900); // 5% slab
    const itemHigh = await createPricedProduct('Bridal Lehenga 2501', 250_100); // 18% slab
    const budgetTop = await createPricedProduct('Cotton Top', 50_000); // ₹500

    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FLAT101',
      type: 'flat',
      value: 10_001, // Odd paise flat discount tests exact remainder distribution
      min_order_paise: 100_000,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 50,
      funded_by: 'platform',
    });

    const mixed = await pricingService.calculate(customerAuth.user.id, {
      coupon_code: 'FLAT101',
      items: [
        { product_id: itemLow.id, quantity: 1 },
        { product_id: itemHigh.id, quantity: 1 },
      ],
    });

    expect(mixed.subtotal_paise).toBe(500_000);
    expect(mixed.discount_paise).toBe(10_001);
    const allocSum = mixed.items.reduce((sum, item) => sum + item.allocated_discount_paise, 0);
    expect(allocSum).toBe(10_001);
    expect(mixed.items[0]?.gst_percent).toBe(5);
    expect(mixed.items[1]?.gst_percent).toBe(18);
    expect(mixed.cod_allowed).toBe(false); // total > ₹5,000 COD limit
    expect(mixed.total_paise).toBe(
      mixed.subtotal_paise - mixed.discount_paise + mixed.delivery_paise + mixed.tax_paise,
    );

    // Free delivery coupon eliminates ₹49 delivery fee while preserving total formula
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FREEDEL',
      type: 'free_delivery',
      value: 0,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 50,
      funded_by: 'platform',
    });
    const freeDel = await pricingService.calculate(customerAuth.user.id, {
      coupon_code: 'FREEDEL',
      items: [{ product_id: budgetTop.id, quantity: 1 }],
    });
    expect(freeDel.base_delivery_paise).toBe(4_900);
    expect(freeDel.delivery_discount_paise).toBe(4_900);
    expect(freeDel.delivery_paise).toBe(0);
    expect(freeDel.tax_paise).toBe(2_500);
    expect(freeDel.cod_allowed).toBe(true);
    expect(freeDel.total_paise).toBe(
      freeDel.subtotal_paise - freeDel.discount_paise + freeDel.delivery_paise + freeDel.tax_paise,
    );
    expect(freeDel.total_paise).toBe(52_500);
  });

  it('API-PRC-01: reads and updates rates from settings repository with admin RBAC and audit logging', async () => {
    const { app, repositories, adminAuth, customerAuth, createPricedProduct } =
      await setupPricingEnv();
    const product = await createPricedProduct('Kurti 2500', 250_000);

    // Initial settings returned publicly
    const initialRes = await request(app).get('/api/v1/pricing/settings').expect(200);
    expect(initialRes.body.data).toEqual(DEFAULT_PRICING_SETTINGS);

    // Customer cannot modify admin pricing settings
    await request(app)
      .patch('/api/v1/admin/settings/pricing')
      .set('Authorization', `Bearer ${customerAuth.accessToken}`)
      .send({ delivery_fee_paise: 9_900 })
      .expect(403);

    // Admin updates threshold and delivery fee in settings repository
    const updatedRes = await request(app)
      .patch('/api/v1/admin/settings/pricing')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        gst_threshold_paise: 200_000, // lower threshold to ₹2,000 -> ₹2,500 becomes 18%
        gst_low_percent: 5,
        gst_high_percent: 18,
        delivery_fee_paise: 7_500,
        delivery_free_above_paise: 300_000,
        cod_limit_paise: 250_000,
      })
      .expect(200);

    expect(updatedRes.body.data.gst_threshold_paise).toBe(200_000);
    expect(updatedRes.body.data.delivery_fee_paise).toBe(7_500);

    // Verify calculation immediately uses updated settings (no hardcoded rates)
    const calcRes = await request(app)
      .post('/api/v1/pricing/calculate')
      .set('Authorization', `Bearer ${customerAuth.accessToken}`)
      .send({ items: [{ product_id: product.id, quantity: 1 }] })
      .expect(200);

    const calc = calcRes.body.data;
    expect(calc.items[0].gst_percent).toBe(18);
    expect(calc.tax_paise).toBe(45_000); // 18% of 250000
    expect(calc.delivery_paise).toBe(7_500);
    expect(calc.total_paise).toBe(250_000 + 7_500 + 45_000);
    expect(calc.cod_allowed).toBe(false);

    // Audit log written for settings updates
    const auditLogs = await repositories.audit_logs.findWhere((l) => l.entity === 'settings');
    expect(auditLogs.length).toBe(6);
    expect(auditLogs[0]?.action).toBe('pricing_setting_updated');
  });

  it('E2E-PRC-01: customer fetches pricing settings and calculates exact order total via AccountApiClient', async () => {
    const { app, offerService, adminAuth, customerAuth, createPricedProduct } =
      await setupPricingEnv();
    const product = await createPricedProduct('Festive Kurti', 150_000);

    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'SAVE10',
      type: 'percent',
      value: 10,
      max_discount_paise: 50_000,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: '2027-12-31T23:59:59.000Z',
      usage_limit: 50,
      funded_by: 'platform',
    });

    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const session = buildStoredSession(customerAuth);

    const settings = await api.getPricingSettings();
    expect(settings.gst_threshold_paise).toBe(250_000);

    const breakdown = await api.calculatePrice(session, {
      coupon_code: 'SAVE10',
      items: [{ product_id: product.id, quantity: 1 }],
    });

    expect(breakdown.subtotal_paise).toBe(150_000);
    expect(breakdown.discount_paise).toBe(15_000);
    expect(breakdown.delivery_paise).toBe(0);
    // Taxable = 150000 - 15000 = 135000; 5% GST = 6750
    expect(breakdown.tax_paise).toBe(6_750);
    expect(breakdown.total_paise).toBe(150_000 - 15_000 + 0 + 6_750);
    expect(breakdown.total_paise).toBe(141_750);
  });
});
