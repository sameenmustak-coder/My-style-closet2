import { describe, expect, it } from 'vitest';
import { ConflictError, ValidationError } from '../errors.ts';
import type { RepositoryRegistry } from './interfaces.ts';

const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Reusable contract test suite for every repository interface in 04_Database_Design.md.
 * Run unchanged against the PostgreSQL repository registry in Stage 36.
 */
export function runRepositoryContractTests(
  adapterName: string,
  createRegistry: () => RepositoryRegistry | Promise<RepositoryRegistry>,
): void {
  describe(`Repository contract suite [${adapterName}]`, () => {
    it('REPO-CONTRACT-01: exposes all 37 entities from 04_Database_Design.md', async () => {
      const repos = await createRegistry();
      const expectedEntities = [
        'users',
        'otp_codes',
        'sessions',
        'audit_logs',
        'customer_profiles',
        'addresses',
        'measurement_profiles',
        'carts',
        'cart_items',
        'wishlist_items',
        'sellers',
        'shops',
        'tailors',
        'tailor_services',
        'bank_accounts',
        'payouts',
        'categories',
        'products',
        'product_variants',
        'product_images',
        'reviews',
        'orders',
        'order_items',
        'payments',
        'refunds',
        'shipments',
        'shipment_events',
        'coupons',
        'coupon_redemptions',
        'stitch_requests',
        'quotations',
        'stitch_design_images',
        'stitch_progress',
        'notifications',
        'banners',
        'return_requests',
        'settings',
      ] as const;

      expect(Object.keys(repos).sort()).toEqual([...expectedEntities].sort());
    }, 15_000);

    it('REPO-CONTRACT-02: users supports CRUD, UTC timestamps, immutability, findByEmail, and unique email without requiring phone', async () => {
      const repos = await createRegistry();
      const created = await repos.users.create({
        role: 'customer',
        name: 'Aarohi',
        email: 'Aarohi@Example.com',
        password_hash: 'hash-1',
        status: 'active',
      });

      expect(created.id).toBeGreaterThan(0);
      expect(created.email).toBe('aarohi@example.com');
      expect(created.phone ?? null).toBeNull();
      expect(created.created_at).toMatch(UTC_ISO);
      expect(created.updated_at).toMatch(UTC_ISO);

      // Mutating returned object must not leak into stored state.
      created.name = 'MUTATED';
      const fetched = await repos.users.findById(created.id);
      expect(fetched?.name).toBe('Aarohi');
      expect(await repos.users.findByEmail('aarohi@example.com')).toEqual(fetched);
      expect(await repos.users.findByEmail('AAROHI@example.com')).toEqual(fetched);
      expect(await repos.users.findByEmail('unknown@example.com')).toBeNull();
      expect(await repos.users.findById(999999)).toBeNull();
      expect(await repos.users.update(999999, { name: 'None' })).toBeNull();

      await expect(
        repos.users.create({
          role: 'customer',
          name: 'Duplicate',
          email: 'AAROHI@EXAMPLE.COM',
          password_hash: 'hash-2',
          status: 'active',
        }),
      ).rejects.toThrow(ConflictError);

      const second = await repos.users.create({
        role: 'seller',
        name: 'Meera',
        email: 'meera@example.com',
        password_hash: 'hash-3',
        status: 'active',
      });

      await expect(repos.users.update(second.id, { email: 'aarohi@example.com' })).rejects.toThrow(
        ConflictError,
      );

      const updated = await repos.users.update(second.id, { name: 'Meera Rao' });
      expect(updated?.name).toBe('Meera Rao');
      expect(updated?.id).toBe(second.id);
      expect(await repos.users.count()).toBe(2);
      expect(await repos.users.findAll()).toHaveLength(2);
      expect(await repos.users.findWhere((u) => u.role === 'seller')).toHaveLength(1);
    }, 15_000);

    it('REPO-CONTRACT-03: enforces unique keys and lookup methods for categories, payments, coupons, and settings', async () => {
      const repos = await createRegistry();

      const cat = await repos.categories.create({
        parent_id: null,
        name: 'Kurtis',
        slug: 'kurtis',
      });
      expect(await repos.categories.findBySlug('kurtis')).toEqual(cat);
      expect(await repos.categories.findBySlug('missing')).toBeNull();
      const tempCat = await repos.categories.create({
        parent_id: null,
        name: 'Temp',
        slug: 'temp-cat',
      });
      expect(await repos.categories.delete(tempCat.id)).toBe(true);
      expect(await repos.categories.delete(tempCat.id)).toBe(false);
      await expect(
        repos.categories.create({ parent_id: null, name: 'Dup', slug: 'kurtis' }),
      ).rejects.toThrow(ConflictError);

      const pay = await repos.payments.create({
        order_id: 1,
        method: 'upi',
        status: 'pending',
        gateway_ref: 'gw_ref_001',
        gateway_order_id: 'gw_ord_001',
        amount_paise: 149900,
      });
      expect(await repos.payments.findByOrderId(1)).toEqual([pay]);
      expect(await repos.payments.findByGatewayRef('gw_ref_001')).toEqual(pay);
      expect(await repos.payments.findByGatewayOrderId('gw_ord_001')).toEqual(pay);
      expect(await repos.payments.findByGatewayRef('missing')).toBeNull();
      await expect(
        repos.payments.create({
          order_id: 2,
          method: 'card',
          status: 'pending',
          gateway_ref: 'gw_ref_001',
          amount_paise: 149900,
        }),
      ).rejects.toThrow(ConflictError);

      const coupon = await repos.coupons.create({
        code: 'STYLE10',
        type: 'percent',
        value: 10,
        max_discount_paise: 20000,
        min_order_paise: 50000,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_to: '2027-01-01T00:00:00.000Z',
        usage_limit: 100,
        funded_by: 'platform',
      });
      expect(await repos.coupons.findByCode('STYLE10')).toEqual(coupon);
      expect(await repos.coupons.findByCode('NOPE')).toBeNull();
      await expect(
        repos.coupons.create({
          code: 'STYLE10',
          type: 'flat',
          value: 10000,
          max_discount_paise: 10000,
          min_order_paise: 50000,
          valid_from: '2026-01-01T00:00:00.000Z',
          valid_to: '2027-01-01T00:00:00.000Z',
          usage_limit: 10,
          funded_by: 'seller',
        }),
      ).rejects.toThrow(ConflictError);

      const setting = await repos.settings.create({
        key: 'default_commission_percent',
        value: '10',
      });
      expect(await repos.settings.findByKey('default_commission_percent')).toEqual(setting);
      expect(await repos.settings.findByKey('unknown')).toBeNull();
      await expect(
        repos.settings.create({ key: 'default_commission_percent', value: '12' }),
      ).rejects.toThrow(ConflictError);
    }, 15_000);

    it('REPO-CONTRACT-04: product_variants supports findBySku, findByProductId, and atomic parallel decrementStock on last unit', async () => {
      const repos = await createRegistry();
      const variant = await repos.product_variants.create({
        product_id: 10,
        size: 'M',
        colour: 'Burgundy',
        sku: 'SKU-ROSE-M',
        stock: 1,
      });

      expect(await repos.product_variants.findBySku('SKU-ROSE-M')).toEqual(variant);
      expect(await repos.product_variants.findBySku('NO-SKU')).toBeNull();
      expect(await repos.product_variants.findByProductId(10)).toHaveLength(1);
      await expect(
        repos.product_variants.create({
          product_id: 10,
          size: 'L',
          colour: 'Burgundy',
          sku: 'SKU-ROSE-M',
          stock: 3,
        }),
      ).rejects.toThrow(ConflictError);

      // Invalid decrement quantities rejected
      await expect(repos.product_variants.decrementStock(variant.id, 0)).rejects.toThrow(
        ValidationError,
      );
      await expect(repos.product_variants.decrementStock(variant.id, -2)).rejects.toThrow(
        ValidationError,
      );
      await expect(repos.product_variants.decrementStock(variant.id, 1.5)).rejects.toThrow(
        ValidationError,
      );

      // Two simultaneous buyers racing for the last unit -> exactly one succeeds
      const [buyerA, buyerB] = await Promise.all([
        repos.product_variants.decrementStock(variant.id, 1),
        repos.product_variants.decrementStock(variant.id, 1),
      ]);

      const successes = [buyerA, buyerB].filter((res) => res !== null);
      const failures = [buyerA, buyerB].filter((res) => res === null);

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(successes[0]?.stock).toBe(0);

      const finalState = await repos.product_variants.findById(variant.id);
      expect(finalState?.stock).toBe(0);
      expect(await repos.product_variants.decrementStock(variant.id, 1)).toBeNull();
    }, 15_000);

    it('REPO-CONTRACT-05: supports create/read/update/count across remaining domain entities', async () => {
      const repos = await createRegistry();
      const now = '2026-12-23T00:00:00.000Z';

      await repos.otp_codes.create({ user_id: 1, code_hash: 'h', expires_at: now, attempts: 0 });
      await repos.sessions.create({ user_id: 1, device: 'web', expires_at: now, revoked: false });
      await repos.audit_logs.create({
        user_id: 1,
        action: 'approve',
        entity: 'sellers',
        entity_id: 2,
      });
      await repos.customer_profiles.create({
        user_id: 1,
        birth_date: null,
        preferred_language: 'en',
      });
      const addr = await repos.addresses.create({
        user_id: 1,
        label: 'Home',
        line1: 'MG Road',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
        is_default: true,
      });
      const tempAddr = await repos.addresses.create({
        user_id: 1,
        label: 'Temp',
        line1: 'Station Road',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
        is_default: false,
      });
      expect(await repos.addresses.delete(tempAddr.id)).toBe(true);
      expect(await repos.addresses.delete(tempAddr.id)).toBe(false);
      expect(await repos.addresses.findById(addr.id)).not.toBeNull();
      await repos.measurement_profiles.create({
        user_id: 1,
        label: 'Default',
        measurements: { bust: 34, waist: 28, hip: 36, length: 44 },
        unit: 'inch',
      });
      await repos.carts.create({ user_id: 1 });
      await repos.cart_items.create({ cart_id: 1, variant_id: 1, quantity: 1 });
      await repos.wishlist_items.create({ user_id: 1, product_id: 1 });
      await repos.sellers.create({
        user_id: 2,
        legal_name: 'Meera Studio',
        gstin: null,
        pan: null,
        status: 'pending',
        commission_percent: 10,
      });
      await repos.shops.create({
        seller_id: 1,
        name: 'Meera Thread Studio',
        city: 'Gokak',
        address: 'Main Market',
        logo_url: null,
        active: true,
      });
      await repos.tailors.create({
        user_id: 2,
        status: 'approved',
        turnaround_days: 7,
        service_area: 'Gokak',
        rating_avg: 4.9,
      });
      await repos.tailor_services.create({
        tailor_id: 1,
        garment_type: 'Blouse',
        base_price_paise: 65000,
      });
      const tempSvc = await repos.tailor_services.create({
        tailor_id: 1,
        garment_type: 'TempItem',
        base_price_paise: 50000,
      });
      expect(await repos.tailor_services.delete(tempSvc.id)).toBe(true);
      expect(await repos.tailor_services.delete(tempSvc.id)).toBe(false);
      await repos.bank_accounts.create({
        seller_id: 1,
        account_ref: 'acc_ref_1',
        upi_id: 'meera@upi',
      });
      await repos.payouts.create({
        seller_id: 1,
        gross_paise: 100000,
        commission_paise: 10000,
        tax_deducted_paise: 100,
        net_paise: 89900,
        status: 'pending',
      });
      await repos.products.create({
        shop_id: 1,
        category_id: 1,
        title: 'Ivory Anarkali',
        description: 'Cotton silk',
        price_paise: 249000,
        mrp_paise: 299000,
        gst_percent: 5,
        stitching_available: true,
        status: 'active',
      });
      await repos.product_images.create({
        product_id: 1,
        url: 'https://cdn.example.com/p1.jpg',
        position: 1,
      });
      const tempImg = await repos.product_images.create({
        product_id: 1,
        url: 'https://cdn.example.com/p2.jpg',
        position: 2,
      });
      expect(await repos.product_images.delete(tempImg.id)).toBe(true);
      expect(await repos.product_images.delete(tempImg.id)).toBe(false);
      await repos.reviews.create({ product_id: 1, user_id: 1, rating: 5, comment: 'Lovely fit' });
      await repos.orders.create({
        user_id: 1,
        address_id: 1,
        status: 'PLACED',
        subtotal_paise: 249000,
        discount_paise: 0,
        delivery_paise: 8000,
        tax_paise: 12450,
        total_paise: 269450,
      });
      await repos.order_items.create({
        order_id: 1,
        variant_id: 1,
        shop_id: 1,
        quantity: 1,
        unit_price_paise: 249000,
        commission_paise: 24900,
      });
      await repos.refunds.create({
        payment_id: 1,
        amount_paise: 249000,
        reason: 'Size issue',
        status: 'pending',
      });
      await repos.shipments.create({
        order_id: 1,
        courier: 'LocalCourier',
        tracking_no: 'TRK-1',
        status: 'SHIPPED',
      });
      await repos.shipment_events.create({ shipment_id: 1, status: 'SHIPPED', at: now });
      await repos.coupon_redemptions.create({ coupon_id: 1, user_id: 1, order_id: 1 });
      await repos.stitch_requests.create({
        user_id: 1,
        tailor_id: 1,
        measurement_id: 1,
        fabric_source: 'customer',
        status: 'QUOTE_REQUESTED',
      });
      await repos.quotations.create({
        stitch_request_id: 1,
        price_paise: 150000,
        promised_date: '2027-01-10',
        expires_at: now,
        status: 'sent',
      });
      await repos.stitch_design_images.create({
        stitch_request_id: 1,
        url: 'https://cdn.example.com/d1.jpg',
      });
      await repos.stitch_progress.create({ stitch_request_id: 1, stage: 'CUTTING', at: now });
      await repos.notifications.create({
        user_id: 1,
        channel: 'sms',
        message: 'Order placed',
        delivery_status: 'sent',
      });
      await repos.banners.create({
        title: 'Festive Sale',
        image_url: 'https://cdn.example.com/b1.jpg',
        target_url: null,
        is_paid: false,
        active: true,
      });
      await repos.return_requests.create({
        order_id: 1,
        user_id: 1,
        reason: 'Defective zip',
        photos: [],
        status: 'RETURN_REQUESTED',
        refund_id: null,
      });

      const counts = await Promise.all([
        repos.otp_codes.count(),
        repos.sessions.count(),
        repos.audit_logs.count(),
        repos.customer_profiles.count(),
        repos.addresses.count(),
        repos.measurement_profiles.count(),
        repos.carts.count(),
        repos.cart_items.count(),
        repos.wishlist_items.count(),
        repos.sellers.count(),
        repos.shops.count(),
        repos.tailors.count(),
        repos.tailor_services.count(),
        repos.bank_accounts.count(),
        repos.payouts.count(),
        repos.products.count(),
        repos.product_images.count(),
        repos.reviews.count(),
        repos.orders.count(),
        repos.order_items.count(),
        repos.refunds.count(),
        repos.shipments.count(),
        repos.shipment_events.count(),
        repos.coupon_redemptions.count(),
        repos.stitch_requests.count(),
        repos.quotations.count(),
        repos.stitch_design_images.count(),
        repos.stitch_progress.count(),
        repos.notifications.count(),
        repos.banners.count(),
        repos.return_requests.count(),
      ]);

      expect(counts.every((c) => c === 1)).toBe(true);
    }, 15_000);
  });
}
