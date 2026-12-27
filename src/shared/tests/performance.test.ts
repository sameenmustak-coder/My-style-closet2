import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getResizedImageDimensions,
  RECOMMENDED_IMAGE_MAX_WIDTH_PX,
} from '../../../mobile/src/api/client.ts';
import { createApp } from '../../app.ts';
import { pickAuthRepositories } from '../../modules/auth/repository/auth.repository.ts';
import { AuthService } from '../../modules/auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../modules/auth/service/otp.provider.ts';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../modules/catalogue/schema/search.schema.ts';
import {
  createPgClient,
  createPostgresRepositoriesWithClient,
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
} from '../index.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx]!;
}

async function setupPerfEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-perf-test-'));
  tempDirs.push(storageDir);
  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '5000' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-37-perf-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ config, repositories, authService, imageStorage });

  // Seed seller, shop, category, and 45 products across 3 pages
  const sellerAuth = await authService.register({
    name: 'Perf Silks',
    email: 'seller.perf@mystylecloset.test',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const [sellerRec] = await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id);
  await repositories.sellers.update(sellerRec!.id, {
    legal_name: 'Perf Silks',
    status: 'approved',
    commission_percent: 10,
  });
  const shop = await repositories.shops.create({
    seller_id: sellerRec!.id,
    name: 'Perf Silks',
    city: 'Gokak',
    address: 'Main Road',
    logo_url: null,
    active: true,
  });
  const category = await repositories.categories.create({
    parent_id: null,
    name: 'Sarees',
    slug: 'sarees',
  });

  let firstVariantId = 0;
  for (let i = 1; i <= 45; i += 1) {
    const product = await repositories.products.create({
      shop_id: shop.id,
      category_id: category.id,
      title: `Festive Silk Saree #${i}`,
      description: `Handwoven silk saree edition ${i}`,
      price_paise: 150_000 + i * 1000,
      mrp_paise: 200_000 + i * 1000,
      gst_percent: 5,
      stitching_available: i % 2 === 0,
      status: 'active',
    });
    const variant = await repositories.product_variants.create({
      product_id: product.id,
      size: 'Free',
      colour: i % 2 === 0 ? 'Maroon' : 'Gold',
      sku: `PERF-SAR-${i}`,
      stock: 500,
    });
    if (i === 1) {
      firstVariantId = variant.id;
    }
  }

  const buyer = await authService.register({
    name: 'Load Tester',
    email: 'buyer.perf@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const addrRes = await request(app)
    .post('/api/v1/customer/addresses')
    .set('Authorization', `Bearer ${buyer.accessToken}`)
    .send({
      label: 'Home',
      line1: '100 Load Ave',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
      is_default: true,
    })
    .expect(201);

  return {
    app,
    buyerToken: buyer.accessToken,
    addressId: addrRes.body.data.id as number,
    firstVariantId,
  };
}

describe('Stage 37: Performance budgets, caching, image optimization & load tests (TECH 4)', () => {
  it('PERF-CACHE-01: sets Cache-Control headers on public catalogue endpoints and no-store on private routes', async () => {
    const { app, buyerToken } = await setupPerfEnv();

    const homeRes = await request(app).get('/api/v1/home').expect(200);
    expect(homeRes.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=120');

    const catRes = await request(app).get('/api/v1/categories').expect(200);
    expect(catRes.headers['cache-control']).toBe('public, max-age=300, stale-while-revalidate=600');

    const searchRes = await request(app).get('/api/v1/products/search?q=Saree').expect(200);
    expect(searchRes.headers['cache-control']).toBe(
      'public, max-age=30, stale-while-revalidate=60',
    );

    const privRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(privRes.headers['cache-control']).toBe('no-store');
  });

  it('PERF-PAG-01: enforces default page size of 20 and rejects oversized limits above MAX_PAGE_SIZE', async () => {
    const { app } = await setupPerfEnv();
    expect(DEFAULT_PAGE_SIZE).toBe(20);
    expect(MAX_PAGE_SIZE).toBe(100);

    const page1 = await request(app).get('/api/v1/products/search?q=Saree&page=1').expect(200);
    expect(page1.body.data).toHaveLength(20);
    expect(page1.body.meta.total).toBe(45);
    expect(page1.body.meta.limit).toBe(20);

    const page3 = await request(app).get('/api/v1/products/search?q=Saree&page=3').expect(200);
    expect(page3.body.data).toHaveLength(5);

    await request(app).get('/api/v1/products/search?limit=500').expect(400);
  });

  it('PERF-IMG-01: computes aspect-preserving 1080px max-width resize dimensions for phone uploads', () => {
    expect(RECOMMENDED_IMAGE_MAX_WIDTH_PX).toBe(1080);
    expect(getResizedImageDimensions(4000, 3000)).toEqual({ width: 1080, height: 810 });
    expect(getResizedImageDimensions(2160, 2880)).toEqual({ width: 1080, height: 1440 });
    expect(getResizedImageDimensions(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('PERF-LOAD-01: meets latency budgets under concurrent load for browse, search, and checkout', async () => {
    const { app, buyerToken, addressId, firstVariantId } = await setupPerfEnv();
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as import('node:net').AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const runBatch = async (count: number, fn: () => Promise<void>) => {
        const durations: number[] = [];
        await Promise.all(
          Array.from({ length: count }, async () => {
            const t0 = performance.now();
            await fn();
            durations.push(performance.now() - t0);
          }),
        );
        durations.sort((a, b) => a - b);
        return {
          p50: Number(percentile(durations, 50).toFixed(2)),
          p95: Number(percentile(durations, 95).toFixed(2)),
          p99: Number(percentile(durations, 99).toFixed(2)),
        };
      };

      const browseStats = await runBatch(30, async () => {
        const res = await fetch(`${baseUrl}/api/v1/home`);
        expect(res.status).toBe(200);
        await res.arrayBuffer();
      });
      const searchStats = await runBatch(30, async () => {
        const res = await fetch(`${baseUrl}/api/v1/products/search?q=Saree&page=1&limit=20`);
        expect(res.status).toBe(200);
        await res.arrayBuffer();
      });

      const checkoutDurations: number[] = [];
      for (let i = 0; i < 15; i += 1) {
        const t0 = performance.now();
        const cartRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${buyerToken}`,
          },
          body: JSON.stringify({ variant_id: firstVariantId, quantity: 1 }),
        });
        expect(cartRes.status).toBe(201);
        await cartRes.arrayBuffer();

        const orderRes = await fetch(`${baseUrl}/api/v1/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${buyerToken}`,
          },
          body: JSON.stringify({ address_id: addressId }),
        });
        expect(orderRes.status).toBe(201);
        await orderRes.arrayBuffer();
        checkoutDurations.push(performance.now() - t0);
      }
      checkoutDurations.sort((a, b) => a - b);
      const checkoutStats = {
        p50: Number(percentile(checkoutDurations, 50).toFixed(2)),
        p95: Number(percentile(checkoutDurations, 95).toFixed(2)),
        p99: Number(percentile(checkoutDurations, 99).toFixed(2)),
      };

      // Budgets: browse/search p95 < 200ms, checkout p95 < 300ms (0% error rate)
      console.info('PERF-LOAD-01', JSON.stringify({ browseStats, searchStats, checkoutStats }));
      expect(browseStats.p95).toBeLessThan(200);
      expect(searchStats.p95).toBeLessThan(200);
      expect(checkoutStats.p95).toBeLessThan(300);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it('PERF-NPLUS1-01: batched catalogue and admin queries remain bounded instead of scaling N+1 with product/category counts', async () => {
    const rawPg = createPgClient();
    let queryCount = 0;
    const countedPg = {
      query: async (sql: string, params?: unknown[]) => {
        queryCount += 1;
        return rawPg.query(sql, params);
      },
      exec: (sql: string) => rawPg.exec(sql),
      transaction: <T>(fn: () => Promise<T>) => rawPg.transaction(fn),
      ensureReady: (cb?: (executor: any) => Promise<void>) => rawPg.ensureReady(cb),
      close: () => rawPg.close(),
    };

    const {
      repositories: repos,
      migrate,
      close,
    } = createPostgresRepositoriesWithClient({
      client: countedPg as any,
    });
    try {
      await migrate();
      const config = loadConfig({
        NODE_ENV: 'test',
        RATE_LIMIT_MAX: '5000',
        STORAGE_MODE: 'postgresql',
      });
      const authService = new AuthService({
        repos: pickAuthRepositories(repos),
        otpProvider: new FakeOtpProvider(),
        config: {
          tokenSecret: 'nplus1-regression-secret',
          accessTokenTtlSeconds: 900,
          refreshTokenTtlSeconds: 604_800,
          otpTtlSeconds: 300,
          otpMaxAttempts: 3,
          loginMaxAttempts: 5,
          loginLockoutMs: 900_000,
        },
      });
      const app = createApp({ config, repositories: repos, authService });

      const buyer = await authService.register({
        name: 'Buyer',
        email: 'buyer.nplus1@mystylecloset.test',
        password: 'Password123!',
        role: 'customer',
      });
      const buyerUser = (await repos.users.findById(buyer.user.id))!;
      await repos.users.create({
        role: 'admin',
        name: 'Admin',
        phone: null,
        email: 'admin.nplus1@mystylecloset.test',
        password_hash: buyerUser.password_hash,
        status: 'active',
      });
      const adminTok = (
        await authService.loginWithPassword({
          email: 'admin.nplus1@mystylecloset.test',
          password: 'Password123!',
        })
      ).accessToken;

      const sellerAuth = await authService.register({
        name: 'Seller Batch',
        email: 'seller.nplus1@mystylecloset.test',
        password: 'Password123!',
        role: 'seller',
      });
      const [seller] = await repos.sellers.findWhere((s) => s.user_id === sellerAuth.user.id);
      await repos.sellers.update(seller!.id, { status: 'approved', commission_percent: 10 });
      const shop = await repos.shops.create({
        seller_id: seller!.id,
        name: 'Batch Boutique',
        city: 'Gokak',
        address: 'Main Rd',
        logo_url: null,
        active: true,
      });

      const categories = [];
      for (let i = 1; i <= 10; i += 1) {
        categories.push(
          await repos.categories.create({ parent_id: null, name: `Cat ${i}`, slug: `cat-${i}` }),
        );
      }

      for (let i = 1; i <= 20; i += 1) {
        const p = await repos.products.create({
          shop_id: shop.id,
          category_id: categories[0]!.id,
          title: `Batched Dress ${i}`,
          description: 'Silk',
          price_paise: 100_000,
          mrp_paise: 120_000,
          gst_percent: 5,
          stitching_available: false,
          status: 'active',
        });
        await repos.product_variants.create({
          product_id: p.id,
          size: 'M',
          colour: 'Wine',
          sku: `BATCH-${i}`,
          stock: 10,
        });
        await repos.product_images.create({
          product_id: p.id,
          url: `/api/v1/media/batch-${i}.jpg`,
          position: 1,
        });
      }

      queryCount = 0;
      const pubRes = await request(app).get('/api/v1/products').expect(200);
      expect(pubRes.body.data).toHaveLength(20);
      expect(queryCount).toBeLessThanOrEqual(8);

      queryCount = 0;
      const sellerRes = await request(app)
        .get('/api/v1/seller/products')
        .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
        .expect(200);
      expect(sellerRes.body.data).toHaveLength(20);
      expect(queryCount).toBeLessThanOrEqual(10);

      queryCount = 0;
      await request(app)
        .get('/api/v1/admin/commission')
        .set('Authorization', `Bearer ${adminTok}`)
        .expect(200);
      expect(queryCount).toBeLessThanOrEqual(8);

      queryCount = 0;
      await request(app)
        .get('/api/v1/admin/overview')
        .set('Authorization', `Bearer ${adminTok}`)
        .expect(200);
      expect(queryCount).toBeLessThanOrEqual(22);

      queryCount = 0;
      await request(app)
        .get('/api/v1/dashboard/seller')
        .set('Authorization', `Bearer ${sellerAuth.accessToken}`)
        .expect(200);
      expect(queryCount).toBeLessThanOrEqual(12);

      for (let i = 1; i <= 10; i += 1) {
        const tUser = await repos.users.create({
          role: 'tailor',
          name: `Tailor ${i}`,
          phone: null,
          email: `tailor${i}.nplus1@mystylecloset.test`,
          password_hash: buyerUser.password_hash,
          status: 'active',
        });
        const tailor = await repos.tailors.create({
          user_id: tUser.id,
          service_area: 'Gokak',
          turnaround_days: 5,
          rating_avg: 4.5,
          status: 'approved',
        });
        await repos.tailor_services.create({
          tailor_id: tailor.id,
          garment_type: 'Blouse',
          base_price_paise: 50_000,
        });
      }

      queryCount = 0;
      const tailorsRes = await request(app).get('/api/v1/tailors').expect(200);
      expect(tailorsRes.body.data).toHaveLength(10);
      expect(queryCount).toBeLessThanOrEqual(6);

      queryCount = 0;
      const adminTailorsRes = await request(app)
        .get('/api/v1/admin/tailors')
        .set('Authorization', `Bearer ${adminTok}`)
        .expect(200);
      expect(adminTailorsRes.body.data).toHaveLength(10);
      expect(queryCount).toBeLessThanOrEqual(8);
    } finally {
      await close();
    }
  }, 15_000);
});
