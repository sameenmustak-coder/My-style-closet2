import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  validateAttributeValues,
  validateCreateCategory,
  validateUpdateCategory,
} from '../schema/category.schema.ts';
import type { CatalogueService } from '../service/catalogue.service.ts';

function parseCategoryId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid category ID', [
      { field: 'id', message: 'Category ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createCategoryPublicRouter(catalogueService: CatalogueService): Router {
  const router = Router();

  router.get('/', async (_req, res: Response, next: NextFunction) => {
    try {
      const tree = await catalogueService.getCategoryTree();
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      sendSuccess(res, tree);
    } catch (err) {
      next(err);
    }
  });

  router.get('/flat', async (_req, res: Response, next: NextFunction) => {
    try {
      const list = await catalogueService.listFlatCategories();
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      sendSuccess(res, list);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res: Response, next: NextFunction) => {
    try {
      const id = parseCategoryId(req.params.id);
      const node = await catalogueService.getCategoryById(id);
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      sendSuccess(res, node);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createCataloguePublicRouter(catalogueService: CatalogueService): Router {
  const router = Router();

  router.get('/attributes', async (_req, res: Response, next: NextFunction) => {
    try {
      const attrs = await catalogueService.getAttributes();
      sendSuccess(res, attrs);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createAdminCategoryRouter(
  catalogueService: CatalogueService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.post(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = validateCreateCategory(req.body);
        const created = await catalogueService.createCategory(req.auth!.userId, dto);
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
        const id = parseCategoryId(req.params.id);
        const dto = validateUpdateCategory(req.body);
        const updated = await catalogueService.updateCategory(req.auth!.userId, id, dto);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseCategoryId(req.params.id);
        const result = await catalogueService.deleteCategory(req.auth!.userId, id);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createAdminCatalogueAttributesRouter(
  catalogueService: CatalogueService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.put(
    '/attributes/sizes',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const values = validateAttributeValues(req.body, 'sizes', 1, 20);
        const attrs = await catalogueService.updateSizes(req.auth!.userId, values);
        sendSuccess(res, attrs);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/attributes/colours',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const values = validateAttributeValues(req.body, 'colours', 2, 40);
        const attrs = await catalogueService.updateColours(req.auth!.userId, values);
        sendSuccess(res, attrs);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
