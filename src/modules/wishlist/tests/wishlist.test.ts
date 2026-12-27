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
      tokenSecret: 'stage-17-wishlist-test-secret',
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
    email: 'buyera-wish@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const customerB = await authService.register({
    name: 'Bhavana Naik',
    email: 'buyerb-wish@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const sellerAuth = await authService.register({
    name: 'Meera Seller',
    email: 'seller-wish@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const tailorAuth = await authService.register({
    name: 'Rani Tailor',
    email: 'tailor-wish@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });

  const seller = await repositories.sellers.create({
    user_id: sellerAuth.user.id,
    legal_name: 'Meera Boutique LLP',
    gstin: '29ABCDE1234F1Z5',
    pan: 'ABCDE1234F',
    status: 'approved',
    commission_percent: 10,
  });
  const shop = await repositories.shops.create({
    seller_id: seller.id,
    name: 'Meera Thread Studio',
    city: 'Gokak',
    address: 'Main Market, Gokak',
    logo_url: null,
    active: true,
  });
  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Kurtis',
    slug: 'kurtis',
  });

  const activeProduct = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Ivory Silk Anarkali',
    description: 'Hand-finished festive Anarkali.',
    price_paise: 249_000,
    mrp_paise: 299_000,
    gst_percent: 5,
    stitching_available: true,
    status: 'active',
  });
  await repositories.product_variants.create({
    product_id: activeProduct.id,
    size: 'M',
    colour: 'Ivory',
    sku: 'WISH-ANARKALI-M',
    stock: 4,
  });
  await repositories.product_images.create({
    product_id: activeProduct.id,
    url: '/api/v1/media/ivory.jpg',
    position: 1,
  });

  const secondProduct = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Sage Cotton Kurti',
    description: 'Daily wear cotton kurti.',
    price_paise: 99_900,
    mrp_paise: 129_900,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });
  await repositories.product_variants.create({
    product_id: secondProduct.id,
    size: 'S',
    colour: 'Sage',
    sku: 'WISH-KURTI-S',
    stock: 0,
  });

  const hiddenProduct = await repositories.products.create({
    shop_id: shop.id,
    category_id: category.id,
    title: 'Draft Hidden Gown',
    description: 'Not published yet.',
    price_paise: 349_000,
    mrp_paise: 399_000,
    gst_percent: 18,
    stitching_available: false,
    status: 'hidden',
  });

  const pendingSeller = await repositories.sellers.create({
    user_id: tailorAuth.user.id,
    legal_name: 'Pending Shop',
    gstin: null,
    pan: null,
    status: 'pending',
    commission_percent: 10,
  });
  const pendingShop = await repositories.shops.create({
    seller_id: pendingSeller.id,
    name: 'Pending Boutique',
    city: 'Gokak',
    address: 'Lane 2',
    logo_url: null,
    active: false,
  });
  const unapprovedProduct = await repositories.products.create({
    shop_id: pendingShop.id,
    category_id: category.id,
    title: 'Unapproved Dress',
    description: 'Should not be addable.',
    price_paise: 199_000,
    mrp_paise: 249_000,
    gst_percent: 5,
    stitching_available: false,
    status: 'active',
  });

  return {
    app,
    repositories,
    customerA,
    customerB,
    sellerAuth,
    tailorAuth,
    seller,
    shop,
    activeProduct,
    secondProduct,
    hiddenProduct,
    unapprovedProduct,
    fetchImpl: createSupertestFetch(app),
  };
}

describe('Stage 17: Wishlist repository, API, and end-to-end flows (CUS-06, DB 4)', () => {
  it('UNIT-WISH-01: enforces atomic composite uniqueness on (user_id, product_id) and supports lookup/delete', async () => {
    const repos = createRepositories(loadConfig({ NODE_ENV: 'test' }));

    const first = await repos.wishlist_items.create({ user_id: 1, product_id: 10 });
    expect(await repos.wishlist_items.findByUserAndProduct(1, 10)).toEqual(first);
    expect(await repos.wishlist_items.findByUserId(1)).toHaveLength(1);

    // Same product for another user is allowed
    const otherUser = await repos.wishlist_items.create({ user_id: 2, product_id: 10 });
    expect(otherUser.id).not.toBe(first.id);

    // Sequential duplicate fails
    await expect(repos.wishlist_items.create({ user_id: 1, product_id: 10 })).rejects.toThrow(
      ConflictError,
    );

    // Update that collides with existing (user_id, product_id) fails
    const secondForUser1 = await repos.wishlist_items.create({ user_id: 1, product_id: 20 });
    await expect(
      repos.wishlist_items.update(secondForUser1.id, { product_id: 10 }),
    ).rejects.toThrow(ConflictError);

    // Update on non-existent id returns null
    expect(await repos.wishlist_items.update(999_999, { product_id: 30 })).toBeNull();

    // Concurrent duplicate add allows exactly one winner
    const [resA, resB] = await Promise.allSettled([
      repos.wishlist_items.create({ user_id: 3, product_id: 50 }),
      repos.wishlist_items.create({ user_id: 3, product_id: 50 }),
    ]);
    expect([resA.status, resB.status].sort()).toEqual(['fulfilled', 'rejected']);

    // Delete works
    expect(await repos.wishlist_items.delete(first.id)).toBe(true);
    expect(await repos.wishlist_items.delete(first.id)).toBe(false);
    expect(await repos.wishlist_items.findByUserAndProduct(1, 10)).toBeNull();
  });

  it('API-WISH-01: enforces customer authentication, role guards, input validation, and public product visibility', async () => {
    const { app, customerA, sellerAuth, tailorAuth, hiddenProduct, unapprovedProduct } =
      await setupMarketplace();

    // Guest blocked
    expect((await request(app).get('/api/v1/wishlist')).status).toBe(401);
    expect((await request(app).post('/api/v1/wishlist').send({ product_id: 1 })).status).toBe(401);
    expect((await request(app).delete('/api/v1/wishlist/1')).status).toBe(401);

    // Non-customer roles blocked
    expect(
      (
        await request(app)
          .get('/api/v1/wishlist')
          .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/wishlist')
          .set('Authorization', `Bearer ${tailorAuth.accessToken}`)
      ).status,
    ).toBe(403);

    // Invalid IDs
    expect(
      (
        await request(app)
          .post('/api/v1/wishlist')
          .set('Authorization', `Bearer ${customerA.accessToken}`)
          .send({ product_id: -5 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .delete('/api/v1/wishlist/abc')
          .set('Authorization', `Bearer ${customerA.accessToken}`)
      ).status,
    ).toBe(400);

    // Missing, hidden, and unapproved-seller products cannot be added (404 to prevent probing)
    for (const productId of [999_999, hiddenProduct.id, unapprovedProduct.id]) {
      const res = await request(app)
        .post('/api/v1/wishlist')
        .set('Authorization', `Bearer ${customerA.accessToken}`)
        .send({ product_id: productId });
      expect(res.status).toBe(404);
    }
  });

  it('API-WISH-02: supports add, list, remove, blocks duplicates (sequential & concurrent), isolates users, and omits private fields', async () => {
    const { app, customerA, customerB, activeProduct, secondProduct } = await setupMarketplace();

    // Add first product
    const addRes = await request(app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ product_id: activeProduct.id });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data).toMatchObject({
      product_id: activeProduct.id,
      available: true,
      unavailable_reason: null,
      in_stock: true,
      title: 'Ivory Silk Anarkali',
      shop_name: 'Meera Thread Studio',
      price_paise: 249_000,
      mrp_paise: 299_000,
      primary_image_url: '/api/v1/media/ivory.jpg',
      stitching_available: true,
    });

    // No private fields leaked
    const serialized = JSON.stringify(addRes.body.data);
    expect(serialized).not.toContain('gstin');
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('9876511003');
    expect(serialized).not.toContain('ABCDE1234F');

    // Duplicate add blocked (409)
    const dupRes = await request(app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ product_id: activeProduct.id });
    expect(dupRes.status).toBe(409);

    // Concurrent duplicate add allows exactly one 201 and one 409
    const [concA, concB] = await Promise.all([
      request(app)
        .post('/api/v1/wishlist')
        .set('Authorization', `Bearer ${customerA.accessToken}`)
        .send({ product_id: secondProduct.id }),
      request(app)
        .post('/api/v1/wishlist')
        .set('Authorization', `Bearer ${customerA.accessToken}`)
        .send({ product_id: secondProduct.id }),
    ]);
    expect([concA.status, concB.status].sort()).toEqual([201, 409]);

    // List contains 2 unique entries (including out-of-stock active item)
    const listA = await request(app)
      .get('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data).toHaveLength(2);
    const sageItem = listA.body.data.find(
      (i: { product_id: number }) => i.product_id === secondProduct.id,
    );
    expect(sageItem.available).toBe(true);
    expect(sageItem.in_stock).toBe(false);

    // Cross-user isolation: customerB cannot see or delete customerA's wishlist
    const listB = await request(app)
      .get('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerB.accessToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toEqual([]);

    const delByB = await request(app)
      .delete(`/api/v1/wishlist/${activeProduct.id}`)
      .set('Authorization', `Bearer ${customerB.accessToken}`);
    expect(delByB.status).toBe(404);

    // CustomerA removes item; removing again returns 404
    const delRes = await request(app)
      .delete(`/api/v1/wishlist/${activeProduct.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ removed: true, product_id: activeProduct.id });

    const delAgain = await request(app)
      .delete(`/api/v1/wishlist/${activeProduct.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(delAgain.status).toBe(404);
  });

  it('API-WISH-03: marks hidden, suspended-seller, and removed products as unavailable and allows removing them', async () => {
    const { app, repositories, customerA, seller, activeProduct, secondProduct } =
      await setupMarketplace();

    // Save two active products
    await request(app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ product_id: activeProduct.id });
    await request(app)
      .post('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ product_id: secondProduct.id });

    // 1) Seller hides activeProduct
    await repositories.products.update(activeProduct.id, { status: 'hidden' });
    const afterHide = await request(app)
      .get('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const hiddenEntry = afterHide.body.data.find(
      (i: { product_id: number }) => i.product_id === activeProduct.id,
    );
    expect(hiddenEntry.available).toBe(false);
    expect(hiddenEntry.unavailable_reason).toBe('hidden');
    expect(hiddenEntry.in_stock).toBe(false);

    // 2) Admin suspends seller -> secondProduct becomes seller_unavailable
    await repositories.sellers.update(seller.id, { status: 'suspended' });
    const afterSuspend = await request(app)
      .get('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const sellerEntry = afterSuspend.body.data.find(
      (i: { product_id: number }) => i.product_id === secondProduct.id,
    );
    expect(sellerEntry.available).toBe(false);
    expect(sellerEntry.unavailable_reason).toBe('seller_unavailable');

    // 3) Simulate a hard-deleted product row directly in wishlist_items -> unavailable_reason: 'removed'
    await repositories.wishlist_items.create({
      user_id: customerA.user.id,
      product_id: 987_654,
    });
    const afterRemove = await request(app)
      .get('/api/v1/wishlist')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    const removedEntry = afterRemove.body.data.find(
      (i: { product_id: number }) => i.product_id === 987_654,
    );
    expect(removedEntry).toMatchObject({
      product_id: 987_654,
      available: false,
      unavailable_reason: 'removed',
      in_stock: false,
      title: 'Unavailable product',
      shop_name: null,
      price_paise: null,
    });

    // Customer can remove unavailable/removed items cleanly
    const cleanRemoved = await request(app)
      .delete('/api/v1/wishlist/987654')
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(cleanRemoved.status).toBe(200);
    const cleanHidden = await request(app)
      .delete(`/api/v1/wishlist/${activeProduct.id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(cleanHidden.status).toBe(200);
  });

  it('E2E-WISH-01: runs complete AccountApiClient wishlist workflow (add, duplicate error, unavailable, remove)', async () => {
    const { fetchImpl, repositories, activeProduct } = await setupMarketplace();
    const api = new AccountApiClient({ fetchImpl });

    const session = await api.register({
      name: 'Divya Joshi',
      email: 'divya-wish@example.com',
      password: 'Password123!',
    });

    expect(await api.listWishlist(session)).toEqual([]);

    const added = await api.addToWishlist(session, activeProduct.id);
    expect(added.product_id).toBe(activeProduct.id);
    expect(added.available).toBe(true);

    await expect(api.addToWishlist(session, activeProduct.id)).rejects.toThrow(/already/i);

    await repositories.products.update(activeProduct.id, { status: 'hidden' });
    const listAfterHide = await api.listWishlist(session);
    expect(listAfterHide).toHaveLength(1);
    expect(listAfterHide[0].available).toBe(false);
    expect(listAfterHide[0].unavailable_reason).toBe('hidden');

    await api.removeFromWishlist(session, activeProduct.id);
    expect(await api.listWishlist(session)).toEqual([]);
  });
});
