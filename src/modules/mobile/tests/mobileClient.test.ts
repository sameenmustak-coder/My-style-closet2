import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MobileApiClient,
  MobileApiError,
  type FetchLike,
} from '../../../../mobile/src/api/client.ts';
import { formatPaise, MOBILE_COLORS } from '../../../../mobile/src/theme/tokens.ts';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig, LocalDiskImageStorage } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function createSupertestFetch(app: ReturnType<typeof createApp>): FetchLike {
  return async (url, init) => {
    const apiPath = new URL(url).pathname + new URL(url).search;
    const method = (init?.method ?? 'GET').toLowerCase() as
      'get' | 'post' | 'patch' | 'put' | 'delete';
    let req = request(app)[method](apiPath);
    if (init?.headers) {
      for (const [k, v] of Object.entries(init.headers)) {
        req = req.set(k, v);
      }
    }
    if (init?.body !== undefined) {
      req = req.send(JSON.parse(init.body) as object);
    }
    const res = await req;
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      json: async () => res.body,
    };
  };
}

describe('Stage 34: Android App (TECH 1, 9; PRD 1.5)', () => {
  it('CONF-MOB-01: Expo config meets Google Play Android API 36+ and minSdk 24 (Android 7.0+) with all required screens', () => {
    const appJson = JSON.parse(readFileSync(path.resolve('mobile/app.json'), 'utf8')) as {
      expo: {
        android: { package: string; permissions: string[] };
        plugins: Array<string | [string, { android?: Record<string, unknown> }]>;
        extra: { targetAndroidApiLevel: number };
      };
    };
    const pkgJson = JSON.parse(readFileSync(path.resolve('mobile/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const easJson = JSON.parse(readFileSync(path.resolve('mobile/eas.json'), 'utf8')) as {
      build: { production: { android: { buildType: string } } };
    };

    expect(pkgJson.dependencies.expo).toMatch(/^~54\./);
    expect(appJson.expo.android.package).toBe('in.mystylecloset.app');
    expect(appJson.expo.extra.targetAndroidApiLevel).toBeGreaterThanOrEqual(36);
    expect(easJson.build.production.android.buildType).toBe('app-bundle');

    const buildProps = appJson.expo.plugins.find(
      (p): p is [string, { android?: Record<string, unknown> }] =>
        Array.isArray(p) && p[0] === 'expo-build-properties',
    );
    expect(buildProps?.[1].android?.compileSdkVersion).toBe(36);
    expect(buildProps?.[1].android?.targetSdkVersion).toBe(36);
    expect(buildProps?.[1].android?.minSdkVersion).toBe(24);

    for (const file of [
      'mobile/App.tsx',
      'mobile/src/screens/BrowseScreen.tsx',
      'mobile/src/screens/CartCheckoutScreen.tsx',
      'mobile/src/screens/OrderTrackingScreen.tsx',
      'mobile/src/screens/StitchingScreen.tsx',
      'mobile/src/screens/SellerBasicsScreen.tsx',
    ]) {
      expect(existsSync(path.resolve(file))).toBe(true);
    }
  });

  it('UNIT-MOB-01: formats currency using shared tokens and surfaces structured API errors', async () => {
    expect(MOBILE_COLORS.wine).toBe('#722f37');
    expect(formatPaise(249_000)).toBe('₹2,490');
    expect(formatPaise(134_850)).toBe('₹1,348.50');

    const client = new MobileApiClient({
      baseUrl: 'https://api.mystylecloset.in/api/v1/',
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' },
        }),
      }),
    });
    expect(client.getAccessToken()).toBeNull();
    await expect(client.login('wrong@example.com', 'wrong')).rejects.toBeInstanceOf(
      MobileApiError,
    );
  });

  it('E2E-MOB-01: runs core customer journey (browse, cart, checkout, tracking, stitching) and seller basics against /api/v1', async () => {
    const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-mob-test-'));
    tempDirs.push(storageDir);
    const imageStorage = new LocalDiskImageStorage({
      rootDir: storageDir,
      publicBaseUrl: '/api/v1/media',
      maxBytes: 1_048_576,
    });

    const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
    const repositories = createRepositories(config);
    const authService = new AuthService({
      repos: pickAuthRepositories(repositories),
      otpProvider: new FakeOtpProvider(),
      config: {
        tokenSecret: 'stage-34-mobile-e2e-secret',
        accessTokenTtlSeconds: 900,
        refreshTokenTtlSeconds: 604_800,
        otpTtlSeconds: 300,
        otpMaxAttempts: 3,
        loginMaxAttempts: 5,
        loginLockoutMs: 900_000,
      },
    });
    const app = createApp({ config, repositories, authService, imageStorage });
    const fetchImpl = createSupertestFetch(app);

    // Seed approved seller, shop, category, product & variant
    const sellerAuth = await authService.register({
      name: 'Gokak Silks',
      email: 'gokaksilks-mob@example.com',
      password: 'Password123!',
      role: 'seller',
      device: 'android',
    });
    const sellerRec = (
      await repositories.sellers.findWhere((s) => s.user_id === sellerAuth.user.id)
    )[0]!;
    await repositories.sellers.update(sellerRec.id, {
      legal_name: 'Gokak Silks',
      status: 'approved',
      commission_percent: 10,
    });
    const shop = await repositories.shops.create({
      seller_id: sellerRec.id,
      name: 'Gokak Silks',
      city: 'Gokak',
      address: 'Market Road',
      logo_url: null,
      active: true,
    });
    const category = await repositories.categories.create({
      parent_id: null,
      name: 'Sarees',
      slug: 'sarees',
    });
    const product = await repositories.products.create({
      shop_id: shop.id,
      category_id: category.id,
      title: 'Kanjivaram Festive Saree',
      description: 'Pure silk festive weave',
      price_paise: 250_000,
      mrp_paise: 300_000,
      gst_percent: 5,
      stitching_available: true,
      status: 'active',
    });
    const variant = await repositories.product_variants.create({
      product_id: product.id,
      size: 'Free',
      colour: 'Maroon',
      sku: 'MOB-SAR-01',
      stock: 10,
    });

    // Customer journey via MobileApiClient
    const mobileCustomer = new MobileApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      fetchImpl,
    });
    const custSession = await mobileCustomer.register({
      name: 'Kavya Kulkarni',
      email: 'kavya-mob@example.com',
      password: 'Password123!',
    });
    expect(custSession.user.role).toBe('customer');

    await mobileCustomer.getHome();
    const searchRes = await mobileCustomer.searchProducts({ q: 'Kanjivaram' });
    expect(searchRes.items.length).toBeGreaterThanOrEqual(1);
    await mobileCustomer.getProductDetail(product.id);

    const address = await mobileCustomer.addAddress({
      label: 'Home',
      line1: '12 Main Road',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
      is_default: true,
    });
    expect((await mobileCustomer.listAddresses()).length).toBe(1);

    await mobileCustomer.addToCart(variant.id, 1);
    await mobileCustomer.getCart();

    const placed = await mobileCustomer.placeOrder({ address_id: address.id });
    const orderId = placed.orders[0]!.order.id;
    expect(placed.orders[0]!.order.status).toBe('PLACED');

    const orders = await mobileCustomer.listOrders();
    expect(orders.length).toBeGreaterThanOrEqual(1);
    await mobileCustomer.getOrderDetail(orderId);
    await mobileCustomer.listNotifications();
    await mobileCustomer.listStitchRequests();
    await mobileCustomer.listMeasurements();

    // Seller basics via MobileApiClient
    const mobileSeller = new MobileApiClient({
      baseUrl: 'http://localhost:3000/api/v1',
      fetchImpl,
    });
    await mobileSeller.login('gokaksilks-mob@example.com', 'Password123!');
    const sellerDash = await mobileSeller.getSellerDashboard();
    expect(
      (sellerDash as { earnings: { gross_sales_paise: number } }).earnings.gross_sales_paise,
    ).toBe(250_000);
    const slip = await mobileSeller.getSellerPackingSlip(orderId);
    expect((slip as { order_id: number }).order_id).toBe(orderId);
  });
});
