import { type NextFunction, type Response, Router } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  createOwnProductSchema,
  updateOwnProductCostSchema,
} from '../schema/ownProducts.schema.ts';
import type { OwnProductsService } from '../service/ownProducts.service.ts';

function parsePositiveId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid product id');
  }
  return parsed;
}

export function createOwnProductsRouter(
  ownProductsService: OwnProductsService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.get(
    '/',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await ownProductsService.listOwnProducts();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    ...guard,
    validateBody(createOwnProductSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await ownProductsService.createOwnProduct(req.auth!.userId, req.body);
        sendSuccess(res, data, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:productId/cost',
    ...guard,
    validateBody(updateOwnProductCostSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.productId);
        const data = await ownProductsService.updateOwnProductCost(
          req.auth!.userId,
          productId,
          req.body.cost_paise,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/margins',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await ownProductsService.getMarginReport();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
