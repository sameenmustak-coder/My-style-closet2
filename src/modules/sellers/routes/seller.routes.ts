import { Router, type NextFunction, type Response } from 'express';
import {
  APPROVAL_STATUSES,
  type ApprovalStatus,
  sendSuccess,
  validateBody,
  ValidationError,
} from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  adminDecisionReasonSchema,
  createShopSchema,
  sellerOnboardingSchema,
} from '../schema/seller.schema.ts';
import type { SellerService } from '../service/seller.service.ts';

function parsePositiveId(rawId: string | string[], label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label} ID`, [
      { field: 'id', message: `${label} ID must be a positive integer` },
    ]);
  }
  return parsed;
}

export function createSellerRouter(sellerService: SellerService, authService: AuthService): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('seller')];

  router.get('/directory', async (req, res: Response, next: NextFunction) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const city = typeof req.query.city === 'string' ? req.query.city : undefined;
      const items = await sellerService.listApprovedDirectory({ q, city });
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/onboarding',
    ...guard,
    validateBody(sellerOnboardingSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await sellerService.onboardSeller(req.auth!.userId, req.body);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/me',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await sellerService.getMySellerOverview(req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/me/status-history',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const history = await sellerService.getMyStatusHistory(req.auth!.userId);
        sendSuccess(res, history);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/shops',
    ...guard,
    validateBody(createShopSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const shop = await sellerService.addShop(req.auth!.userId, req.body);
        sendSuccess(res, shop, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createAdminSellerRouter(
  sellerService: SellerService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawStatus = req.query.status;
        let statusFilter: ApprovalStatus | undefined;
        if (rawStatus !== undefined) {
          if (
            typeof rawStatus !== 'string' ||
            !APPROVAL_STATUSES.includes(rawStatus as ApprovalStatus)
          ) {
            throw new ValidationError('Invalid status filter', [
              {
                field: 'status',
                message: 'status must be pending, approved, rejected, or suspended',
              },
            ]);
          }
          statusFilter = rawStatus as ApprovalStatus;
        }
        const sellers = await sellerService.listSellersForAdmin(statusFilter);
        sendSuccess(res, sellers);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/status-history',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const sellerId = parsePositiveId(req.params.id, 'seller');
        const history = await sellerService.getStatusHistory(sellerId);
        sendSuccess(res, history);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/approve',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const sellerId = parsePositiveId(req.params.id, 'seller');
        const result = await sellerService.approveSeller(sellerId, req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/reject',
    ...guard,
    validateBody(adminDecisionReasonSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const sellerId = parsePositiveId(req.params.id, 'seller');
        const result = await sellerService.rejectSeller(
          sellerId,
          req.auth!.userId,
          req.body.reason,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/suspend',
    ...guard,
    validateBody(adminDecisionReasonSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const sellerId = parsePositiveId(req.params.id, 'seller');
        const result = await sellerService.suspendSeller(
          sellerId,
          req.auth!.userId,
          req.body.reason,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
