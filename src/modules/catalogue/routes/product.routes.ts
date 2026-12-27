import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type PublicProductFilter,
  validateCreateProduct,
  validateCreateVariant,
  validateUpdateProduct,
  validateUpdateVariant,
} from '../schema/product.schema.ts';
import { validateProductSearchQuery } from '../schema/search.schema.ts';
import type { ProductService } from '../service/product.service.ts';
import type { SearchService } from '../service/search.service.ts';

function parsePositiveId(rawId: string | string[], label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label}`, [
      { field: 'id', message: `${label} must be a positive integer` },
    ]);
  }
  return parsed;
}

function parseOptionalQueryId(raw: unknown, field: string): number | undefined {
  if (raw === undefined || raw === '') {
    return undefined;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${field}`, [
      { field, message: `${field} must be a positive integer` },
    ]);
  }
  return parsed;
}

export function createPublicProductRouter(
  productService: ProductService,
  searchService?: SearchService,
): Router {
  const router = Router();

  if (searchService) {
    router.get('/search', async (req, res: Response, next: NextFunction) => {
      try {
        const query = validateProductSearchQuery(req.query as Record<string, unknown>);
        const result = await searchService.searchProducts(query);
        res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
        sendSuccess(res, result.items, 200, result.meta);
      } catch (err) {
        next(err);
      }
    });
  }

  router.get('/', async (req, res: Response, next: NextFunction) => {
    try {
      const filter: PublicProductFilter = {
        category_id: parseOptionalQueryId(req.query.category_id, 'category_id'),
        shop_id: parseOptionalQueryId(req.query.shop_id, 'shop_id'),
      };
      const products = await productService.listPublicProducts(filter);
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      sendSuccess(res, products);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res: Response, next: NextFunction) => {
    try {
      const id = parsePositiveId(req.params.id, 'product ID');
      const product = await productService.getPublicProductById(id);
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      sendSuccess(res, product);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createSellerProductRouter(
  productService: ProductService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('seller')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const products = await productService.listSellerProducts(req.auth!.userId);
        sendSuccess(res, products);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bulk-update',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = req.body as Record<string, unknown>;
        if (!body || typeof body !== 'object') {
          throw new ValidationError('Invalid bulk update payload');
        }
        const result = await productService.bulkUpdateStockAndPrices(req.auth!.userId, {
          products: Array.isArray(body.products) ? (body.products as any) : undefined,
          variants: Array.isArray(body.variants) ? (body.variants as any) : undefined,
        });
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveId(req.params.id, 'product ID');
        const product = await productService.getSellerProductById(req.auth!.userId, id);
        sendSuccess(res, product);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = validateCreateProduct(req.body);
        const created = await productService.createProduct(req.auth!.userId, dto);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveId(req.params.id, 'product ID');
        const dto = validateUpdateProduct(req.body);
        const updated = await productService.updateProduct(req.auth!.userId, id, dto);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/hide',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveId(req.params.id, 'product ID');
        const hidden = await productService.hideProduct(req.auth!.userId, id);
        sendSuccess(res, hidden);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/variants',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const dto = validateCreateVariant(req.body);
        const created = await productService.addVariant(req.auth!.userId, productId, dto);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/variants/:variantId',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const variantId = parsePositiveId(req.params.variantId, 'variant ID');
        const dto = validateUpdateVariant(req.body);
        const updated = await productService.updateVariant(
          req.auth!.userId,
          productId,
          variantId,
          dto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
