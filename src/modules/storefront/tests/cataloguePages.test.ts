import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig } from '../../../shared/index.ts';
import type { PublicProductDetail } from '../../catalogue/schema/product.schema.ts';
import { seedStorefrontIfEmpty } from '../service/seed.ts';

function setup() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const app = createApp({ config, repositories });
  return { app, repositories };
}

describe('Stage 15: Product listing & detail API + E2E flow (CUS-03, CUS-04, CUS-05)', () => {
  it('API-PROD-05: returns enriched product detail with gallery, variants, shop, seller, reviews, rating, and delivery estimate without leaking private fields', async () => {
    const { app, repositories } = setup();

    const sellerUser = await repositories.users.create({
      role: 'seller',
      name: 'Meera Owner',
      phone: '9300000001',
      email: 'meera-secret@example.com',
      password_hash: 'super-secret-hash',
      status: 'active',
    });
    const reviewerOne = await repositories.users.create({
      role: 'customer',
      name: 'Kavya',
      phone: '9300000002',
      email: 'kavya-secret@example.com',
      password_hash: 'hash-1',
      status: 'active',
    });
    const reviewerTwo = await repositories.users.create({
      role: 'customer',
      name: 'Sneha',
      phone: '9300000003',
      email: 'sneha@example.com',
      password_hash: 'hash-2',
      status: 'active',
    });

    const seller = await repositories.sellers.create({
      user_id: sellerUser.id,
      legal_name: 'Meera Thread Studio Pvt Ltd',
      gstin: null,
      pan: null,
      status: 'approved',
      commission_percent: 10,
    });
    const localShop = await repositories.shops.create({
      seller_id: seller.id,
      name: 'Meera Thread Studio',
      city: 'Gokak',
      address: 'MG Road',
      logo_url: null,
      active: true,
    });
    const otherCityShop = await repositories.shops.create({
      seller_id: seller.id,
      name: 'Meera Pune Atelier',
      city: 'Pune',
      address: 'FC Road',
      logo_url: null,
      active: true,
    });
    const category = await repositories.categories.create({
      parent_id: null,
      name: 'Anarkali Suits',
      slug: 'anarkali-suits',
    });

    const stitchProduct = await repositories.products.create({
      shop_id: localShop.id,
      category_id: category.id,
      title: 'Ivory Silk Anarkali',
      description: 'Festive cotton-silk gown.',
      price_paise: 249_000,
      mrp_paise: 299_000,
      gst_percent: 5,
      stitching_available: true,
      status: 'active',
    });
    await repositories.product_images.create({
      product_id: stitchProduct.id,
      url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
      position: 0,
    });
    await repositories.product_images.create({
      product_id: stitchProduct.id,
      url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      position: 1,
    });
    await repositories.product_variants.create({
      product_id: stitchProduct.id,
      size: 'M',
      colour: 'Ivory',
      sku: 'IV-M',
      stock: 6,
    });
    await repositories.product_variants.create({
      product_id: stitchProduct.id,
      size: 'XL',
      colour: 'Ivory',
      sku: 'IV-XL',
      stock: 0,
    });
    await repositories.reviews.create({
      product_id: stitchProduct.id,
      user_id: reviewerOne.id,
      rating: 5,
      comment: 'Gorgeous finish!',
    });
    await repositories.reviews.create({
      product_id: stitchProduct.id,
      user_id: reviewerTwo.id,
      rating: 4,
      comment: 'Very comfortable.',
    });

    const remoteProduct = await repositories.products.create({
      shop_id: otherCityShop.id,
      category_id: category.id,
      title: 'Ready Linen Kurti',
      description: 'Simple daily kurti.',
      price_paise: 120_000,
      mrp_paise: 120_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });

    const res = await request(app).get(`/api/v1/products/${stitchProduct.id}`);
    expect(res.status).toBe(200);
    const detail = res.body.data as PublicProductDetail;

    expect(detail.category).toEqual({
      id: category.id,
      name: 'Anarkali Suits',
      slug: 'anarkali-suits',
    });
    expect(detail.shop).toEqual({
      id: localShop.id,
      name: 'Meera Thread Studio',
      city: 'Gokak',
    });
    expect(detail.seller).toEqual({
      id: seller.id,
      legal_name: 'Meera Thread Studio Pvt Ltd',
    });
    expect(detail.images).toHaveLength(2);
    expect(detail.variants).toHaveLength(2);
    expect(detail.rating_avg).toBe(4.5);
    expect(detail.rating_count).toBe(2);
    expect(detail.reviews.map((r) => r.reviewer_name)).toEqual(['Sneha', 'Kavya']);
    expect(detail.delivery_estimate.min_days).toBe(2);
    expect(detail.delivery_estimate.max_days).toBe(4);
    expect(detail.delivery_estimate.label).toContain('2–4 business days');

    // Privacy check: no reviewer/seller passwords, emails, or phone numbers leaked
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('super-secret-hash');
    expect(serialized).not.toContain('kavya-secret@example.com');
    expect(serialized).not.toContain('9300000002');
    expect(serialized).not.toContain('9300000001');

    // Non-local shop & non-stitching item estimate
    const remoteRes = await request(app).get(`/api/v1/products/${remoteProduct.id}`);
    expect(remoteRes.status).toBe(200);
    const remoteDetail = remoteRes.body.data as PublicProductDetail;
    expect(remoteDetail.delivery_estimate.min_days).toBe(4);
    expect(remoteDetail.delivery_estimate.max_days).toBe(7);
    expect(remoteDetail.rating_avg).toBeNull();
    expect(remoteDetail.rating_count).toBe(0);
    expect(remoteDetail.reviews).toEqual([]);
  });

  it('E2E-CUS-01: completes search -> filter -> sort -> open detail -> select size and verify exact stock & stitching data', async () => {
    const { app, repositories } = setup();
    await seedStorefrontIfEmpty(repositories);

    // 1. Load home & categories
    const catsRes = await request(app).get('/api/v1/categories/flat');
    expect(catsRes.status).toBe(200);
    const anarkaliCat = (catsRes.body.data as Array<{ id: number; slug: string }>).find(
      (c) => c.slug === 'anarkali-suits',
    );
    expect(anarkaliCat).toBeDefined();

    // 2. Search + filter by category, price, size, stitching_available, sorted by price_asc
    const searchRes = await request(app).get(
      `/api/v1/products/search?q=anarkali&category_id=${anarkaliCat!.id}&min_price_paise=100000&max_price_paise=300000&size=M&stitching_available=true&sort=price_asc`,
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    const matchedId = searchRes.body.data[0].id as number;

    // 3. Out-of-stock size (XL) must NOT match Stage 12 in-stock search filter
    const xlSearch = await request(app).get(
      `/api/v1/products/search?q=anarkali&size=XL&category_id=${anarkaliCat!.id}`,
    );
    expect(xlSearch.status).toBe(200);
    expect(xlSearch.body.data).toHaveLength(0);

    // 4. Open product detail page API
    const detailRes = await request(app).get(`/api/v1/products/${matchedId}`);
    expect(detailRes.status).toBe(200);
    const detail = detailRes.body.data as PublicProductDetail;

    // 5. Pick size M and verify live stock, seller, rating, delivery estimate & stitching flag
    const sizeM = detail.variants.find((v) => v.size === 'M');
    const sizeXL = detail.variants.find((v) => v.size === 'XL');
    expect(sizeM?.stock).toBe(10);
    expect(sizeXL?.stock).toBe(0);
    expect(detail.title).toBe('Ivory Garden Anarkali');
    expect(detail.price_paise).toBe(249_000);
    expect(detail.shop?.name).toBe('Meera Thread Studio');
    expect(detail.rating_avg).toBe(5);
    expect(detail.stitching_available).toBe(true);
    expect(detail.images.length).toBeGreaterThanOrEqual(2);
    expect(detail.delivery_estimate.label).toContain('2–4 business days');
  });
});
