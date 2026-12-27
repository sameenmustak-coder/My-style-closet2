import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CreateAdminOfferDto,
  createAdminOfferSchema,
  type CreateSellerOfferDto,
  createSellerOfferSchema,
  type EvaluateOfferRequestDto,
  evaluateOfferSchema,
  type OfferStatusDto,
  offerStatusSchema,
  type UpdateAdminOfferDto,
  updateAdminOfferSchema,
} from '../schema/offer.schema.ts';
import type { OfferService } from '../service/offer.service.ts';

function parseOfferId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid coupon ID', [
      { field: 'id', message: 'Coupon ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createPublicOfferRouter(
  offerService: OfferService,
  authService: AuthService,
): Router {
  const router = Router();

  router.get('/active', async (_req, res: Response, next: NextFunction) => {
    try {
      const offers = await offerService.listActivePublicOffers();
      sendSuccess(res, offers);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/evaluate',
    requireAuth(authService),
    requireRole('customer'),
    validateBody(evaluateOfferSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await offerService.evaluateOffer(
          req.auth!.userId,
          req.body as EvaluateOfferRequestDto,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createAdminOfferRouter(
  offerService: OfferService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.get('/', ...guard, async (_req, res: Response, next: NextFunction) => {
    try {
      const offers = await offerService.listAdminOffers();
      sendSuccess(res, offers);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    ...guard,
    validateBody(createAdminOfferSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const created = await offerService.createAdminOffer(
          req.auth!.userId,
          req.body as CreateAdminOfferDto,
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    ...guard,
    validateBody(updateAdminOfferSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseOfferId(req.params.id);
        const updated = await offerService.updateAdminOffer(
          req.auth!.userId,
          id,
          req.body as UpdateAdminOfferDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/status',
    ...guard,
    validateBody(offerStatusSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseOfferId(req.params.id);
        const { active } = req.body as OfferStatusDto;
        const updated = await offerService.setAdminOfferActive(req.auth!.userId, id, active);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createSellerOfferRouter(
  offerService: OfferService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('seller')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const offers = await offerService.listSellerOffers(req.auth!.userId);
        sendSuccess(res, offers);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    ...guard,
    validateBody(createSellerOfferSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const created = await offerService.createSellerOffer(
          req.auth!.userId,
          req.body as CreateSellerOfferDto,
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/status',
    ...guard,
    validateBody(offerStatusSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseOfferId(req.params.id);
        const { active } = req.body as OfferStatusDto;
        const updated = await offerService.setSellerOfferActive(req.auth!.userId, id, active);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
