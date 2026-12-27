import path from 'node:path';
import express, { type Express, type Request, type RequestHandler } from 'express';
import { pickAuthRepositories } from './modules/auth/repository/auth.repository.ts';
import { createAuthRouter } from './modules/auth/routes/auth.routes.ts';
import { loadAuthConfig } from './modules/auth/schema/auth.schema.ts';
import { AuthService } from './modules/auth/service/auth.service.ts';
import { FakeOtpProvider } from './modules/auth/service/otp.provider.ts';
import { pickCartRepositories } from './modules/cart/repository/cart.repository.ts';
import { createCartRouter } from './modules/cart/routes/cart.routes.ts';
import { CartService } from './modules/cart/service/cart.service.ts';
import { pickCatalogueRepositories } from './modules/catalogue/repository/catalogue.repository.ts';
import {
  createAdminCatalogueAttributesRouter,
  createAdminCategoryRouter,
  createCataloguePublicRouter,
  createCategoryPublicRouter,
} from './modules/catalogue/routes/catalogue.routes.ts';
import {
  createMediaRouter,
  createSellerProductImageRouter,
} from './modules/catalogue/routes/image.routes.ts';
import {
  createPublicProductRouter,
  createSellerProductRouter,
} from './modules/catalogue/routes/product.routes.ts';
import { loadImageStorageConfig } from './modules/catalogue/schema/image.schema.ts';
import { CatalogueService } from './modules/catalogue/service/catalogue.service.ts';
import { ImageService } from './modules/catalogue/service/image.service.ts';
import { ProductService } from './modules/catalogue/service/product.service.ts';
import { SearchService } from './modules/catalogue/service/search.service.ts';
import { pickCustomerRepositories } from './modules/customer/repository/customer.repository.ts';
import { createCustomerRouter } from './modules/customer/routes/customer.routes.ts';
import { CustomerService } from './modules/customer/service/customer.service.ts';
import { createHealthRouter } from './modules/health/routes/health.routes.ts';
import { HealthService } from './modules/health/service/health.service.ts';
import { pickMeasurementRepositories } from './modules/measurements/repository/measurement.repository.ts';
import {
  createCustomerMeasurementRouter,
  createPublicMeasurementGuideRouter,
} from './modules/measurements/routes/measurement.routes.ts';
import { MeasurementService } from './modules/measurements/service/measurement.service.ts';
import { pickOfferRepositories } from './modules/offers/repository/offer.repository.ts';
import {
  createAdminOfferRouter,
  createPublicOfferRouter,
  createSellerOfferRouter,
} from './modules/offers/routes/offer.routes.ts';
import { OfferService } from './modules/offers/service/offer.service.ts';
import { pickOrderRepositories } from './modules/orders/repository/order.repository.ts';
import { createOrderRouter } from './modules/orders/routes/order.routes.ts';
import { OrderService } from './modules/orders/service/order.service.ts';
import {
  type PaymentGateway,
  SandboxPaymentGateway,
} from './modules/payments/gateway/payment.gateway.ts';
import { pickPaymentRepositories } from './modules/payments/repository/payment.repository.ts';
import { createPaymentRouter } from './modules/payments/routes/payment.routes.ts';
import { loadPaymentConfig } from './modules/payments/schema/payment.schema.ts';
import { PaymentService } from './modules/payments/service/payment.service.ts';
import { pickPricingRepositories } from './modules/pricing/repository/pricing.repository.ts';
import {
  createAdminPricingSettingsRouter,
  createPricingRouter,
} from './modules/pricing/routes/pricing.routes.ts';
import { PricingService } from './modules/pricing/service/pricing.service.ts';
import { pickSellerRepositories } from './modules/sellers/repository/seller.repository.ts';
import {
  createAdminSellerRouter,
  createSellerRouter,
} from './modules/sellers/routes/seller.routes.ts';
import { RepositoryNotificationHook } from './modules/sellers/service/notification.hook.ts';
import { SellerService } from './modules/sellers/service/seller.service.ts';
import { pickStorefrontRepositories } from './modules/storefront/repository/storefront.repository.ts';
import { createHomeRouter } from './modules/storefront/routes/home.routes.ts';
import { HomeService } from './modules/storefront/service/home.service.ts';
import { pickStitchingRepositories } from './modules/stitching/repository/stitching.repository.ts';
import {
  createStitchingRouter,
  createTailorStitchingRouter,
} from './modules/stitching/routes/stitching.routes.ts';
import { StitchingService } from './modules/stitching/service/stitching.service.ts';
import { pickTailorRepositories } from './modules/tailors/repository/tailor.repository.ts';
import {
  createAdminTailorRouter,
  createTailorRouter,
} from './modules/tailors/routes/tailor.routes.ts';
import { TailorService } from './modules/tailors/service/tailor.service.ts';
import { pickWishlistRepositories } from './modules/wishlist/repository/wishlist.repository.ts';
import { createWishlistRouter } from './modules/wishlist/routes/wishlist.routes.ts';
import { WishlistService } from './modules/wishlist/service/wishlist.service.ts';
import { pickReviewRepositories } from './modules/reviews/repository/review.repository.ts';
import { createReviewRouter } from './modules/reviews/routes/review.routes.ts';
import { ReviewService } from './modules/reviews/service/review.service.ts';
import { pickShippingRepositories } from './modules/shipping/repository/shipping.repository.ts';
import { createShippingRouter } from './modules/shipping/routes/shipping.routes.ts';
import { loadShippingConfig } from './modules/shipping/schema/shipping.schema.ts';
import { ShippingService } from './modules/shipping/service/shipping.service.ts';
import { pickNotificationRepositories } from './modules/notifications/repository/notification.repository.ts';
import { createNotificationRouter } from './modules/notifications/routes/notification.routes.ts';
import { NotificationService } from './modules/notifications/service/notification.service.ts';
import { pickDashboardRepositories } from './modules/dashboard/repository/dashboard.repository.ts';
import { createDashboardRouter } from './modules/dashboard/routes/dashboard.routes.ts';
import { DashboardService } from './modules/dashboard/service/dashboard.service.ts';
import { pickAdminRepositories } from './modules/admin/repository/admin.repository.ts';
import { createAdminPanelRouter } from './modules/admin/routes/admin.routes.ts';
import { AdminService } from './modules/admin/service/admin.service.ts';
import { pickOwnProductsRepositories } from './modules/own-products/repository/ownProducts.repository.ts';
import { createOwnProductsRouter } from './modules/own-products/routes/ownProducts.routes.ts';
import { OwnProductsService } from './modules/own-products/service/ownProducts.service.ts';
import {
  FakeCourierGateway,
  type CourierGateway,
} from './modules/shipping/gateway/courier.gateway.ts';
import {
  type AppConfig,
  createErrorHandler,
  createImageStorage,
  createLogger,
  createRateLimiter,
  createRepositories,
  createRequestLoggerMiddleware,
  createSecurityHeadersMiddleware,
  type ImageStorage,
  loadConfig,
  type Logger,
  MonitoringCollector,
  notFoundHandler,
  type RepositoryRegistry,
} from './shared/index.ts';

export interface CreateAppOptions {
  mountNotFound?: boolean;
  config?: AppConfig;
  logger?: Logger;
  rateLimiter?: RequestHandler;
  authRateLimiter?: RequestHandler;
  repositories?: RepositoryRegistry;
  authService?: AuthService;
  sellerService?: SellerService;
  tailorService?: TailorService;
  catalogueService?: CatalogueService;
  productService?: ProductService;
  imageStorage?: ImageStorage;
  imageService?: ImageService;
  searchService?: SearchService;
  homeService?: HomeService;
  wishlistService?: WishlistService;
  cartService?: CartService;
  offerService?: OfferService;
  pricingService?: PricingService;
  measurementService?: MeasurementService;
  stitchingService?: StitchingService;
  orderService?: OrderService;
  paymentGateway?: PaymentGateway;
  paymentService?: PaymentService;
  shippingService?: ShippingService;
  courierGateway?: CourierGateway;
  reviewService?: ReviewService;
  notificationService?: NotificationService;
  dashboardService?: DashboardService;
  adminService?: AdminService;
  ownProductsService?: OwnProductsService;
  monitoring?: MonitoringCollector;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const config = options?.config ?? loadConfig();
  const logger = options?.logger ?? createLogger({ level: config.logLevel });
  const mountNotFound = options?.mountNotFound ?? true;
  const repositories = options?.repositories ?? createRepositories(config);
  const authService =
    options?.authService ??
    new AuthService({
      repos: pickAuthRepositories(repositories),
      otpProvider: new FakeOtpProvider(),
      config: loadAuthConfig(),
    });
  const customerService = new CustomerService(pickCustomerRepositories(repositories));
  const sellerService =
    options?.sellerService ??
    new SellerService({
      repos: pickSellerRepositories(repositories),
      notificationHook: new RepositoryNotificationHook(repositories.notifications),
    });
  const tailorService =
    options?.tailorService ?? new TailorService(pickTailorRepositories(repositories));
  const catalogueRepos = pickCatalogueRepositories(repositories);
  const catalogueService = options?.catalogueService ?? new CatalogueService(catalogueRepos);
  const productService =
    options?.productService ?? new ProductService({ repos: catalogueRepos, sellerService });
  const searchService =
    options?.searchService ?? new SearchService({ repos: catalogueRepos, sellerService });
  const homeService =
    options?.homeService ??
    new HomeService({ repos: pickStorefrontRepositories(repositories), sellerService });
  const imageStorage =
    options?.imageStorage ??
    createImageStorage(loadImageStorageConfig(process.env, config.apiPrefix));
  const imageService =
    options?.imageService ?? new ImageService({ repos: catalogueRepos, storage: imageStorage });
  const wishlistService =
    options?.wishlistService ??
    new WishlistService({ repos: pickWishlistRepositories(repositories), sellerService });
  const cartService =
    options?.cartService ??
    new CartService({ repos: pickCartRepositories(repositories), sellerService });
  const offerService =
    options?.offerService ?? new OfferService({ repos: pickOfferRepositories(repositories) });
  const pricingService =
    options?.pricingService ??
    new PricingService({
      repos: pickPricingRepositories(repositories),
      offerService,
    });
  const measurementService =
    options?.measurementService ??
    new MeasurementService(pickMeasurementRepositories(repositories));
  const stitchingService =
    options?.stitchingService ??
    new StitchingService({
      repos: pickStitchingRepositories(repositories),
      tailorService,
      measurementService,
      customerService,
      imageStorage,
    });
  const orderService =
    options?.orderService ??
    new OrderService({
      repos: pickOrderRepositories(repositories),
      customerService,
      cartService,
      productService,
      sellerService,
      pricingService,
      offerService,
      stitchingService,
    });
  const paymentConfig = loadPaymentConfig();
  const paymentGateway =
    options?.paymentGateway ?? new SandboxPaymentGateway(paymentConfig.webhookSecret);
  const paymentService =
    options?.paymentService ??
    new PaymentService({
      repos: pickPaymentRepositories(repositories),
      orderService,
      pricingService,
      gateway: paymentGateway,
    });
  orderService.setPaymentReader(paymentService);
  const courierGateway = options?.courierGateway ?? new FakeCourierGateway();
  const shippingConfig = loadShippingConfig();
  const shippingService =
    options?.shippingService ??
    new ShippingService({
      repos: pickShippingRepositories(repositories),
      orderService,
      sellerService,
      courierGateway,
      webhookSecret: shippingConfig.webhookSecret,
    });
  const reviewService =
    options?.reviewService ?? new ReviewService(pickReviewRepositories(repositories));
  const notificationService =
    options?.notificationService ??
    new NotificationService(pickNotificationRepositories(repositories));
  const dashboardService =
    options?.dashboardService ?? new DashboardService(pickDashboardRepositories(repositories));
  const adminService =
    options?.adminService ?? new AdminService(pickAdminRepositories(repositories));
  const ownProductsService =
    options?.ownProductsService ??
    new OwnProductsService(pickOwnProductsRepositories(repositories));
  const apiRateLimiter =
    options?.rateLimiter ??
    createRateLimiter({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMax,
    });
  const authRateLimiter =
    options?.authRateLimiter ??
    createRateLimiter({
      windowMs: 15 * 60_000,
      max: config.nodeEnv === 'test' ? Math.max(config.rateLimitMax, 200) : 15,
    });

  const monitoring =
    options?.monitoring ?? new MonitoringCollector({ storage: config.storageMode, logger });
  const healthService = new HealthService({
    getStorageMode: () => config.storageMode,
    getTimestamp: () => new Date().toISOString(),
  });
  const healthRouter = createHealthRouter({
    service: healthService,
    checkReady: async () => {
      await repositories.settings.count();
      return true;
    },
    monitoring,
  });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(createSecurityHeadersMiddleware({ isProduction: config.nodeEnv === 'production' }));
  app.use(createRequestLoggerMiddleware(logger));
  app.use(monitoring.middleware());
  app.use(
    express.json({
      limit: config.bodyLimit,
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  app.use((req, res, next) => {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      notFoundHandler(req, res, next);
      return;
    }

    const normalizedPath = path.posix.normalize(decodedPath);
    const isBlockedRootArtifact =
      /^\/(?:server\.(?:ts|js)|package(?:-lock)?\.json|bun\.lock|tsconfig\.json|vitest\.config\.ts|vite\.config\.ts|eslint\.config\.mjs|docker-compose\.yml|Dockerfile|metadata\.json)$/i.test(
        normalizedPath,
      );
    const isBlockedInternalPrefix =
      /^\/(?:\.data|\.env(?:\..*)?|\.git(?:hub|ignore|attributes)?|\.prettier(?:rc\.json|ignore)|\.DS_Store|\.vitest|\.aistudio|assets\/aistudio|docs|deploy|scripts|mobile|web)(?:\/|$)/i.test(
        normalizedPath,
      );
    const isBlockedSourceMap = !normalizedPath.startsWith('/api') && /\.map$/i.test(normalizedPath);
    const isUnknownWellKnown =
      normalizedPath.startsWith('/.well-known/') && normalizedPath !== '/.well-known/security.txt';

    if (
      isBlockedRootArtifact ||
      isBlockedInternalPrefix ||
      isBlockedSourceMap ||
      isUnknownWellKnown
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      notFoundHandler(req, res, next);
      return;
    }
    next();
  });

  app.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .send(
        [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /health',
          'Disallow: /.well-known/',
          'Sitemap: /sitemap.xml',
          '',
        ].join('\n'),
      );
  });

  app.get('/sitemap.xml', (req, res) => {
    const rawAppUrl = process.env.APP_URL?.trim();
    let origin = 'https://mystylecloset.in';
    if (rawAppUrl) {
      try {
        const parsed = new URL(rawAppUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          origin = parsed.origin;
        }
      } catch {
        // Fallback to safe canonical origin when APP_URL is unset or non-URL placeholder
      }
    } else {
      const host = req.get('host');
      if (host && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(host)) {
        const proto = req.protocol === 'https' ? 'https' : 'http';
        origin = `${proto}://${host}`;
      }
    }

    const xmlSafeOrigin = origin.replace(/[&<>"']/g, '');
    res
      .type('application/xml; charset=utf-8')
      .set('Cache-Control', 'public, max-age=300')
      .send(
        [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          '  <url>',
          `    <loc>${xmlSafeOrigin}/</loc>`,
          '    <changefreq>daily</changefreq>',
          '    <priority>1.0</priority>',
          '  </url>',
          '</urlset>',
          '',
        ].join('\n'),
      );
  });

  app.get('/favicon.ico', (_req, res) => {
    res
      .type('image/svg+xml; charset=utf-8')
      .set('Cache-Control', 'public, max-age=86400')
      .send(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#4A292F"/><text x="32" y="42" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="700" fill="#FFF8F0">M</text></svg>',
      );
  });

  app.get('/.well-known/security.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .send(
        [
          'Contact: mailto:security@mystylecloset.in',
          'Expires: 2027-12-31T23:59:59.000Z',
          'Preferred-Languages: en',
          'Canonical: /.well-known/security.txt',
          '',
        ].join('\n'),
      );
  });

  app.get('/llms.txt', (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .send(
        [
          '# MY STYLE CLOSET',
          '> Multi-vendor women’s fashion marketplace and bespoke tailoring platform.',
          '',
          '## Storefront & Catalog Discovery',
          '- Browse ready-made collections & search catalog: /#products',
          '- Browse categories: /#categories',
          '- Discover verified tailors & boutiques: /#tailors',
          '- Custom stitching studio: /#studio',
          '',
          '## Agent Safety Boundaries',
          '- Browser agents may assist with product search, catalog inspection, cart updates, and route navigation.',
          '- Payment settlement, shipping addresses, OTP/password entry, and final order confirmation require human action in checkout.',
        ].join('\n'),
      );
  });

  app.use('/health', apiRateLimiter, healthRouter);
  app.use(`${config.apiPrefix}/health`, apiRateLimiter, healthRouter);
  app.use(
    `${config.apiPrefix}/auth`,
    apiRateLimiter,
    createAuthRouter(authService, authRateLimiter, {
      enableDemoLogin: config.nodeEnv !== 'production',
    }),
  );
  app.use(
    `${config.apiPrefix}/measurements`,
    apiRateLimiter,
    createPublicMeasurementGuideRouter(measurementService),
  );
  app.use(
    `${config.apiPrefix}/customer/measurements`,
    apiRateLimiter,
    createCustomerMeasurementRouter(measurementService, authService),
  );
  app.use(
    `${config.apiPrefix}/customer`,
    apiRateLimiter,
    createCustomerRouter(customerService, authService),
  );
  app.use(
    `${config.apiPrefix}/stitching/tailor`,
    apiRateLimiter,
    createTailorStitchingRouter(stitchingService, authService),
  );
  app.use(
    `${config.apiPrefix}/stitching`,
    apiRateLimiter,
    createStitchingRouter(stitchingService, authService, imageStorage.maxBytes),
  );
  app.use(
    `${config.apiPrefix}/sellers`,
    apiRateLimiter,
    createSellerRouter(sellerService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/sellers`,
    apiRateLimiter,
    createAdminSellerRouter(sellerService, authService),
  );
  app.use(
    `${config.apiPrefix}/tailors`,
    apiRateLimiter,
    createTailorRouter(tailorService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/tailors`,
    apiRateLimiter,
    createAdminTailorRouter(tailorService, authService),
  );
  app.use(
    `${config.apiPrefix}/categories`,
    apiRateLimiter,
    createCategoryPublicRouter(catalogueService),
  );
  app.use(
    `${config.apiPrefix}/catalogue`,
    apiRateLimiter,
    createCataloguePublicRouter(catalogueService),
  );
  app.use(
    `${config.apiPrefix}/admin/categories`,
    apiRateLimiter,
    createAdminCategoryRouter(catalogueService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/catalogue`,
    apiRateLimiter,
    createAdminCatalogueAttributesRouter(catalogueService, authService),
  );
  app.use(
    `${config.apiPrefix}/products`,
    apiRateLimiter,
    createPublicProductRouter(productService, searchService),
  );
  app.use(
    `${config.apiPrefix}/seller/products`,
    apiRateLimiter,
    createSellerProductRouter(productService, authService),
    createSellerProductImageRouter(imageService, authService, imageStorage.maxBytes),
  );
  app.use(`${config.apiPrefix}/media`, apiRateLimiter, createMediaRouter(imageStorage));
  app.use(`${config.apiPrefix}/home`, apiRateLimiter, createHomeRouter(homeService));
  app.use(
    `${config.apiPrefix}/wishlist`,
    apiRateLimiter,
    createWishlistRouter(wishlistService, authService),
  );
  app.use(`${config.apiPrefix}/cart`, apiRateLimiter, createCartRouter(cartService, authService));
  app.use(
    `${config.apiPrefix}/orders`,
    apiRateLimiter,
    createOrderRouter(orderService, authService),
  );
  app.use(
    `${config.apiPrefix}/payments`,
    apiRateLimiter,
    createPaymentRouter(paymentService, authService),
  );
  app.use(
    `${config.apiPrefix}/offers`,
    apiRateLimiter,
    createPublicOfferRouter(offerService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/coupons`,
    apiRateLimiter,
    createAdminOfferRouter(offerService, authService),
  );
  app.use(
    `${config.apiPrefix}/seller/coupons`,
    apiRateLimiter,
    createSellerOfferRouter(offerService, authService),
  );
  app.use(
    `${config.apiPrefix}/pricing`,
    apiRateLimiter,
    createPricingRouter(pricingService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/settings`,
    apiRateLimiter,
    createAdminPricingSettingsRouter(pricingService, authService),
  );
  app.use(
    `${config.apiPrefix}/shipping`,
    apiRateLimiter,
    createShippingRouter(shippingService, authService),
  );
  app.use(
    `${config.apiPrefix}/reviews`,
    apiRateLimiter,
    createReviewRouter(reviewService, authService),
  );
  app.use(
    `${config.apiPrefix}/notifications`,
    apiRateLimiter,
    createNotificationRouter(notificationService, authService),
  );
  app.use(
    `${config.apiPrefix}/dashboard`,
    apiRateLimiter,
    createDashboardRouter(dashboardService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin/own-products`,
    apiRateLimiter,
    createOwnProductsRouter(ownProductsService, authService),
  );
  app.use(
    `${config.apiPrefix}/admin`,
    apiRateLimiter,
    createAdminPanelRouter(adminService, authService),
  );

  if (mountNotFound) {
    app.use('/api', apiRateLimiter, notFoundHandler);
    app.use(notFoundHandler);
  } else {
    app.use('/api', apiRateLimiter, notFoundHandler);
  }

  app.use(createErrorHandler(logger));

  return app;
}
