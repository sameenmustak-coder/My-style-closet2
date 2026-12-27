import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createInMemoryRepositories, ValidationError } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { hashPassword } from '../../auth/service/crypto.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickSellerRepositories } from '../../sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../sellers/service/notification.hook.ts';
import { SellerService } from '../../sellers/service/seller.service.ts';
import { DEFAULT_PAGE_SIZE, validateProductSearchQuery } from '../schema/search.schema.ts';

async function setupSearchTestApp() {
  const repos = createInMemoryRepositories();
  const sellerService = new SellerService({
    repos: pickSellerRepositories(repos),
    notificationHook: new RepositoryNotificationHook(repos.notifications),
  });
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-search-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService, sellerService });

  await repos.users.create({
    role: 'admin',
    name: 'Platform Admin',
    phone: '9000000030',
    email: 'admin-srch@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin-srch@example.com',
    password: 'AdminPass123!',
  });
  const adminToken = adminLogin.body.data.accessToken as string;

  const createCategory = async (name: string, slug: string, parent_id: number | null = null) => {
    const res = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name, slug, parent_id });
    return res.body.data.id as number;
  };

  const createSeller = async (opts: {
    name: string;
    phone: string;
    shopName: string;
    approve: boolean;
  }) => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: opts.name,
      email: `seller-srch-${opts.phone}@example.com`,
      password: 'Password123!',
      role: 'seller',
    });
    const token = reg.body.data.accessToken as string;
    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({
        legal_name: `${opts.shopName} LLP`,
        shop_name: opts.shopName,
        city: 'Gokak',
        address: 'Main Bazaar, Gokak',
      });
    const sellerId = onboard.body.data.seller.id as number;
    const shopId = onboard.body.data.shops[0].id as number;
    if (opts.approve) {
      await request(app)
        .post(`/api/v1/admin/sellers/${sellerId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);
    }
    return { token, sellerId, shopId };
  };

  const createProduct = async (
    token: string,
    payload: {
      shop_id: number;
      category_id: number;
      title: string;
      description: string;
      price_paise: number;
      mrp_paise: number;
      stitching_available?: boolean;
      status?: 'draft' | 'active' | 'hidden';
      variants?: Array<{ size: string; colour: string; sku: string; stock: number }>;
    },
  ) => {
    const res = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${token}`)
      .send(payload);
    return res.body.data.id as number;
  };

  return { app, repos, adminToken, createCategory, createSeller, createProduct };
}

describe('Product search, filter, sort, and pagination (Stage 12 — CUS-03, CUS-04, DB 11)', () => {
  it('UNIT-SRCH-01: validates query defaults, bounds, price range, sort, booleans, and rejects unknown keys', () => {
    expect(validateProductSearchQuery({})).toEqual({
      q: undefined,
      category_id: undefined,
      min_price_paise: undefined,
      max_price_paise: undefined,
      size: undefined,
      colour: undefined,
      seller_id: undefined,
      shop_id: undefined,
      stitching_available: undefined,
      sort: 'newest',
      page: 1,
      limit: DEFAULT_PAGE_SIZE,
    });

    expect(
      validateProductSearchQuery({
        q: '  Silk  ',
        category_id: '2',
        min_price_paise: '0',
        max_price_paise: '500000',
        size: ' M ',
        colour: ' Burgundy ',
        seller_id: '3',
        shop_id: '4',
        stitching_available: 'TRUE',
        sort: 'price_asc',
        page: '2',
        limit: '10',
      }),
    ).toEqual({
      q: 'Silk',
      category_id: 2,
      min_price_paise: 0,
      max_price_paise: 500000,
      size: 'M',
      colour: 'Burgundy',
      seller_id: 3,
      shop_id: 4,
      stitching_available: true,
      sort: 'price_asc',
      page: 2,
      limit: 10,
    });

    expect(validateProductSearchQuery({ q: '   ', stitching_available: 'false' })).toMatchObject({
      q: undefined,
      stitching_available: false,
    });

    expect(() => validateProductSearchQuery({ foo: 'bar' })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ q: ['a', 'b'] })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ q: 'a'.repeat(101) })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ category_id: '0' })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ min_price_paise: '-5' })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ max_price_paise: '12.5' })).toThrow(ValidationError);
    expect(() =>
      validateProductSearchQuery({ min_price_paise: '50000', max_price_paise: '10000' }),
    ).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ stitching_available: 'yes' })).toThrow(
      ValidationError,
    );
    expect(() => validateProductSearchQuery({ sort: 'popular' })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ page: '0' })).toThrow(ValidationError);
    expect(() => validateProductSearchQuery({ limit: '101' })).toThrow(ValidationError);
  });

  it('API-SRCH-01: returns only approved sellers active in-stock products and matches size+colour on the same variant', async () => {
    const { app, adminToken, createCategory, createSeller, createProduct } =
      await setupSearchTestApp();
    const catId = await createCategory('Kurtis', 'kurtis');
    const approved = await createSeller({
      name: 'Approved Shop',
      phone: '9876543001',
      shopName: 'Approved Boutique',
      approve: true,
    });
    const toSuspend = await createSeller({
      name: 'Later Suspended',
      phone: '9876543002',
      shopName: 'Suspend Boutique',
      approve: true,
    });

    // Valid in-stock product with M/Red (stock 0) and L/Blue (stock 5)
    const liveId = await createProduct(approved.token, {
      shop_id: approved.shopId,
      category_id: catId,
      title: 'Combo Kurti',
      description: 'Tests same-variant matching',
      price_paise: 120_000,
      mrp_paise: 150_000,
      variants: [
        { size: 'M', colour: 'Red', sku: 'CMB-M-RED', stock: 0 },
        { size: 'L', colour: 'Blue', sku: 'CMB-L-BLU', stock: 5 },
      ],
    });
    // Out-of-stock product (all variants 0)
    await createProduct(approved.token, {
      shop_id: approved.shopId,
      category_id: catId,
      title: 'Sold Out Kurti',
      description: 'No stock left',
      price_paise: 100_000,
      mrp_paise: 120_000,
      variants: [{ size: 'M', colour: 'Ivory', sku: 'OUT-M-IVR', stock: 0 }],
    });
    // Product with no variants
    await createProduct(approved.token, {
      shop_id: approved.shopId,
      category_id: catId,
      title: 'No Variant Kurti',
      description: 'No variants configured',
      price_paise: 100_000,
      mrp_paise: 120_000,
    });
    // Hidden & draft products
    await createProduct(approved.token, {
      shop_id: approved.shopId,
      category_id: catId,
      title: 'Hidden Kurti',
      description: 'Hidden',
      price_paise: 100_000,
      mrp_paise: 120_000,
      status: 'hidden',
      variants: [{ size: 'M', colour: 'Sage', sku: 'HID-M-SAG', stock: 4 }],
    });
    await createProduct(approved.token, {
      shop_id: approved.shopId,
      category_id: catId,
      title: 'Draft Kurti',
      description: 'Draft',
      price_paise: 100_000,
      mrp_paise: 120_000,
      status: 'draft',
      variants: [{ size: 'M', colour: 'Sage', sku: 'DRF-M-SAG', stock: 4 }],
    });
    // Product from seller that gets suspended
    await createProduct(toSuspend.token, {
      shop_id: toSuspend.shopId,
      category_id: catId,
      title: 'Suspended Seller Kurti',
      description: 'Will be hidden after suspension',
      price_paise: 100_000,
      mrp_paise: 120_000,
      variants: [{ size: 'M', colour: 'Black', sku: 'SUS-M-BLK', stock: 10 }],
    });
    await request(app)
      .post(`/api/v1/admin/sellers/${toSuspend.sellerId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Policy violation' });

    const all = await request(app).get('/api/v1/products/search');
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(1);
    expect(all.body.data[0].id).toBe(liveId);

    // M/Red is out of stock -> excluded
    expect(
      (await request(app).get('/api/v1/products/search?size=M&colour=Red')).body.data,
    ).toHaveLength(0);
    // M/Blue does not exist on the same variant -> excluded
    expect(
      (await request(app).get('/api/v1/products/search?size=M&colour=Blue')).body.data,
    ).toHaveLength(0);
    // L/Blue is in stock -> included
    expect(
      (await request(app).get('/api/v1/products/search?size=l&colour=blue')).body.data,
    ).toHaveLength(1);
  });

  it('API-SRCH-02: filters by keyword, category tree, price range, size, colour, seller, shop, stitching flag, and combinations', async () => {
    const { app, createCategory, createSeller, createProduct } = await setupSearchTestApp();
    const ethnicId = await createCategory('Ethnic Wear', 'ethnic-wear');
    const sareesId = await createCategory('Sarees', 'sarees', ethnicId);
    const westernId = await createCategory('Western Wear', 'western-wear');

    const sellerA = await createSeller({
      name: 'Seller A',
      phone: '9876543010',
      shopName: 'Studio A',
      approve: true,
    });
    const sellerB = await createSeller({
      name: 'Seller B',
      phone: '9876543011',
      shopName: 'Studio B',
      approve: true,
    });

    const sareeId = await createProduct(sellerA.token, {
      shop_id: sellerA.shopId,
      category_id: sareesId,
      title: 'Kanjeevaram Silk Saree',
      description: 'Zari border festive drape',
      price_paise: 350_000,
      mrp_paise: 450_000,
      stitching_available: true,
      variants: [{ size: 'Free', colour: 'Burgundy', sku: 'KAN-BUR-F', stock: 3 }],
    });
    const gownId = await createProduct(sellerB.token, {
      shop_id: sellerB.shopId,
      category_id: westernId,
      title: 'Pleated Evening Gown',
      description: 'Flowy satin party wear',
      price_paise: 220_000,
      mrp_paise: 280_000,
      stitching_available: false,
      variants: [{ size: 'M', colour: 'Navy', sku: 'GWN-NAV-M', stock: 6 }],
    });

    // Keyword in description
    expect((await request(app).get('/api/v1/products/search?q=zari')).body.data[0].id).toBe(
      sareeId,
    );

    // Parent category matches child category product
    const byParent = await request(app).get(`/api/v1/products/search?category_id=${ethnicId}`);
    expect(byParent.body.data).toHaveLength(1);
    expect(byParent.body.data[0].id).toBe(sareeId);

    // Price range
    const priceRes = await request(app).get(
      '/api/v1/products/search?min_price_paise=200000&max_price_paise=250000',
    );
    expect(priceRes.body.data).toHaveLength(1);
    expect(priceRes.body.data[0].id).toBe(gownId);

    // Seller & shop
    expect(
      (await request(app).get(`/api/v1/products/search?seller_id=${sellerA.sellerId}`)).body.data[0]
        .id,
    ).toBe(sareeId);
    expect(
      (await request(app).get(`/api/v1/products/search?shop_id=${sellerB.shopId}`)).body.data[0].id,
    ).toBe(gownId);

    // Stitching flag
    expect(
      (await request(app).get('/api/v1/products/search?stitching_available=true')).body.data[0].id,
    ).toBe(sareeId);
    expect(
      (await request(app).get('/api/v1/products/search?stitching_available=false')).body.data[0].id,
    ).toBe(gownId);

    // Combined filters
    const combo = await request(app).get(
      `/api/v1/products/search?q=silk&category_id=${ethnicId}&min_price_paise=300000&colour=burgundy&size=free&seller_id=${sellerA.sellerId}&stitching_available=true`,
    );
    expect(combo.status).toBe(200);
    expect(combo.body.data).toHaveLength(1);
    expect(combo.body.data[0].id).toBe(sareeId);
  });

  it('API-SRCH-03: handles special regex/SQL/HTML characters in keywords safely and returns clean empty pages', async () => {
    const { app, createCategory, createSeller, createProduct } = await setupSearchTestApp();
    const catId = await createCategory('Special', 'special');
    const seller = await createSeller({
      name: 'Safe Shop',
      phone: '9876543020',
      shopName: 'Safe Boutique',
      approve: true,
    });
    const specialId = await createProduct(seller.token, {
      shop_id: seller.shopId,
      category_id: catId,
      title: 'Festive Combo (50% Off) [Limited+Edition]',
      description: 'Includes scarf & belt $99 value',
      price_paise: 150_000,
      mrp_paise: 300_000,
      variants: [{ size: 'M', colour: 'Ivory', sku: 'SPC-IVR-M', stock: 5 }],
    });

    const literalMatch = await request(app)
      .get('/api/v1/products/search')
      .query({ q: '(50% Off) [Limited+Edition]' });
    expect(literalMatch.status).toBe(200);
    expect(literalMatch.body.data).toHaveLength(1);
    expect(literalMatch.body.data[0].id).toBe(specialId);

    for (const tricky of ['.*+?^${}()|[]\\', "' OR 1=1 --", '<script>alert(1)</script>']) {
      const res = await request(app).get('/api/v1/products/search').query({ q: tricky });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toEqual({
        page: 1,
        limit: DEFAULT_PAGE_SIZE,
        total: 0,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      });
    }
  });

  it('API-SRCH-04: sorts properly and paginates 20 per page including last page and beyond-last page', async () => {
    const { app, createCategory, createSeller, createProduct } = await setupSearchTestApp();
    const catId = await createCategory('Dresses', 'dresses');
    const seller = await createSeller({
      name: 'Big Shop',
      phone: '9876543030',
      shopName: 'Big Boutique',
      approve: true,
    });

    // Seed 25 active in-stock products
    for (let i = 1; i <= 25; i += 1) {
      const label = String(i).padStart(2, '0');
      await createProduct(seller.token, {
        shop_id: seller.shopId,
        category_id: catId,
        title: `Dress ${label}`,
        description: `Catalog item ${label}`,
        price_paise: 100_000 + i * 1_000,
        mrp_paise: 200_000,
        variants: [{ size: 'M', colour: 'Sage', sku: `DRS-${label}`, stock: 2 }],
      });
    }

    // Default page 1 (20 per page)
    const page1 = await request(app).get('/api/v1/products/search');
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(20);
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 20,
      total: 25,
      totalPages: 2,
      hasNext: true,
      hasPrev: false,
    });

    // Last page 2 (remaining 5)
    const page2 = await request(app).get('/api/v1/products/search?page=2&sort=price_asc');
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(5);
    expect(page2.body.data[0].title).toBe('Dress 21');
    expect(page2.body.meta).toEqual({
      page: 2,
      limit: 20,
      total: 25,
      totalPages: 2,
      hasNext: false,
      hasPrev: true,
    });

    // Beyond last page -> empty array
    const page3 = await request(app).get('/api/v1/products/search?page=3');
    expect(page3.status).toBe(200);
    expect(page3.body.data).toEqual([]);
    expect(page3.body.meta).toEqual({
      page: 3,
      limit: 20,
      total: 25,
      totalPages: 2,
      hasNext: false,
      hasPrev: true,
    });

    // Descending price & ascending title
    const desc = await request(app).get('/api/v1/products/search?sort=price_desc&limit=2');
    expect(desc.body.data.map((p: { title: string }) => p.title)).toEqual(['Dress 25', 'Dress 24']);

    const alpha = await request(app).get('/api/v1/products/search?sort=title_asc&limit=2');
    expect(alpha.body.data.map((p: { title: string }) => p.title)).toEqual([
      'Dress 01',
      'Dress 02',
    ]);
  });

  it('API-SRCH-05: rejects invalid filter parameters with 400', async () => {
    const { app } = await setupSearchTestApp();

    for (const qs of [
      'min_price_paise=50000&max_price_paise=10000',
      'min_price_paise=-100',
      'sort=unknown',
      'stitching_available=maybe',
      'page=0',
      'limit=101',
      'unknown_param=1',
    ]) {
      const res = await request(app).get(`/api/v1/products/search?${qs}`);
      expect(res.status).toBe(400);
    }
  });
});
