import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { ConflictError, createRepositories, loadConfig } from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickOfferRepositories } from '../repository/offer.repository.ts';
import { OfferService } from '../service/offer.service.ts';

const FIXED_NOW = new Date('2026-12-23T12:00:00.000Z');
const PAST_START = '2026-12-01T00:00:00.000Z';
const FUTURE_START = '2026-12-28T00:00:00.000Z';
const PAST_END = '2026-12-10T00:00:00.000Z';
const FUTURE_END = '2027-01-31T23:59:59.000Z';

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

async function setupOffersEnvironment(nowDate: Date = FIXED_NOW) {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-19-offers-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const offerService = new OfferService({
    repos: pickOfferRepositories(repositories),
    now: () => nowDate,
  });

  const app = createApp({ config, repositories, authService, offerService });

  const adminRegistered = await authService.register({
    name: 'Platform Admin',
    email: 'admin-offers@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminRegistered.user.id, { role: 'admin' });
  const adminAuth = await authService.loginWithPassword({
    email: 'admin-offers@example.com',
    password: 'Password123!',
    device: 'web',
  });
  const customerA = await authService.register({
    name: 'Ananya Rao',
    email: 'buyera-offers@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const customerB = await authService.register({
    name: 'Bhavana Naik',
    email: 'buyerb-offers@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const sellerOneAuth = await authService.register({
    name: 'Meera Seller',
    email: 'seller1-offers@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const sellerTwoAuth = await authService.register({
    name: 'Lakshmi Seller',
    email: 'seller2-offers@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const pendingSellerAuth = await authService.register({
    name: 'Pending Seller',
    email: 'pendingseller-offers@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });

  const [s1Record] = await repositories.sellers.findWhere(
    (s) => s.user_id === sellerOneAuth.user.id,
  );
  const seller1 = (await repositories.sellers.update(s1Record!.id, {
    legal_name: 'Meera Boutique LLP',
    status: 'approved',
    commission_percent: 10,
  }))!;
  const shop1 = await repositories.shops.create({
    seller_id: seller1.id,
    name: 'Meera Thread Studio',
    city: 'Gokak',
    address: 'Main Market',
    logo_url: null,
    active: true,
  });

  const [s2Record] = await repositories.sellers.findWhere(
    (s) => s.user_id === sellerTwoAuth.user.id,
  );
  const seller2 = (await repositories.sellers.update(s2Record!.id, {
    legal_name: 'Lakshmi Looms',
    status: 'approved',
    commission_percent: 10,
  }))!;
  const shop2 = await repositories.shops.create({
    seller_id: seller2.id,
    name: 'Gokak Loom House',
    city: 'Gokak',
    address: 'Station Road',
    logo_url: null,
    active: true,
  });

  const [pendingSeller] = await repositories.sellers.findWhere(
    (s) => s.user_id === pendingSellerAuth.user.id,
  );
  const pendingShop = await repositories.shops.create({
    seller_id: pendingSeller!.id,
    name: 'Pending Shop',
    city: 'Gokak',
    address: 'Lake Road',
    logo_url: null,
    active: true,
  });

  const catKurtis = await repositories.categories.create({
    parent_id: null,
    name: 'Kurtis',
    slug: 'kurtis',
  });
  const catSarees = await repositories.categories.create({
    parent_id: null,
    name: 'Sarees',
    slug: 'sarees',
  });

  const kurtiProduct = await repositories.products.create({
    shop_id: shop1.id,
    category_id: catKurtis.id,
    title: 'Cotton Anarkali Kurti',
    description: 'Soft festive cotton kurti.',
    price_paise: 99999, // ₹999.99 — tests exact integer paise flooring
    mrp_paise: 149900,
    gst_percent: 5,
    stitching_available: true,
    status: 'active',
  });
  const sareeProduct = await repositories.products.create({
    shop_id: shop2.id,
    category_id: catSarees.id,
    title: 'Ilkal Silk Saree',
    description: 'Traditional handloom saree.',
    price_paise: 250000, // ₹2,500.00
    mrp_paise: 320000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });

  const addressA = await repositories.addresses.create({
    user_id: customerA.user.id,
    label: 'Home',
    line1: '12 MG Road',
    city: 'Gokak',
    state: 'Karnataka',
    pincode: '591307',
    is_default: true,
  });

  return {
    app,
    repositories,
    offerService,
    adminAuth,
    customerA,
    customerB,
    sellerOneAuth,
    sellerTwoAuth,
    pendingSellerAuth,
    shop1,
    shop2,
    pendingShop,
    catKurtis,
    catSarees,
    kurtiProduct,
    sareeProduct,
    addressA,
  };
}

describe('Stage 19: Offers and discounts (PRD 6.3, Diagram 6.2, WF 7, DB 7)', () => {
  it('UNIT-OFF-01: evaluates all 6 offer types with exact integer paise math and caps', async () => {
    const env = await setupOffersEnvironment();
    const {
      offerService,
      adminAuth,
      customerA,
      sellerOneAuth,
      shop1,
      catSarees,
      kurtiProduct,
      sareeProduct,
    } = env;

    // 1. Percent coupon with exact Math.floor rounding (10% of 99999 = 9999 paise)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'pct10',
      type: 'percent',
      value: 10,
      max_discount_paise: 20000,
      min_order_paise: 50000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
    });

    const pctRes = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'PCT10',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
      delivery_paise: 5000,
    });
    expect(pctRes.rejected_coupon).toBeNull();
    expect(pctRes.discount_paise).toBe(9999);
    expect(pctRes.order_discount_paise).toBe(9999);
    expect(pctRes.final_payable_paise).toBe(99999 - 9999 + 5000);
    expect(pctRes.funded_by).toBe('platform');
    expect(pctRes.funded_shop_id).toBeNull();

    // Percent cap check: 10% of 250000 = 25000, capped at 20000
    const pctCapped = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'pct10',
      items: [{ product_id: sareeProduct.id, quantity: 1 }],
      delivery_paise: 5000,
    });
    expect(pctCapped.discount_paise).toBe(20000);
    expect(pctCapped.final_payable_paise).toBe(230000 + 5000);

    // 2. Flat seller-funded coupon applies only to funding shop's items
    await offerService.createSellerOffer(sellerOneAuth.user.id, {
      code: 'MEERA100',
      type: 'flat',
      value: 10000, // ₹100.00
      min_order_paise: 99900,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 50,
      shop_id: shop1.id,
    });

    const flatRes = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'MEERA100',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
    });
    expect(flatRes.discount_paise).toBe(10000);
    expect(flatRes.final_payable_paise).toBe(89999);
    expect(flatRes.funded_by).toBe('seller');
    expect(flatRes.funded_shop_id).toBe(shop1.id);

    // 3. First-order offer (platform)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FIRST10',
      type: 'first_order',
      value: 10,
      max_discount_paise: 15000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
    });
    const firstRes = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'FIRST10',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
    });
    expect(firstRes.discount_paise).toBe(9999);
    expect(firstRes.applied_offer?.type).toBe('first_order');

    // 4. Free delivery offer (platform) capped at max_discount_paise
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FREESHIP',
      type: 'free_delivery',
      value: 0,
      max_discount_paise: 7000,
      min_order_paise: 50000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
    });
    const shipRes = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'FREESHIP',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
      delivery_paise: 9900,
    });
    expect(shipRes.delivery_discount_paise).toBe(7000);
    expect(shipRes.final_delivery_paise).toBe(2900);
    expect(shipRes.final_payable_paise).toBe(99999 + 2900);

    // 5. Seasonal sale scoped to specific categories
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'SAREE15',
      type: 'seasonal',
      value: 15,
      max_discount_paise: 50000,
      category_ids: [catSarees.id],
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
    });
    const mixedSeasonal = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'SAREE15',
      items: [
        { product_id: kurtiProduct.id, quantity: 1 },
        { product_id: sareeProduct.id, quantity: 1 },
      ],
    });
    // Only saree (250000 paise) is eligible: 15% of 250000 = 37500 paise
    expect(mixedSeasonal.order_discount_paise).toBe(37500);
    expect(mixedSeasonal.final_payable_paise).toBe(99999 + 250000 - 37500);

    // 6. Stitching offer applies strictly to stitching_paise
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'STITCH20',
      type: 'stitching',
      value: 20,
      max_discount_paise: 12000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 50,
      funded_by: 'platform',
    });
    const stitchRes = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'STITCH20',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
      stitching_paise: 49999,
    });
    // 20% of 49999 = 9999 paise (floored)
    expect(stitchRes.stitching_discount_paise).toBe(9999);
    expect(stitchRes.final_stitching_paise).toBe(40000);
    expect(stitchRes.final_payable_paise).toBe(99999 + 40000);
  });

  it('UNIT-OFF-02: enforces every rejection reason, min price floor, Diagram 6.2 flow, and one coupon per order', async () => {
    const env = await setupOffersEnvironment();
    const {
      repositories,
      offerService,
      adminAuth,
      customerA,
      customerB,
      sellerOneAuth,
      shop1,
      catSarees,
      kurtiProduct,
      sareeProduct,
      addressA,
    } = env;

    // Automatic offer exists (5% off) — Diagram 6.2: MUST NOT apply when an entered coupon fails!
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'AUTO5',
      type: 'percent',
      value: 5,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
      is_automatic: true,
    });

    // Better automatic offer (8% off) — when no coupon entered, highest savings wins
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'AUTO8',
      type: 'percent',
      value: 8,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 100,
      funded_by: 'platform',
      is_automatic: true,
    });

    const autoBest = await offerService.evaluateOffer(customerA.user.id, {
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
    });
    expect(autoBest.applied_offer?.code).toBe('AUTO8');
    expect(autoBest.applied_offer?.is_automatic).toBe(true);
    expect(autoBest.discount_paise).toBe(Math.floor((99999 * 8) / 100)); // 7999 paise

    // 1. COUPON_NOT_FOUND (and Diagram 6.2: no auto discount applied!)
    const notFound = await offerService.evaluateOffer(customerA.user.id, {
      coupon_code: 'NOPE99',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
    });
    expect(notFound.rejected_coupon?.reason).toBe('COUPON_NOT_FOUND');
    expect(notFound.applied_offer).toBeNull();
    expect(notFound.discount_paise).toBe(0);

    // 2. COUPON_PAUSED
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'PAUSED1',
      type: 'flat',
      value: 5000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
      active: false,
    });
    expect(
      (
        await offerService.evaluateOffer(customerA.user.id, {
          coupon_code: 'PAUSED1',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('COUPON_PAUSED');

    // 3. COUPON_NOT_STARTED
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FUTURE1',
      type: 'flat',
      value: 5000,
      valid_from: FUTURE_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerA.user.id, {
          coupon_code: 'FUTURE1',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('COUPON_NOT_STARTED');

    // 4. COUPON_EXPIRED
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'OLD1',
      type: 'flat',
      value: 5000,
      valid_from: PAST_START,
      valid_to: PAST_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerA.user.id, {
          coupon_code: 'OLD1',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('COUPON_EXPIRED');

    // 5. USAGE_LIMIT_REACHED & one-coupon-per-order redemption
    const limited = await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'ONEONLY',
      type: 'flat',
      value: 5000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 1,
      funded_by: 'platform',
    });
    const order1 = await repositories.orders.create({
      user_id: customerA.user.id,
      address_id: addressA.id,
      status: 'CONFIRMED',
      subtotal_paise: 99999,
      discount_paise: 5000,
      delivery_paise: 0,
      tax_paise: 0,
      total_paise: 94999,
    });
    await offerService.redeemOfferForOrder({
      couponId: limited.id,
      userId: customerA.user.id,
      orderId: order1.id,
    });
    // Second coupon on same order blocked
    await expect(
      offerService.redeemOfferForOrder({
        couponId: limited.id,
        userId: customerA.user.id,
        orderId: order1.id,
      }),
    ).rejects.toThrow(ConflictError);

    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'ONEONLY',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('USAGE_LIMIT_REACHED');

    // 6. CUSTOMER_USAGE_LIMIT_REACHED
    const perCust = await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'ONCEPER',
      type: 'flat',
      value: 5000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      per_customer_limit: 1,
      funded_by: 'platform',
    });
    const order2 = await repositories.orders.create({
      user_id: customerA.user.id,
      address_id: addressA.id,
      status: 'DELIVERED',
      subtotal_paise: 99999,
      discount_paise: 5000,
      delivery_paise: 0,
      tax_paise: 0,
      total_paise: 94999,
    });
    await offerService.redeemOfferForOrder({
      couponId: perCust.id,
      userId: customerA.user.id,
      orderId: order2.id,
    });
    expect(
      (
        await offerService.evaluateOffer(customerA.user.id, {
          coupon_code: 'ONCEPER',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('CUSTOMER_USAGE_LIMIT_REACHED');

    // 7. MIN_ORDER_NOT_MET (boundary: 1 paisa short rejected, exact passes)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'MIN1000',
      type: 'flat',
      value: 10000,
      min_order_paise: 100000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'MIN1000',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }], // 99999 < 100000
        })
      ).rejected_coupon?.reason,
    ).toBe('MIN_ORDER_NOT_MET');

    // 8. NOT_FIRST_ORDER (customerA already has non-cancelled orders)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'WELCOME10',
      type: 'first_order',
      value: 10,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 50,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerA.user.id, {
          coupon_code: 'WELCOME10',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('NOT_FIRST_ORDER');

    // 9. NO_ELIGIBLE_CATEGORY_ITEMS
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'ONLYSAREE',
      type: 'seasonal',
      value: 10,
      category_ids: [catSarees.id],
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'ONLYSAREE',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('NO_ELIGIBLE_CATEGORY_ITEMS');

    // 10. NO_ELIGIBLE_SHOP_ITEMS
    await offerService.createSellerOffer(sellerOneAuth.user.id, {
      code: 'SHOP1ONLY',
      type: 'flat',
      value: 5000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      shop_id: shop1.id,
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'SHOP1ONLY',
          items: [{ product_id: sareeProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('NO_ELIGIBLE_SHOP_ITEMS');

    // 11. NO_STITCHING_CHARGE
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'STITCHONLY',
      type: 'stitching',
      value: 15,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'STITCHONLY',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
          stitching_paise: 0,
        })
      ).rejected_coupon?.reason,
    ).toBe('NO_STITCHING_CHARGE');

    // 12. SELLER_MIN_PRICE_FLOOR (clamps when partial room, rejects when zero room)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FLOOR_CLAMP',
      type: 'flat',
      value: 50000,
      min_item_price_paise: 90000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    const clamped = await offerService.evaluateOffer(customerB.user.id, {
      coupon_code: 'FLOOR_CLAMP',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }], // 99999 - 90000 = 9999 max allowed
    });
    expect(clamped.discount_paise).toBe(9999);

    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FLOOR_BLOCK',
      type: 'flat',
      value: 10000,
      min_item_price_paise: 100000,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'FLOOR_BLOCK',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
        })
      ).rejected_coupon?.reason,
    ).toBe('SELLER_MIN_PRICE_FLOOR');

    // 13. NOT_APPLICABLE (free_delivery when delivery fee is 0)
    await offerService.createAdminOffer(adminAuth.user.id, {
      code: 'FREEZERO',
      type: 'free_delivery',
      value: 0,
      valid_from: PAST_START,
      valid_to: FUTURE_END,
      usage_limit: 10,
      funded_by: 'platform',
    });
    expect(
      (
        await offerService.evaluateOffer(customerB.user.id, {
          coupon_code: 'FREEZERO',
          items: [{ product_id: kurtiProduct.id, quantity: 1 }],
          delivery_paise: 0,
        })
      ).rejected_coupon?.reason,
    ).toBe('NOT_APPLICABLE');
  });

  it('API-OFF-01: enforces admin CRUD, pause/resume, audit logs, and case-insensitive uniqueness', async () => {
    const { app, repositories, adminAuth, customerA } = await setupOffersEnvironment();

    // Non-admin blocked
    await request(app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({
        code: 'NOAUTH',
        type: 'flat',
        value: 1000,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 5,
        funded_by: 'platform',
      })
      .expect(403);

    // Admin creates offer
    const createdRes = await request(app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'festive10',
        type: 'percent',
        value: 10,
        max_discount_paise: 20000,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 50,
        funded_by: 'platform',
        description: 'Festive Gokak offer',
      })
      .expect(201);

    const couponId = createdRes.body.data.id as number;
    expect(createdRes.body.data.code).toBe('FESTIVE10');

    // Case-insensitive duplicate rejected with 409
    await request(app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'Festive10',
        type: 'percent',
        value: 15,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 50,
        funded_by: 'platform',
      })
      .expect(409);

    // Update & pause / resume
    await request(app)
      .patch(`/api/v1/admin/coupons/${couponId}`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ value: 12 })
      .expect(200);

    await request(app)
      .patch(`/api/v1/admin/coupons/${couponId}/status`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ active: false })
      .expect(200);

    const publicWhilePaused = await request(app).get('/api/v1/offers/active').expect(200);
    expect(publicWhilePaused.body.data).toHaveLength(0);

    await request(app)
      .patch(`/api/v1/admin/coupons/${couponId}/status`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ active: true })
      .expect(200);

    const publicWhileActive = await request(app).get('/api/v1/offers/active').expect(200);
    expect(publicWhileActive.body.data).toHaveLength(1);
    expect(publicWhileActive.body.data[0].code).toBe('FESTIVE10');
    expect(publicWhileActive.body.data[0].value).toBe(12);

    // Verify audit log entries for all admin mutations
    const logs = await repositories.audit_logs.findWhere((l) => l.entity === 'coupons');
    expect(logs.map((l) => l.action)).toEqual([
      'coupon_created',
      'coupon_updated',
      'coupon_paused',
      'coupon_activated',
    ]);
  });

  it('API-OFF-02: enforces seller RBAC, allowed offer types, shop ownership, and pause/resume', async () => {
    const { app, sellerOneAuth, sellerTwoAuth, pendingSellerAuth, shop1, shop2, pendingShop } =
      await setupOffersEnvironment();

    // Pending seller cannot create offers
    await request(app)
      .post('/api/v1/seller/coupons')
      .set('Authorization', `Bearer ${pendingSellerAuth.accessToken}`)
      .send({
        code: 'PEND10',
        type: 'percent',
        value: 10,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 10,
        shop_id: pendingShop.id,
      })
      .expect(403);

    // Seller cannot create platform-only offer types (free_delivery, first_order, stitching)
    await request(app)
      .post('/api/v1/seller/coupons')
      .set('Authorization', `Bearer ${sellerOneAuth.accessToken}`)
      .send({
        code: 'FREESHIP',
        type: 'free_delivery',
        value: 0,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 10,
        shop_id: shop1.id,
      })
      .expect(400);

    // Seller cannot create offer for another seller's shop
    await request(app)
      .post('/api/v1/seller/coupons')
      .set('Authorization', `Bearer ${sellerOneAuth.accessToken}`)
      .send({
        code: 'STOLEN10',
        type: 'percent',
        value: 10,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 10,
        shop_id: shop2.id,
      })
      .expect(404);

    // Approved seller creates own shop offer (forced funded_by: 'seller')
    const created = await request(app)
      .post('/api/v1/seller/coupons')
      .set('Authorization', `Bearer ${sellerOneAuth.accessToken}`)
      .send({
        code: 'MEERASEASON',
        type: 'seasonal',
        value: 10,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 20,
        shop_id: shop1.id,
      })
      .expect(201);

    expect(created.body.data.funded_by).toBe('seller');
    expect(created.body.data.shop_id).toBe(shop1.id);

    // Other seller cannot see or pause Seller 1's offer
    const sellerTwoList = await request(app)
      .get('/api/v1/seller/coupons')
      .set('Authorization', `Bearer ${sellerTwoAuth.accessToken}`)
      .expect(200);
    expect(sellerTwoList.body.data).toHaveLength(0);

    await request(app)
      .patch(`/api/v1/seller/coupons/${created.body.data.id}/status`)
      .set('Authorization', `Bearer ${sellerTwoAuth.accessToken}`)
      .send({ active: false })
      .expect(404);

    // Owner seller pauses own offer
    const paused = await request(app)
      .patch(`/api/v1/seller/coupons/${created.body.data.id}/status`)
      .set('Authorization', `Bearer ${sellerOneAuth.accessToken}`)
      .send({ active: false })
      .expect(200);
    expect(paused.body.data.active).toBe(false);
  });

  it('E2E-OFF-01: customer discovers active offers and evaluates coupons end-to-end via AccountApiClient', async () => {
    const { app, adminAuth, customerA, kurtiProduct } = await setupOffersEnvironment();

    await request(app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'GOKAK100',
        type: 'flat',
        value: 10000,
        min_order_paise: 50000,
        valid_from: PAST_START,
        valid_to: FUTURE_END,
        usage_limit: 50,
        funded_by: 'platform',
        description: 'Flat ₹100 off launch offer',
      })
      .expect(201);

    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const session = buildStoredSession(customerA);

    const activeOffers = await api.listActiveOffers();
    expect(activeOffers).toHaveLength(1);
    expect(activeOffers[0]?.code).toBe('GOKAK100');

    const evaluated = await api.evaluateOffer(session, {
      coupon_code: 'gokak100',
      items: [{ product_id: kurtiProduct.id, quantity: 1 }],
    });
    expect(evaluated.applied_offer?.code).toBe('GOKAK100');
    expect(evaluated.discount_paise).toBe(10000);
    expect(evaluated.final_payable_paise).toBe(89999);
  });
});
