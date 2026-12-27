import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  createAddressSchema,
  updateAddressSchema,
  updateProfileSchema,
} from '../schema/customer.schema.ts';
import type { CustomerService } from '../service/customer.service.ts';

function parseAddressId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid address ID', [
      { field: 'id', message: 'Address ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createCustomerRouter(
  customerService: CustomerService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('customer')];

  router.get(
    '/profile',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await customerService.getProfile(req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/profile',
    ...guard,
    validateBody(updateProfileSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await customerService.updateProfile(req.auth!.userId, req.body);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/addresses',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const addresses = await customerService.listAddresses(req.auth!.userId);
        sendSuccess(res, addresses);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/addresses/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseAddressId(req.params.id);
        const address = await customerService.getAddress(req.auth!.userId, id);
        sendSuccess(res, address);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/addresses',
    ...guard,
    validateBody(createAddressSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const address = await customerService.addAddress(req.auth!.userId, req.body);
        sendSuccess(res, address, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/addresses/:id',
    ...guard,
    validateBody(updateAddressSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseAddressId(req.params.id);
        const address = await customerService.updateAddress(req.auth!.userId, id, req.body);
        sendSuccess(res, address);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/addresses/:id/default',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseAddressId(req.params.id);
        const address = await customerService.setDefaultAddress(req.auth!.userId, id);
        sendSuccess(res, address);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/addresses/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseAddressId(req.params.id);
        const result = await customerService.deleteAddress(req.auth!.userId, id);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
