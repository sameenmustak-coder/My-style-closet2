import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig } from '../../../shared/index.ts';
import type { HomePayload } from '../schema/home.schema.ts';
import { seedStorefrontIfEmpty } from '../service/seed.ts';

function setup() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const app = createApp({ config, repositories });
  return { app, repositories };
}

describe('Stage 14: Home storefront API', () => {
  it('API-HOME-01: returns empty storefront arrays when repositories have no data', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/v1/home');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      categories: [],
      featured: [],
      new_arrivals: [],
      offer_banners: [],
    });
  });

  it('API-HOME-02: enforces public visibility rules for products, shops, sellers, and banners', async () => {
    const { app, repositories } = setup();

    const approvedUser = await repositories.users.create({
      role: 'seller',
      name: 'Approved Seller',
      phone: '9100000001',
      email: 'approved-seller@example.com',
      password_hash: 'hash-1',
      status: 'active',
    });
    const pendingUser = await repositories.users.create({
      role: 'seller',
      name: 'Pending Seller',
      phone: '9100000002',
      email: 'pending-seller@example.com',
      password_hash: 'hash-2',
      status: 'active',
    });

    const approvedSeller = await repositories.sellers.create({
      user_id: approvedUser.id,
      legal_name: 'Meera Boutique',
      gstin: null,
      pan: null,
      status: 'approved',
      commission_percent: 10,
    });
    const pendingSeller = await repositories.sellers.create({
      user_id: pendingUser.id,
      legal_name: 'Unapproved Boutique',
      gstin: null,
      pan: null,
      status: 'pending',
      commission_percent: 10,
    });

    const activeShop = await repositories.shops.create({
      seller_id: approvedSeller.id,
      name: 'Meera Active Shop',
      city: 'Gokak',
      address: 'Main Road',
      logo_url: null,
      active: true,
    });
    const inactiveShop = await repositories.shops.create({
      seller_id: approvedSeller.id,
      name: 'Meera Paused Shop',
      city: 'Gokak',
      address: 'Old Road',
      logo_url: null,
      active: false,
    });
    const pendingShop = await repositories.shops.create({
      seller_id: pendingSeller.id,
      name: 'Pending Shop',
      city: 'Gokak',
      address: 'Market',
      logo_url: null,
      active: true,
    });

    const category = await repositories.categories.create({
      parent_id: null,
      name: 'Kurtis',
      slug: 'kurtis',
    });

    const visibleProduct = await repositories.products.create({
      shop_id: activeShop.id,
      category_id: category.id,
      title: 'Visible Silk Kurti',
      description: 'Should appear on home page',
      price_paise: 149_000,
      mrp_paise: 189_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });
    await repositories.products.create({
      shop_id: activeShop.id,
      category_id: category.id,
      title: 'Hidden Kurti',
      description: 'Should not appear',
      price_paise: 129_000,
      mrp_paise: 129_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'hidden',
    });
    await repositories.products.create({
      shop_id: inactiveShop.id,
      category_id: category.id,
      title: 'Paused Shop Kurti',
      description: 'Should not appear',
      price_paise: 129_000,
      mrp_paise: 129_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });
    await repositories.products.create({
      shop_id: pendingShop.id,
      category_id: category.id,
      title: 'Pending Seller Kurti',
      description: 'Should not appear',
      price_paise: 129_000,
      mrp_paise: 129_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });

    const platformBanner = await repositories.banners.create({
      title: 'Seasonal Platform Sale',
      image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      target_url: '#featured',
      is_paid: false,
      active: true,
    });
    const paidBanner = await repositories.banners.create({
      title: 'Featured Boutique Spotlight',
      image_url: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
      target_url: '#studio',
      is_paid: true,
      active: true,
    });
    await repositories.banners.create({
      title: 'Expired Banner',
      image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      target_url: '#featured',
      is_paid: false,
      active: false,
    });

    const res = await request(app).get('/api/v1/home');
    expect(res.status).toBe(200);
    const body = res.body.data as HomePayload;

    expect(body.featured.map((p) => p.id)).toEqual([visibleProduct.id]);
    expect(body.new_arrivals.map((p) => p.id)).toEqual([visibleProduct.id]);
    expect(body.offer_banners.map((b) => b.id)).toEqual([paidBanner.id, platformBanner.id]);
    expect(body.categories).toEqual([
      {
        id: category.id,
        name: 'Kurtis',
        slug: 'kurtis',
        product_count: 1,
        image_url: null,
      },
    ]);
  });

  it('API-HOME-03: aggregates subtree counts, cover images, ratings, stock, and ordering', async () => {
    const { app, repositories } = setup();

    const sellerUser = await repositories.users.create({
      role: 'seller',
      name: 'Kala Owner',
      phone: '9200000001',
      email: 'kala-owner@example.com',
      password_hash: 'hash-s',
      status: 'active',
    });
    const customer = await repositories.users.create({
      role: 'customer',
      name: 'Priya',
      phone: '9200000002',
      email: 'priya-home@example.com',
      password_hash: 'hash-c',
      status: 'active',
    });
    const seller = await repositories.sellers.create({
      user_id: sellerUser.id,
      legal_name: 'Kala Heritage',
      gstin: null,
      pan: null,
      status: 'approved',
      commission_percent: 8,
    });
    const shop = await repositories.shops.create({
      seller_id: seller.id,
      name: 'Kala Heritage',
      city: 'Gokak',
      address: 'Station Road',
      logo_url: null,
      active: true,
    });

    const rootCat = await repositories.categories.create({
      parent_id: null,
      name: 'Ethnic Wear',
      slug: 'ethnic-wear',
    });
    const childCat = await repositories.categories.create({
      parent_id: rootCat.id,
      name: 'Anarkalis',
      slug: 'anarkalis',
    });

    const topRated = await repositories.products.create({
      shop_id: shop.id,
      category_id: childCat.id,
      title: 'Top Rated Anarkali',
      description: 'Highly rated festive wear',
      price_paise: 240_000,
      mrp_paise: 300_000,
      gst_percent: 5,
      stitching_available: true,
      status: 'active',
    });
    await repositories.product_images.create({
      product_id: topRated.id,
      url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
      position: 0,
    });
    await repositories.product_variants.create({
      product_id: topRated.id,
      size: 'M',
      colour: 'Ivory',
      sku: 'TOP-M',
      stock: 5,
    });
    await repositories.reviews.create({
      product_id: topRated.id,
      user_id: customer.id,
      rating: 5,
      comment: 'Loved it',
    });
    await repositories.reviews.create({
      product_id: topRated.id,
      user_id: customer.id,
      rating: 4,
      comment: 'Great finish',
    });

    const newestOutOfStock = await repositories.products.create({
      shop_id: shop.id,
      category_id: rootCat.id,
      title: 'New Out Of Stock Dress',
      description: 'Just listed',
      price_paise: 190_000,
      mrp_paise: 190_000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });
    await repositories.product_variants.create({
      product_id: newestOutOfStock.id,
      size: 'L',
      colour: 'Wine',
      sku: 'NEW-L',
      stock: 0,
    });

    const res = await request(app).get('/api/v1/home');
    expect(res.status).toBe(200);
    const body = res.body.data as HomePayload;

    expect(body.categories[0]).toEqual({
      id: rootCat.id,
      name: 'Ethnic Wear',
      slug: 'ethnic-wear',
      product_count: 2,
      image_url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
    });
    expect(body.new_arrivals.map((p) => p.id)).toEqual([newestOutOfStock.id, topRated.id]);
    expect(body.featured.map((p) => p.id)).toEqual([topRated.id, newestOutOfStock.id]);
    expect(body.featured[0].rating_avg).toBe(4.5);
    expect(body.featured[0].rating_count).toBe(2);
    expect(body.featured[0].in_stock).toBe(true);
    expect(body.featured[1].in_stock).toBe(false);
    expect(body.featured[0].shop_name).toBe('Kala Heritage');
    expect(body.featured[0].category_name).toBe('Anarkalis');
  });

  it('UNIT-HOME-01: seedStorefrontIfEmpty populates sample storefront once and is idempotent', async () => {
    const { app, repositories } = setup();
    await seedStorefrontIfEmpty(repositories);
    await seedStorefrontIfEmpty(repositories);

    const res = await request(app).get('/api/v1/home');
    expect(res.status).toBe(200);
    const body = res.body.data as HomePayload;

    expect(body.categories).toHaveLength(4);
    expect(body.featured).toHaveLength(4);
    expect(body.new_arrivals).toHaveLength(4);
    expect(body.offer_banners).toHaveLength(2);
  });
});
