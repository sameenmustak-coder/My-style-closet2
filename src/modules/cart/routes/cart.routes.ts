import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type AddCartItemDto,
  addCartItemSchema,
  type UpdateCartItemDto,
  updateCartItemSchema,
} from '../schema/cart.schema.ts';
import type { CartService } from '../service/cart.service.ts';

function parseVariantId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid variant ID', [
      { field: 'variantId', message: 'Variant ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createCartRouter(cartService: CartService, authService: AuthService): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('customer')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const cart = await cartService.getCart(req.auth!.userId);
        sendSuccess(res, cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/items',
    ...guard,
    validateBody(addCartItemSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const { variant_id, quantity } = req.body as AddCartItemDto;
        const cart = await cartService.addItem(req.auth!.userId, variant_id, quantity);
        sendSuccess(res, cart, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/items/:variantId',
    ...guard,
    validateBody(updateCartItemSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const variantId = parseVariantId(req.params.variantId);
        const { quantity } = req.body as UpdateCartItemDto;
        const cart = await cartService.updateItemQuantity(req.auth!.userId, variantId, quantity);
        sendSuccess(res, cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/items/:variantId',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const variantId = parseVariantId(req.params.variantId);
        const cart = await cartService.removeItem(req.auth!.userId, variantId);
        sendSuccess(res, cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const cart = await cartService.clearCart(req.auth!.userId);
        sendSuccess(res, cart);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
