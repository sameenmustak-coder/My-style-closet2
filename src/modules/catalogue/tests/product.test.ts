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
import {
  defaultGstPercent,
  validateCreateProduct,
  validateCreateVariant,
  validateUpdateProduct,
  validateUpdateVariant,
} from '../schema/product.schema.ts';

function expectValidation(fn: () => unknown, pattern: RegExp) {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(ValidationError);
  const err = caught as ValidationError;
  const combined = [err.message, ...(err.details?.map((d) => d.message) ?? [])].join(' | ');
  expect(combined).toMatch(pattern);
}

async function setupProductTestApp() {
  const repos = createInMemoryRepositories();
  const sellerService = new SellerService({
    repos: pickSellerRepositories(repos),
    notificationHook: new RepositoryNotificationHook(repos.notifications),
  });
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-product-module-tests',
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
    phone: '9000000010',
    email: 'admin-prod@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin-prod@example.com',
    password: 'AdminPass123!',
  });
  const adminToken = adminLogin.body.data.accessToken as string;

  const catRes = await request(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Kurtis', slug: 'kurtis' });
  const categoryId = catRes.body.data.id as number;

  const customerRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Riya Buyer',
    email: 'riya-prod@example.com',
    password: 'Password123!',
    role: 'customer',
  });
  const customerToken = customerRes.body.data.accessToken as string;

  const createSeller = async (opts: {
    name: string;
    phone: string;
    shopName: string;
    approve: boolean;
  }) => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: opts.name,
      email: `seller-${opts.phone}@example.com`,
      password: 'Password123!',
      role: 'seller',
    });
    const token = reg.body.data.accessToken as string;
    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({
        legal_name: `${opts.shopName} Pvt Ltd`,
        shop_name: opts.shopName,
        city: 'Gokak',
        address: 'Main Market Road, Gokak',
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

  return { app, repos, adminToken, customerToken, categoryId, createSeller };
}

describe('Seller product catalogue and variants (Stage 10 — SEL-02, WF 4.2, DB 6)', () => {
  it('UNIT-PROD-01: validates paise prices, MRP, stock, GST default, SKU, status, and extra fields', () => {
    expect(defaultGstPercent(250_000)).toBe(5);
    expect(defaultGstPercent(250_001)).toBe(18);

    const base = {
      shop_id: 1,
      category_id: 1,
      title: 'Cotton Chikankari Kurti',
      description: 'Soft breathable festive kurti',
      price_paise: 129_900,
      mrp_paise: 199_900,
    };

    expect(validateCreateProduct(base)).toEqual({
      ...base,
      stitching_available: false,
      status: 'active',
      variants: [],
    });

    expectValidation(
      () => validateCreateProduct({ ...base, price_paise: -100 }),
      /positive integer/i,
    );
    expectValidation(() => validateCreateProduct({ ...base, price_paise: 0 }), /positive integer/i);
    expectValidation(
      () => validateCreateProduct({ ...base, price_paise: 1299.5 }),
      /positive integer/i,
    );
    expectValidation(
      () => validateCreateProduct({ ...base, mrp_paise: -500 }),
      /positive integer/i,
    );
    expectValidation(
      () => validateCreateProduct({ ...base, price_paise: 200_000, mrp_paise: 150_000 }),
      /greater than or equal/i,
    );
    expectValidation(
      () => validateCreateProduct({ ...base, gst_percent: 150 }),
      /between 0 and 100/i,
    );
    expectValidation(
      () => validateCreateProduct({ ...base, stitching_available: 'yes' }),
      /boolean/i,
    );
    expectValidation(() => validateCreateProduct({ ...base, status: 'deleted' }), /status/i);
    expectValidation(() => validateCreateProduct({ ...base, variants: 'M' }), /array/i);
    expectValidation(() => validateCreateProduct({ ...base, extra: 1 }), /Unexpected field/i);
    expectValidation(() => validateCreateProduct(null), /JSON object/i);
    expectValidation(() => validateCreateProduct({ ...base, title: 123 }), /string/i);
    expectValidation(() => validateCreateProduct({ ...base, title: 'A' }), /between 2 and 160/i);

    expectValidation(
      () => validateCreateVariant({ size: 'M', colour: 'Ivory', sku: 'KURTI-M-1', stock: -1 }),
      /non-negative integer/i,
    );
    expectValidation(
      () => validateCreateVariant({ size: 'M', colour: 'Ivory', sku: 'KURTI-M-1', stock: 1.5 }),
      /non-negative integer/i,
    );
    expectValidation(
      () => validateCreateVariant({ size: 'M', colour: 'Ivory', sku: 'bad sku!', stock: 5 }),
      /sku/i,
    );
    expectValidation(
      () => validateCreateVariant({ size: 'M', colour: 'Ivory', sku: 123, stock: 5 }),
      /string/i,
    );
    expectValidation(() => validateUpdateProduct({}), /at least one field/i);
    expectValidation(() => validateUpdateVariant({}), /at least one field/i);
  });

  it('API-PROD-01: approved seller creates, reads, updates products with paise pricing, stitching flag, and public filters', async () => {
    const { app, categoryId, createSeller } = await setupProductTestApp();
    const sellerA = await createSeller({
      name: 'Meena Shop',
      phone: '9876541001',
      shopName: 'Meena Boutique',
      approve: true,
    });

    const created = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        shop_id: sellerA.shopId,
        category_id: categoryId,
        title: 'Anarkali Festive Set',
        description: 'Three-piece cotton anarkali with dupatta',
        price_paise: 179_900,
        mrp_paise: 249_900,
        stitching_available: true,
        variants: [
          { size: 'M', colour: 'Burgundy', sku: 'ANR-BUR-M', stock: 10 },
          { size: 'L', colour: 'Burgundy', sku: 'anr-bur-l', stock: 0 },
        ],
      });
    expect(created.status).toBe(201);
    const productId = created.body.data.id as number;
    expect(created.body.data.gst_percent).toBe(5);
    expect(created.body.data.stitching_available).toBe(true);
    expect(created.body.data.status).toBe('active');
    expect(created.body.data.variants).toHaveLength(2);
    expect(created.body.data.variants[1].sku).toBe('ANR-BUR-L');
    expect(created.body.data.variants[1].stock).toBe(0);
    expect(created.body.data.images).toEqual([]);

    // Price > ₹2,500 defaults to 18% GST
    const luxury = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        shop_id: sellerA.shopId,
        category_id: categoryId,
        title: 'Bridal Silk Lehenga',
        description: 'Handwoven silk bridal lehenga',
        price_paise: 450_000,
        mrp_paise: 550_000,
      });
    expect(luxury.status).toBe(201);
    expect(luxury.body.data.gst_percent).toBe(18);

    // Seller sees both products
    const sellerList = await request(app)
      .get('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(sellerList.status).toBe(200);
    expect(sellerList.body.data).toHaveLength(2);

    const sellerDetail = await request(app)
      .get(`/api/v1/seller/products/${productId}`)
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(sellerDetail.status).toBe(200);
    expect(sellerDetail.body.data.title).toBe('Anarkali Festive Set');

    // Cross-field check on partial update: raising price above existing MRP rejected
    const badPriceUpdate = await request(app)
      .patch(`/api/v1/seller/products/${productId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({ price_paise: 300_000 });
    expect(badPriceUpdate.status).toBe(400);

    // Valid update
    const updated = await request(app)
      .patch(`/api/v1/seller/products/${productId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        title: 'Anarkali Festive Suit',
        description: 'Updated description',
        price_paise: 169_900,
        mrp_paise: 249_900,
        gst_percent: 5,
        stitching_available: false,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.price_paise).toBe(169_900);
    expect(updated.body.data.stitching_available).toBe(false);

    // Public listing & filters
    const publicList = await request(app).get(
      `/api/v1/products?category_id=${categoryId}&shop_id=${sellerA.shopId}`,
    );
    expect(publicList.status).toBe(200);
    expect(publicList.body.data).toHaveLength(2);

    const emptyFilter = await request(app).get('/api/v1/products?category_id=9999');
    expect(emptyFilter.status).toBe(200);
    expect(emptyFilter.body.data).toHaveLength(0);

    const emptyShopFilter = await request(app).get('/api/v1/products?shop_id=9999');
    expect(emptyShopFilter.body.data).toHaveLength(0);

    const publicDetail = await request(app).get(`/api/v1/products/${productId}`);
    expect(publicDetail.status).toBe(200);
    expect(publicDetail.body.data.title).toBe('Anarkali Festive Suit');
  });

  it('API-PROD-02: hidden products disappear from public listing and unapproved sellers cannot list', async () => {
    const { app, adminToken, categoryId, createSeller } = await setupProductTestApp();
    const pendingSeller = await createSeller({
      name: 'Pending Seller',
      phone: '9876541002',
      shopName: 'Pending Shop',
      approve: false,
    });
    const approvedSeller = await createSeller({
      name: 'Active Seller',
      phone: '9876541003',
      shopName: 'Active Shop',
      approve: true,
    });

    // Pending seller blocked from creating products
    const pendingCreate = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${pendingSeller.token}`)
      .send({
        shop_id: pendingSeller.shopId,
        category_id: categoryId,
        title: 'Blocked Kurti',
        description: 'Should not be allowed',
        price_paise: 99_900,
        mrp_paise: 129_900,
      });
    expect(pendingCreate.status).toBe(403);

    // Approved seller creates active product
    const created = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${approvedSeller.token}`)
      .send({
        shop_id: approvedSeller.shopId,
        category_id: categoryId,
        title: 'Sage Linen Kurta',
        description: 'Lightweight daily wear',
        price_paise: 119_900,
        mrp_paise: 159_900,
      });
    const productId = created.body.data.id as number;
    expect((await request(app).get('/api/v1/products')).body.data).toHaveLength(1);

    // Hide product -> disappears from public listing & detail, stays visible to seller
    const hidden = await request(app)
      .post(`/api/v1/seller/products/${productId}/hide`)
      .set('Authorization', `Bearer ${approvedSeller.token}`);
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.status).toBe('hidden');
    expect((await request(app).get('/api/v1/products')).body.data).toHaveLength(0);
    expect((await request(app).get(`/api/v1/products/${productId}`)).status).toBe(404);
    expect(
      (
        await request(app)
          .get('/api/v1/seller/products')
          .set('Authorization', `Bearer ${approvedSeller.token}`)
      ).body.data,
    ).toHaveLength(1);

    // Re-activate -> visible again
    await request(app)
      .patch(`/api/v1/seller/products/${productId}`)
      .set('Authorization', `Bearer ${approvedSeller.token}`)
      .send({ status: 'active' });
    expect((await request(app).get('/api/v1/products')).body.data).toHaveLength(1);

    // Suspending seller hides their products from public detail too
    await request(app)
      .post(`/api/v1/admin/sellers/${approvedSeller.sellerId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Compliance audit' });
    expect((await request(app).get('/api/v1/products')).body.data).toHaveLength(0);
    expect((await request(app).get(`/api/v1/products/${productId}`)).status).toBe(404);
  });

  it('API-PROD-03: enforces strict ownership isolation and role guards', async () => {
    const { app, customerToken, adminToken, categoryId, createSeller } =
      await setupProductTestApp();
    const sellerA = await createSeller({
      name: 'Seller A',
      phone: '9876541010',
      shopName: 'Shop A',
      approve: true,
    });
    const sellerB = await createSeller({
      name: 'Seller B',
      phone: '9876541011',
      shopName: 'Shop B',
      approve: true,
    });

    const created = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        shop_id: sellerA.shopId,
        category_id: categoryId,
        title: 'Owner A Saree',
        description: 'Only Seller A may edit',
        price_paise: 199_900,
        mrp_paise: 259_900,
        variants: [{ size: 'Free', colour: 'Ivory', sku: 'OWN-A-1', stock: 5 }],
      });
    const productId = created.body.data.id as number;
    const variantId = created.body.data.variants[0].id as number;

    // Seller B cannot read, edit, hide, or mutate variants on Seller A's product
    expect(
      (
        await request(app)
          .get(`/api/v1/seller/products/${productId}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({ title: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${productId}/hide`)
          .set('Authorization', `Bearer ${sellerB.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${productId}/variants`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({ size: 'XL', colour: 'Black', sku: 'HIJ-XL', stock: 2 })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}/variants/${variantId}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({ stock: 99 })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/v1/seller/products')
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({
            shop_id: sellerA.shopId,
            category_id: categoryId,
            title: 'Cross-shop Attempt',
            description: 'Should fail',
            price_paise: 100_000,
            mrp_paise: 120_000,
          })
      ).status,
    ).toBe(404);

    // Role guards: unauthenticated -> 401, customer/admin -> 403
    expect((await request(app).get('/api/v1/seller/products')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/seller/products')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/seller/products')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(403);

    // Seller with no onboarding record gets empty list
    const bareSeller = await request(app).post('/api/v1/auth/register').send({
      name: 'New Seller',
      email: 'bare-seller@example.com',
      password: 'Password123!',
      role: 'seller',
    });
    const bareList = await request(app)
      .get('/api/v1/seller/products')
      .set('Authorization', `Bearer ${bareSeller.body.data.accessToken}`);
    expect(bareList.status).toBe(200);
    expect(bareList.body.data).toEqual([]);
  });

  it('API-PROD-04: rejects negative stock, duplicate variants, duplicate SKUs, and bad IDs', async () => {
    const { app, categoryId, createSeller } = await setupProductTestApp();
    const seller = await createSeller({
      name: 'Variant Seller',
      phone: '9876541020',
      shopName: 'Variant Boutique',
      approve: true,
    });

    // Missing category -> 404
    expect(
      (
        await request(app)
          .post('/api/v1/seller/products')
          .set('Authorization', `Bearer ${seller.token}`)
          .send({
            shop_id: seller.shopId,
            category_id: 9999,
            title: 'Orphan Cat',
            description: 'Missing category',
            price_paise: 100_000,
            mrp_paise: 120_000,
          })
      ).status,
    ).toBe(404);

    // Duplicate (size, colour) in initial batch -> 409
    const dupBatchCombo = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        shop_id: seller.shopId,
        category_id: categoryId,
        title: 'Dup Batch',
        description: 'Duplicate variant combo',
        price_paise: 100_000,
        mrp_paise: 120_000,
        variants: [
          { size: 'M', colour: 'Sage', sku: 'DUP-1', stock: 3 },
          { size: 'm', colour: 'sage', sku: 'DUP-2', stock: 4 },
        ],
      });
    expect(dupBatchCombo.status).toBe(409);

    // Duplicate SKU in initial batch -> 409
    const dupBatchSku = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        shop_id: seller.shopId,
        category_id: categoryId,
        title: 'Dup SKU Batch',
        description: 'Duplicate SKU in batch',
        price_paise: 100_000,
        mrp_paise: 120_000,
        variants: [
          { size: 'M', colour: 'Sage', sku: 'SAME-SKU', stock: 3 },
          { size: 'L', colour: 'Navy', sku: 'same-sku', stock: 4 },
        ],
      });
    expect(dupBatchSku.status).toBe(409);

    // Valid product creation
    const created = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        shop_id: seller.shopId,
        category_id: categoryId,
        title: 'Printed Kurti',
        description: 'Floral print cotton kurti',
        price_paise: 89_900,
        mrp_paise: 119_900,
        variants: [{ size: 'M', colour: 'Blush', sku: 'PRT-BL-M', stock: 8 }],
      });
    const productId = created.body.data.id as number;
    const v1Id = created.body.data.variants[0].id as number;

    // Creating another product with an existing SKU -> 409
    expect(
      (
        await request(app)
          .post('/api/v1/seller/products')
          .set('Authorization', `Bearer ${seller.token}`)
          .send({
            shop_id: seller.shopId,
            category_id: categoryId,
            title: 'Second Kurti',
            description: 'Existing SKU reuse',
            price_paise: 89_900,
            mrp_paise: 119_900,
            variants: [{ size: 'S', colour: 'Ivory', sku: 'PRT-BL-M', stock: 5 }],
          })
      ).status,
    ).toBe(409);

    // Negative stock on add -> 400
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${productId}/variants`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ size: 'L', colour: 'Blush', sku: 'PRT-BL-L', stock: -5 })
      ).status,
    ).toBe(400);

    // Duplicate (size, colour) on add -> 409
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${productId}/variants`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ size: 'm', colour: 'blush', sku: 'PRT-BL-M2', stock: 5 })
      ).status,
    ).toBe(409);

    // Add valid second variant
    const v2 = await request(app)
      .post(`/api/v1/seller/products/${productId}/variants`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ size: 'L', colour: 'Blush', sku: 'PRT-BL-L', stock: 12 });
    expect(v2.status).toBe(201);
    const v2Id = v2.body.data.id as number;

    // Update v2 stock to 0 (valid) and negative (400)
    const zeroStock = await request(app)
      .patch(`/api/v1/seller/products/${productId}/variants/${v2Id}`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ stock: 0 });
    expect(zeroStock.status).toBe(200);
    expect(zeroStock.body.data.stock).toBe(0);

    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}/variants/${v2Id}`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ stock: -2 })
      ).status,
    ).toBe(400);

    // Updating v2 to duplicate v1's (size, colour) -> 409
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}/variants/${v2Id}`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ size: 'M', colour: 'blush' })
      ).status,
    ).toBe(409);

    // Updating v2 to duplicate v1's SKU -> 409
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}/variants/${v2Id}`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ sku: 'PRT-BL-M' })
      ).status,
    ).toBe(409);

    // Valid rename of v1 SKU & colour
    const updatedV1 = await request(app)
      .patch(`/api/v1/seller/products/${productId}/variants/${v1Id}`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ colour: 'Terracotta', sku: 'PRT-TC-M' });
    expect(updatedV1.status).toBe(200);
    expect(updatedV1.body.data.colour).toBe('Terracotta');
    expect(updatedV1.body.data.sku).toBe('PRT-TC-M');

    // Missing variant & invalid IDs
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/products/${productId}/variants/9999`)
          .set('Authorization', `Bearer ${seller.token}`)
          .send({ stock: 1 })
      ).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/products/abc')).status).toBe(400);
    expect((await request(app).get('/api/v1/products?category_id=bad')).status).toBe(400);
    expect((await request(app).get('/api/v1/products/9999')).status).toBe(404);
  });
});
