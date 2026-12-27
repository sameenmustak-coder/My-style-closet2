import { type NextFunction, type Response, Router } from 'express';
import {
  assertSafeWebUrl,
  ForbiddenError,
  sendSuccess,
  ValidationError,
} from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import type { DashboardService } from '../service/dashboard.service.ts';

function parsePositiveInt(raw: string | string[], label: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label}`, [
      { field: 'id', message: `${label} must be a positive integer` },
    ]);
  }
  return parsed;
}

export function createDashboardRouter(
  dashboardService: DashboardService,
  authService: AuthService,
): Router {
  const router = Router();
  const authenticate = requireAuth(authService);

  // GET /api/v1/dashboard/seller
  router.get(
    '/seller',
    authenticate,
    requireRole('seller'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const thresholdRaw = req.query.low_stock_threshold;
        let lowStockThreshold: number | undefined;
        if (thresholdRaw !== undefined) {
          const parsed = Number(thresholdRaw);
          if (!Number.isInteger(parsed) || parsed < 0) {
            throw new ValidationError('Invalid low_stock_threshold', [
              { field: 'low_stock_threshold', message: 'Must be a non-negative integer' },
            ]);
          }
          lowStockThreshold = parsed;
        }
        const dashboard = await dashboardService.getSellerDashboard(req.auth!.userId, {
          lowStockThreshold,
        });
        sendSuccess(res, dashboard, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // GET /api/v1/dashboard/seller/orders/:orderId/packing-slip
  router.get(
    '/seller/orders/:orderId/packing-slip',
    authenticate,
    requireRole('seller'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveInt(req.params.orderId, 'order ID');
        const slip = await dashboardService.getSellerPackingSlip(req.auth!.userId, orderId);
        sendSuccess(res, slip, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // POST /api/v1/dashboard/seller/payouts/generate
  router.post(
    '/seller/payouts/generate',
    authenticate,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const role = req.auth!.role;
        let sellerId: number;
        if (role === 'seller') {
          const dash = await dashboardService.getSellerDashboard(req.auth!.userId);
          sellerId = dash.seller.id;
        } else if (role === 'admin') {
          sellerId = parsePositiveInt(String(req.body?.seller_id ?? ''), 'seller_id');
        } else {
          throw new ForbiddenError('Only sellers or admins can generate payout statements');
        }
        const payout = await dashboardService.generateSellerPayout(sellerId, req.auth!.userId, {
          includeAllEligibleStatuses: Boolean(req.body?.include_all_eligible),
        });
        sendSuccess(res, payout, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // POST /api/v1/dashboard/payouts/:payoutId/mark-paid (admin)
  router.post(
    '/payouts/:payoutId/mark-paid',
    authenticate,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const payoutId = parsePositiveInt(req.params.payoutId, 'payout ID');
        const payout = await dashboardService.markPayoutPaid(payoutId, req.auth!.userId);
        sendSuccess(res, payout, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // GET /api/v1/dashboard/tailor
  router.get(
    '/tailor',
    authenticate,
    requireRole('tailor'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dashboard = await dashboardService.getTailorDashboard(req.auth!.userId);
        sendSuccess(res, dashboard, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // POST /api/v1/dashboard/seller/promotions (SEL-07)
  router.post(
    '/seller/promotions',
    authenticate,
    requireRole('seller'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = req.body as Record<string, unknown>;
        const title = typeof body?.title === 'string' ? body.title.trim() : '';
        const imageUrl = typeof body?.image_url === 'string' ? body.image_url.trim() : '';
        const targetUrl = typeof body?.target_url === 'string' ? body.target_url.trim() : null;
        if (title.length < 3 || imageUrl.length < 5) {
          throw new ValidationError('title and image_url are required for promotion slots');
        }
        const safeImageUrl = assertSafeWebUrl(imageUrl, 'image_url', { allowRelative: true });
        const safeTargetUrl =
          targetUrl && targetUrl.length > 0
            ? assertSafeWebUrl(targetUrl, 'target_url', { allowRelative: true, allowHash: true })
            : null;
        const banner = await dashboardService.createSellerPromotion(req.auth!.userId, {
          title,
          image_url: safeImageUrl,
          target_url: safeTargetUrl,
        });
        sendSuccess(res, banner, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
