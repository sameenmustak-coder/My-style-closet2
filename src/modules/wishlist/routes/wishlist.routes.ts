import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import { addWishlistItemSchema } from '../schema/wishlist.schema.ts';
import type { WishlistService } from '../service/wishlist.service.ts';

function parseProductId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid product ID', [
      { field: 'productId', message: 'Product ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createWishlistRouter(
  wishlistService: WishlistService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('customer')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await wishlistService.listItems(req.auth!.userId);
        sendSuccess(res, items);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    ...guard,
    validateBody(addWishlistItemSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { product_id } = req.body as { product_id: number };
        const item = await wishlistService.addItem(req.auth!.userId, product_id);
        sendSuccess(res, item, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:productId',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parseProductId(req.params.productId);
        const result = await wishlistService.removeItem(req.auth!.userId, productId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
