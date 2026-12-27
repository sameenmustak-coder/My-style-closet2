import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CalculatePriceRequestDto,
  calculatePriceSchema,
  type UpdatePricingSettingsDto,
  updatePricingSettingsSchema,
} from '../schema/pricing.schema.ts';
import type { PricingService } from '../service/pricing.service.ts';

export function createPricingRouter(
  pricingService: PricingService,
  authService: AuthService,
): Router {
  const router = Router();

  router.get('/settings', async (_req, res: Response, next: NextFunction) => {
    try {
      const settings = await pricingService.getSettings();
      sendSuccess(res, settings);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/calculate',
    requireAuth(authService),
    requireRole('customer'),
    validateBody(calculatePriceSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await pricingService.calculate(
          req.auth!.userId,
          req.body as CalculatePriceRequestDto,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createAdminPricingSettingsRouter(
  pricingService: PricingService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.get('/pricing', ...guard, async (_req, res: Response, next: NextFunction) => {
    try {
      const settings = await pricingService.getSettings();
      sendSuccess(res, settings);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/pricing',
    ...guard,
    validateBody(updatePricingSettingsSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const updated = await pricingService.updateSettings(
          req.auth!.userId,
          req.body as UpdatePricingSettingsDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
