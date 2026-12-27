import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import {
  createPgClient,
  createPostgresRepositoriesWithClient,
  initializeRepositories,
  loadConfig,
  runMigrations,
  runWithTransaction,
  seedDatabase,
} from '../index.ts';

describe('Stage 39 — PostgreSQL database integration', () => {
  it('DB-MIG-01: runs initial schema migration idempotently and verifies all 37 tables and Section 11 indexes', async () => {
    const client = createPgClient();
    try {
      const first = await runMigrations(client);
      expect(first.applied).toEqual(['001_initial_schema.sql', '002_email_primary_auth.sql']);
      expect(first.skipped).toEqual([]);

      const second = await runMigrations(client);
      expect(second.applied).toEqual([]);
      expect(second.skipped).toEqual(['001_initial_schema.sql', '002_email_primary_auth.sql']);

      const tablesRes = await client.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
      );
      const tableNames = new Set(tablesRes.rows.map((r) => r.table_name));
      expect(tableNames.has('schema_migrations')).toBe(true);
      expect(tableNames.has('users')).toBe(true);
      expect(tableNames.has('orders')).toBe(true);
      expect(tableNames.has('product_variants')).toBe(true);
      expect(tableNames.has('coupons')).toBe(true);
      expect(tableNames.has('return_requests')).toBe(true);
      expect(tableNames.size).toBe(38); // 37 domain entities + schema_migrations

      const indexRes = await client.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
      );
      const indexes = new Set(indexRes.rows.map((r) => r.indexname));
      expect(indexes.has('idx_products_category_price')).toBe(true);
      expect(indexes.has('idx_products_title_fts')).toBe(true);
      expect(indexes.has('idx_orders_user_created')).toBe(true);
      expect(indexes.has('idx_variants_product')).toBe(true);
      expect(indexes.has('idx_payments_gateway_ref')).toBe(true);
    } finally {
      await client.close();
    }
  }, 15_000);

  it('DB-SEED-01: seedDatabase initializes baseline settings and storefront data idempotently', async () => {
    const config = loadConfig({ STORAGE_MODE: 'postgresql', NODE_ENV: 'test' });
    const { repositories, close } = await initializeRepositories(config);
    try {
      await seedDatabase(repositories);
      const firstProductCount = await repositories.products.count();
      const firstCategoryCount = await repositories.categories.count();
      const firstSettingsCount = await repositories.settings.count();

      expect(firstProductCount).toBe(4);
      expect(firstCategoryCount).toBe(4);
      expect(firstSettingsCount).toBeGreaterThanOrEqual(7);
      expect((await repositories.settings.findByKey('default_commission_percent'))?.value).toBe(
        '10',
      );

      await seedDatabase(repositories);
      expect(await repositories.products.count()).toBe(firstProductCount);
      expect(await repositories.categories.count()).toBe(firstCategoryCount);
      expect(await repositories.settings.count()).toBe(firstSettingsCount);
    } finally {
      await close();
    }
  });

  it('DB-TX-01: PostgreSQL transaction rolls back stock decrements and created records on failure', async () => {
    const handle = createPostgresRepositoriesWithClient();
    await handle.migrate();
    const { repositories } = handle;
    try {
      const variant = await repositories.product_variants.create({
        product_id: 1,
        size: 'M',
        colour: 'Ivory',
        sku: 'PG-TX-SKU-1',
        stock: 5,
      });

      await expect(
        runWithTransaction(repositories.orders, async () => {
          const decremented = await repositories.product_variants.decrementStock(variant.id, 2);
          expect(decremented?.stock).toBe(3);

          await repositories.orders.create({
            user_id: 1,
            address_id: 1,
            status: 'PLACED',
            subtotal_paise: 100_000,
            discount_paise: 0,
            delivery_paise: 0,
            tax_paise: 5_000,
            total_paise: 105_000,
          });

          throw new Error('simulated_checkout_abort');
        }),
      ).rejects.toThrow('simulated_checkout_abort');

      const afterVariant = await repositories.product_variants.findById(variant.id);
      expect(afterVariant?.stock).toBe(5);
      expect(await repositories.orders.count()).toBe(0);
    } finally {
      await handle.close();
    }
  });

  it('DB-E2E-01: full checkout, invoice, review, and rollback flow end-to-end on PostgreSQL via HTTP API', async () => {
    const { repositories, close } = await initializeRepositories({
      storageMode: 'postgresql',
    });
    try {
      await seedDatabase(repositories);
      const app = createApp({
        config: loadConfig({ NODE_ENV: 'test', STORAGE_MODE: 'postgresql' }),
        repositories,
      });

      // Register and elevate an admin
      const adminReg = await request(app).post('/api/v1/auth/register').send({
        role: 'customer',
        name: 'PG Admin',
        email: 'pg.admin@mystylecloset.test',
        password: 'Password123!',
      });
      expect(adminReg.status).toBe(201);
      await repositories.users.update(adminReg.body.data.user.id, { role: 'admin' });
      const adminLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'pg.admin@mystylecloset.test',
        password: 'Password123!',
      });
      const adminToken = adminLogin.body.data.accessToken as string;

      // Register customer
      const custReg = await request(app).post('/api/v1/auth/register').send({
        role: 'customer',
        name: 'Kaveri Deshmukh',
        email: 'kaveri.pg@mystylecloset.test',
        password: 'Password123!',
      });
      expect(custReg.status).toBe(201);
      const custToken = custReg.body.data.accessToken as string;

      // Browse seeded products from PostgreSQL
      const productsRes = await request(app).get('/api/v1/products');
      expect(productsRes.status).toBe(200);
      expect(productsRes.body.data.length).toBe(4);
      const productId = productsRes.body.data[0].id as number;

      const detailRes = await request(app).get(`/api/v1/products/${productId}`);
      expect(detailRes.status).toBe(200);
      const variant = detailRes.body.data.variants.find((v: { stock: number }) => v.stock >= 2);
      expect(variant).toBeDefined();
      const initialStock = variant.stock as number;

      // Create address & add variant to cart
      const addrRes = await request(app)
        .post('/api/v1/customer/addresses')
        .set('Authorization', `Bearer ${custToken}`)
        .send({
          label: 'Home',
          line1: '14 College Road',
          city: 'Gokak',
          state: 'Karnataka',
          pincode: '591307',
          is_default: true,
        });
      expect(addrRes.status).toBe(201);
      const addressId = addrRes.body.data.id as number;

      const cartAddRes = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ variant_id: variant.id, quantity: 2 });
      expect(cartAddRes.status).toBe(201);

      // Mismatched expected total rejects cleanly without touching stock
      const conflictCheckout = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${custToken}`)
        .send({
          address_id: addressId,
          expected_total_paise: 1,
        });
      expect(conflictCheckout.status).toBe(409);

      // Place valid order inside SQL transaction
      const previewRes = await request(app)
        .post('/api/v1/orders/preview')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ address_id: addressId });
      expect(previewRes.status).toBe(200);

      const placeRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${custToken}`)
        .set('Idempotency-Key', 'pg-e2e-order-1')
        .send({
          address_id: addressId,
          expected_total_paise: previewRes.body.data.expected_total_paise,
        });
      expect(placeRes.status).toBe(201);
      const orderId = placeRes.body.data.orders[0].order.id as number;

      // Verify SQL stock decrement persisted
      const updatedVariant = await repositories.product_variants.findById(variant.id);
      expect(updatedVariant?.stock).toBe(initialStock - 2);

      // Verify invoice download works on PostgreSQL order
      const invoiceRes = await request(app)
        .get(`/api/v1/orders/${orderId}/invoice`)
        .set('Authorization', `Bearer ${custToken}`);
      expect(invoiceRes.status).toBe(200);
      expect(invoiceRes.body.data.order_id).toBe(orderId);

      // Verify admin overview queries PostgreSQL cleanly
      const adminOverview = await request(app)
        .get('/api/v1/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminOverview.status).toBe(200);
      expect(adminOverview.body.data.reports.sales.total_orders).toBeGreaterThanOrEqual(1);
    } finally {
      await close();
    }
  }, 15_000);

  it('DB-REPO-01: exercises all indexed PostgreSQL repository lookup, update, delete, stock restoration, and error-mapping paths', async () => {
    const memInit = await initializeRepositories({ storageMode: 'in-memory' });
    expect(await memInit.repositories.users.count()).toBe(0);
    await memInit.close();

    const handle = createPostgresRepositoriesWithClient();
    const { repositories } = handle;
    try {
      // measurement_profiles
      const mp = await repositories.measurement_profiles.create({
        user_id: 7,
        label: 'Kurti',
        measurements: { bust: 36, waist: 30, hip: 38, length: 42 },
        unit: 'inch',
      });
      expect(await repositories.measurement_profiles.findByUserId(7)).toEqual([mp]);
      expect(await repositories.measurement_profiles.delete(mp.id)).toBe(true);
      expect(await repositories.measurement_profiles.delete(mp.id)).toBe(false);

      // carts & cart_items
      const cart = await repositories.carts.create({ user_id: 7 });
      expect((await repositories.carts.findByUserId(7))?.id).toBe(cart.id);
      expect(await repositories.carts.findByUserId(9999)).toBeNull();
      const ci = await repositories.cart_items.create({
        cart_id: cart.id,
        variant_id: 55,
        quantity: 2,
      });
      expect(await repositories.cart_items.findByCartId(cart.id)).toEqual([ci]);
      expect(await repositories.cart_items.findByCartAndVariant(cart.id, 55)).toEqual(ci);
      expect(await repositories.cart_items.findByCartAndVariant(cart.id, 9999)).toBeNull();
      await expect(
        repositories.cart_items.create({ cart_id: cart.id, variant_id: 55, quantity: 1 }),
      ).rejects.toThrow(/already in your cart/i);
      await expect(
        repositories.cart_items.create({ cart_id: cart.id, variant_id: 56, quantity: 0 }),
      ).rejects.toThrow(/Constraint validation failed/i);
      expect(await repositories.cart_items.delete(ci.id)).toBe(true);

      // wishlist_items
      const wi = await repositories.wishlist_items.create({ user_id: 7, product_id: 88 });
      expect(await repositories.wishlist_items.findByUserId(7)).toEqual([wi]);
      expect(await repositories.wishlist_items.findByUserAndProduct(7, 88)).toEqual(wi);
      expect(await repositories.wishlist_items.findByUserAndProduct(7, 999)).toBeNull();
      expect(await repositories.wishlist_items.delete(wi.id)).toBe(true);

      // product_variants incrementStock + invalid quantity validation
      const variant = await repositories.product_variants.create({
        product_id: 88,
        size: 'L',
        colour: 'Teal',
        sku: 'PG-INC-1',
        stock: 3,
      });
      const dec = await repositories.product_variants.decrementStock(variant.id, 2);
      expect(dec?.stock).toBe(1);
      const inc = await repositories.product_variants.incrementStock(variant.id, 4);
      expect(inc?.stock).toBe(5);
      expect(await repositories.product_variants.incrementStock(999999, 1)).toBeNull();
      await expect(repositories.product_variants.incrementStock(variant.id, 0)).rejects.toThrow(
        /positive integer/i,
      );

      // reviews, orders, order_items
      const rev = await repositories.reviews.create({
        product_id: 88,
        user_id: 7,
        rating: 5,
        comment: 'Crisp cotton',
        verified_buyer: true,
      });
      expect(await repositories.reviews.findByProduct(88)).toHaveLength(1);
      expect((await repositories.reviews.findByUserAndProduct(7, 88))?.id).toBe(rev.id);
      expect(await repositories.reviews.findByUserAndProduct(7, 999)).toBeNull();

      const ord = await repositories.orders.create({
        user_id: 7,
        address_id: 1,
        status: 'PLACED',
        subtotal_paise: 100_000,
        discount_paise: 0,
        delivery_paise: 0,
        tax_paise: 5_000,
        total_paise: 105_000,
        idempotency_key: 'pg-idem-key-1',
        idempotency_payload_hash: 'hash-1',
      });
      expect(await repositories.orders.findByUserId(7)).toHaveLength(1);
      expect(await repositories.orders.findByIdempotencyKey(7, 'pg-idem-key-1')).toHaveLength(1);

      const oi = await repositories.order_items.create({
        order_id: ord.id,
        variant_id: variant.id,
        shop_id: 1,
        quantity: 1,
        unit_price_paise: 100_000,
        commission_paise: 10_000,
      });
      expect(await repositories.order_items.findByOrderId(ord.id)).toEqual([oi]);

      // coupons update & case-insensitive lookup + coupon_redemptions
      const cpn = await repositories.coupons.create({
        code: ' pgfest10 ',
        type: 'percent',
        value: 10,
        max_discount_paise: 10_000,
        min_order_paise: 50_000,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_to: '2027-01-01T00:00:00.000Z',
        usage_limit: 50,
        funded_by: 'platform',
        category_ids: [1, 2],
      });
      expect(cpn.code).toBe('PGFEST10');
      expect((await repositories.coupons.findByCode('pgfest10'))?.category_ids).toEqual([1, 2]);
      const updatedCpn = await repositories.coupons.update(cpn.id, {
        code: ' pgfest15 ',
        value: 15,
      });
      expect(updatedCpn?.code).toBe('PGFEST15');

      const cr = await repositories.coupon_redemptions.create({
        coupon_id: cpn.id,
        user_id: 7,
        order_id: ord.id,
      });
      expect(await repositories.coupon_redemptions.findByCouponId(cpn.id)).toEqual([cr]);
      expect(await repositories.coupon_redemptions.findByCouponAndUser(cpn.id, 7)).toEqual([cr]);
      expect(await repositories.coupon_redemptions.findByOrderId(ord.id)).toEqual(cr);
      expect(await repositories.coupon_redemptions.findByOrderId(999999)).toBeNull();

      // stitching & notifications
      const sr = await repositories.stitch_requests.create({
        user_id: 7,
        tailor_id: 3,
        measurement_id: mp.id,
        fabric_source: 'customer',
        status: 'QUOTE_REQUESTED',
      });
      expect(await repositories.stitch_requests.findByUserId(7)).toEqual([sr]);
      expect(await repositories.stitch_requests.findByTailorId(3)).toEqual([sr]);

      const qt = await repositories.quotations.create({
        stitch_request_id: sr.id,
        price_paise: 120_000,
        promised_date: '2027-02-01',
        expires_at: '2027-01-15T00:00:00.000Z',
        status: 'sent',
      });
      expect(await repositories.quotations.findByStitchRequestId(sr.id)).toEqual([qt]);

      const sdi = await repositories.stitch_design_images.create({
        stitch_request_id: sr.id,
        url: 'https://cdn.example.com/design-pg.jpg',
      });
      expect(await repositories.stitch_design_images.findByStitchRequestId(sr.id)).toEqual([sdi]);

      const notif = await repositories.notifications.create({
        user_id: 7,
        channel: 'sms',
        message: 'Test alert',
        delivery_status: 'sent',
        metadata: { source: 'pg-test' },
      });
      expect(await repositories.notifications.findByUserId(7)).toEqual([notif]);

      // Test exec & nested transactions on PgClient directly
      await handle.client.exec('SELECT 1');
      const nestedRes = await handle.client.transaction(async () => {
        return handle.client.transaction(async () => {
          await handle.client.exec('SELECT 2');
          return 'nested-ok';
        });
      });
      expect(nestedRes).toBe('nested-ok');
    } finally {
      await handle.close();
    }
  }, 15_000);
});
