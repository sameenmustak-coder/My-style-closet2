import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { ConflictError, createRepositories, loadConfig } from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';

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

async function setupMarketplace() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-18-cart-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ config, repositories, authService });

  const customerA = await authService.register({
    name: 'Ananya Rao',
    email: 'buyera-cart@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const customerB = await authService.register({
    name: 'Bhavana Naik',
    email: 'buyerb-cart@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const sellerOneAuth = await authService.register({
    name: 'Meera Seller',
    email: 'seller1-cart@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const sellerTwoAuth = await authService.register({
    name: 'Lakshmi Seller',
    email: 'seller2-cart@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });

  const seller1 = await repositories.sellers.create({
    user_id: sellerOneAuth.user.id,
    legal_name: 'Meera Boutique LLP',
    gstin: null,
    pan: null,
    status: 'approved',
    commission_percent: 10,
  });
  const shop1 = await repositories.shops.create({
    seller_id: seller1.id,
    name: 'Meera Thread Studio',
    city: 'Gokak',
    address: 'Main Market',
    logo_url: null,
    active: true,
  });

  const seller2 = await repositories.sellers.create({
    user_id: sellerTwoAuth.user.id,
    legal_name: 'Lakshmi Looms',
    gstin: null,
    pan: null,
    status: 'approved',
    commission_percent: 10,
  });
  const shop2 = await repositories.shops.create({
    seller_id: seller2.id,
    name: 'Gokak Loom House',
    city: 'Gokak',
    address: 'Station Road',
    logo_url: null,
    active: true,
  });

  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Ethnic Wear',
    slug: 'ethnic-wear',
  });

  const product1 = await repositories.products.create({
    shop_id: shop1.id,
    category_id: category.id,
    title: 'Ivory Silk Anarkali',
    description: 'Hand-finished Anarkali.',
    price_paise: 249_000,
    mrp_paise: 299_000,
    gst_percent: 5,
    stitching_available: true,
    status: 'active',
  });
  const variant1 = await repositories.product_variants.create({
    product_id: product1.id,
    size: 'M',
    colour: 'Ivory',
    sku: 'CART-ANARKALI-M',
    stock: 3,
  });
  await repositories.product_images.create({
    product_id: product1.id,
    url: '/api/v1/media/ivory.jpg',
    position: 1,
  });

  const product2 = await repositories.products.create({
    shop_id: shop2.id,
    category_id: category.id,
    title: 'Rosewood Festive Lehenga',
    description: 'Embroidered festive lehenga.',
    price_paise: 429_000,
    mrp_paise: 499_000,
    gst_percent: 18,
    stitching_available: false,
    status: 'active',
  });
  const variant2 = await repositories.product_variants.create({
    product_id: product2.id,
    size: 'L',
    colour: 'Rosewood',
    sku: 'CART-LEHENGA-L',
    stock: 5,
  });

  const outOfStockVariant = await repositories.product_variants.create({
    product_id: product2.id,
    size: 'XL',
    colour: 'Rosewood',
    sku: 'CART-LEHENGA-XL',
    stock: 0,
  });

  const hiddenProduct = await repositories.products.create({
    shop_id: shop1.id,
    category_id: category.id,
    title: 'Hidden Draft Kurti',
    description: 'Not live yet.',
    price_paise: 100_000,
    mrp_paise: 120_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'hidden',
  });
  const hiddenVariant = await repositories.product_variants.create({
    product_id: hiddenProduct.id,
    size: 'S',
    colour: 'Sage',
    sku: 'CART-HIDDEN-S',
    stock: 4,
  });

  return {
    app,
    repositories,
    customerA,
    customerB,
    sellerOneAuth,
    seller1,
    seller2,
    shop1,
    shop2,
    product1,
    product2,
    variant1,
    variant2,
    outOfStockVariant,
    hiddenVariant,
    fetchImpl: createSupertestFetch(app),
  };
}

describe('Stage 18: Cart repository, API, and end-to-end flows (CUS-06, DB 4)', () => {
  it('UNIT-CART-01: enforces unique user cart and unique (cart_id, variant_id) pair in repositories', async () => {
    const repos = createRepositories(loadConfig({ NODE_ENV: 'test' }));

    const cart = await repos.carts.create({ user_id: 1 });
    expect(await repos.carts.findByUserId(1)).toEqual(cart);
    await expect(repos.carts.create({ user_id: 1 })).rejects.toThrow(ConflictError);

    const item1 = await repos.cart_items.create({
      cart_id: cart.id,
      variant_id: 10,
      quantity: 1,
    });
    expect(await repos.cart_items.findByCartAndVariant(cart.id, 10)).toEqual(item1);
    expect(await repos.cart_items.findByCartId(cart.id)).toHaveLength(1);

    await expect(
      repos.cart_items.create({ cart_id: cart.id, variant_id: 10, quantity: 2 }),
    ).rejects.toThrow(ConflictError);

    const item2 = await repos.cart_items.create({
      cart_id: cart.id,
      variant_id: 20,
      quantity: 1,
    });
    await expect(repos.cart_items.update(item2.id, { variant_id: 10 })).rejects.toThrow(
      ConflictError,
    );
    expect(await repos.cart_items.update(999_999, { quantity: 3 })).toBeNull();

    expect(await repos.cart_items.delete(item1.id)).toBe(true);
    expect(await repos.cart_items.delete(item1.id)).toBe(false);
    expect(await repos.cart_items.findByCartAndVariant(cart.id, 10)).toBeNull();
  });

  it('API-CART-01: enforces auth, role checks, validation, rejects client price injection, and blocks out-of-stock/hidden variants', async () => {
    const { app, customerA, sellerOneAuth, outOfStockVariant, hiddenVariant, variant1 } =
      await setupMarketplace();

    // Unauthenticated blocked
    expect((await request(app).get('/api/v1/cart')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/cart/items').send({ variant_id: 1, quantity: 1 })).status,
    ).toBe(401);

    // Non-customer role blocked
    expect(
      (
        await request(app)
          .get('/api/v1/cart')
          .set('Authorization', `Bearer ${sellerOneAuth.accessToken}`)
      ).status,
    ).toBe(403);

    // Client cannot pass price_paise (unknown field rejected)
    const injectRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant1.id, quantity: 1, price_paise: 100 });
    expect(injectRes.status).toBe(400);

    // Invalid quantity / variant ID
    expect(
      (
        await request(app)
          .post('/api/v1/cart/items')
          .set('Authorization', `Bearer ${customerA.accessToken}`)
          .send({ variant_id: variant1.id, quantity: 0 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/v1/cart/items/abc')
          .set('Authorization', `Bearer ${customerA.accessToken}`)
          .send({ quantity: 2 })
      ).status,
    ).toBe(400);

    // Missing and hidden variants return 404
    for (const vId of [999_999, hiddenVariant.id]) {
      expect(
        (
          await request(app)
            .post('/api/v1/cart/items')
            .set('Authorization', `Bearer ${customerA.accessToken}`)
            .send({ variant_id: vId, quantity: 1 })
        ).status,
      ).toBe(404);
    }

    // Out-of-stock variant blocked (409)
    const oosRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: outOfStockVariant.id, quantity: 1 });
    expect(oosRes.status).toBe(409);
  });

  it('API-CART-02: supports multi-seller add, quantity updates, stock limit checks, user isolation, remove, and clear', async () => {
    const { app, customerA, customerB, shop1, shop2, variant1, variant2 } =
      await setupMarketplace();

    // Add 2 of variant1 (stock 3) from shop1
    const add1 = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant1.id, quantity: 2 });
    expect(add1.status).toBe(201);
    expect(add1.body.data.subtotal_paise).toBe(498_000);
    expect(add1.body.data.item_count).toBe(2);

    // Adding 2 more would exceed stock (2 + 2 > 3) -> blocked (409)
    const exceedRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant1.id, quantity: 2 });
    expect(exceedRes.status).toBe(409);

    // Adding 1 more reaches stock 3 -> allowed
    const addMore = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant1.id, quantity: 1 });
    expect(addMore.status).toBe(201);
    expect(addMore.body.data.item_count).toBe(3);

    // Add item from second seller (shop2)
    const add2 = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant2.id, quantity: 1 });
    expect(add2.status).toBe(201);
    expect(add2.body.data.seller_groups).toHaveLength(2);
    expect(
      add2.body.data.seller_groups.find((g: { shop_id: number }) => g.shop_id === shop1.id)
        .subtotal_paise,
    ).toBe(747_000);
    expect(
      add2.body.data.seller_groups.find((g: { shop_id: number }) => g.shop_id === shop2.id)
        .subtotal_paise,
    ).toBe(429_000);
    expect(add2.body.data.subtotal_paise).toBe(1_176_000);
    expect(add2.body.data.savings_paise).toBe((299_000 - 249_000) * 3 + (499_000 - 429_000));
    expect(add2.body.data.can_checkout).toBe(true);

    // PATCH exceeding stock is blocked (409)
    const patchExceed = await request(app)
      .patch(`/api/v1/cart/items/${variant1.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ quantity: 4 });
    expect(patchExceed.status).toBe(409);

    // PATCH down to 1 updates totals accurately
    const patchOk = await request(app)
      .patch(`/api/v1/cart/items/${variant1.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ quantity: 1 });
    expect(patchOk.status).toBe(200);
    expect(patchOk.body.data.subtotal_paise).toBe(249_000 + 429_000);
    expect(patchOk.body.data.item_count).toBe(2);

    // CustomerB is completely isolated
    const cartB = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerB.accessToken}`);
    expect(cartB.status).toBe(200);
    expect(cartB.body.data.items).toEqual([]);
    expect(
      (
        await request(app)
          .delete(`/api/v1/cart/items/${variant1.id}`)
          .set('Authorization', `Bearer ${customerB.accessToken}`)
      ).status,
    ).toBe(404);

    // Remove one item & clear cart
    const afterRemove = await request(app)
      .delete(`/api/v1/cart/items/${variant2.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(afterRemove.status).toBe(200);
    expect(afterRemove.body.data.items).toHaveLength(1);

    const afterClear = await request(app)
      .delete('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(afterClear.status).toBe(200);
    expect(afterClear.body.data.items).toEqual([]);
    expect(afterClear.body.data.subtotal_paise).toBe(0);
    expect(afterClear.body.data.can_checkout).toBe(false);
  });

  it('API-CART-03: reflects live price changes, stock drops, out-of-stock, hidden products, and suspended sellers immediately', async () => {
    const { app, repositories, customerA, seller2, product1, variant1, variant2 } =
      await setupMarketplace();

    // Add 3 of variant1 (₹2,490 each, stock 3) and 1 of variant2 (₹4,290, stock 5)
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant1.id, quantity: 3 });
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ variant_id: variant2.id, quantity: 1 });

    // 1) Seller updates price of product1 from ₹2,490 to ₹2,790
    await repositories.products.update(product1.id, { price_paise: 279_000 });
    const afterPriceChange = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(afterPriceChange.body.data.subtotal_paise).toBe(279_000 * 3 + 429_000);
    const v1AfterPrice = afterPriceChange.body.data.items.find(
      (i: { variant_id: number }) => i.variant_id === variant1.id,
    );
    expect(v1AfterPrice.unit_price_paise).toBe(279_000);
    expect(v1AfterPrice.line_total_paise).toBe(837_000);

    // 2) Stock drops from 3 to 2 (less than cart quantity 3) -> insufficient_stock & blocks checkout
    await repositories.product_variants.update(variant1.id, { stock: 2 });
    const afterStockDrop = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(afterStockDrop.body.data.has_issues).toBe(true);
    expect(afterStockDrop.body.data.can_checkout).toBe(false);
    const v1Insufficient = afterStockDrop.body.data.items.find(
      (i: { variant_id: number }) => i.variant_id === variant1.id,
    );
    expect(v1Insufficient.issue).toBe('insufficient_stock');
    expect(v1Insufficient.exceeds_stock).toBe(true);
    expect(v1Insufficient.current_stock).toBe(2);

    // 3) Variant2 drops to 0 stock -> out_of_stock & excluded from subtotal
    await repositories.product_variants.update(variant2.id, { stock: 0 });
    const afterOos = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const v2Oos = afterOos.body.data.items.find(
      (i: { variant_id: number }) => i.variant_id === variant2.id,
    );
    expect(v2Oos.issue).toBe('out_of_stock');
    expect(v2Oos.line_total_paise).toBeNull();
    expect(afterOos.body.data.subtotal_paise).toBe(279_000 * 3);

    // 4) Seller2 suspended -> seller_unavailable
    await repositories.sellers.update(seller2.id, { status: 'suspended' });
    const afterSuspend = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const v2Suspended = afterSuspend.body.data.items.find(
      (i: { variant_id: number }) => i.variant_id === variant2.id,
    );
    expect(v2Suspended.available).toBe(false);
    expect(v2Suspended.issue).toBe('seller_unavailable');

    // 5) Product1 hidden -> hidden; customer can fix cart by removing both unavailable items
    await repositories.products.update(product1.id, { status: 'hidden' });
    const afterHide = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const v1Hidden = afterHide.body.data.items.find(
      (i: { variant_id: number }) => i.variant_id === variant1.id,
    );
    expect(v1Hidden.available).toBe(false);
    expect(v1Hidden.issue).toBe('hidden');
    expect(afterHide.body.data.subtotal_paise).toBe(0);

    // Removing unavailable items succeeds
    expect(
      (
        await request(app)
          .delete(`/api/v1/cart/items/${variant1.id}`)
          .set('Authorization', `Bearer ${customerA.accessToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .delete(`/api/v1/cart/items/${variant2.id}`)
          .set('Authorization', `Bearer ${customerA.accessToken}`)
      ).status,
    ).toBe(200);
  });

  it('E2E-CART-01: runs full AccountApiClient cart flow including live price change, stock enforcement, and cleanup', async () => {
    const { fetchImpl, repositories, product1, variant1, variant2 } = await setupMarketplace();
    const api = new AccountApiClient({ fetchImpl });

    const session = await api.register({
      name: 'Kavya Desai',
      email: 'kavya-cart@example.com',
      password: 'Password123!',
    });

    expect((await api.getCart(session)).items).toEqual([]);

    const added1 = await api.addToCart(session, variant1.id, 2);
    expect(added1.subtotal_paise).toBe(498_000);

    // Exceed stock rejected
    await expect(api.addToCart(session, variant1.id, 2)).rejects.toThrow(/only 3 unit/i);

    const added2 = await api.addToCart(session, variant2.id, 1);
    expect(added2.seller_groups).toHaveLength(2);
    expect(added2.subtotal_paise).toBe(927_000);

    // Live price update reflected immediately on next read
    await repositories.products.update(product1.id, { price_paise: 229_000 });
    const refreshed = await api.getCart(session);
    expect(refreshed.subtotal_paise).toBe(229_000 * 2 + 429_000);

    const updated = await api.updateCartItem(session, variant1.id, 1);
    expect(updated.subtotal_paise).toBe(229_000 + 429_000);

    const removed = await api.removeFromCart(session, variant2.id);
    expect(removed.items).toHaveLength(1);

    const cleared = await api.clearCart(session);
    expect(cleared.items).toEqual([]);
  });
});
