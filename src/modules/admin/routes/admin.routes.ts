import { type NextFunction, type Response, Router } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  commissionPercentSchema,
  customerStatusSchema,
  disputeDecisionSchema,
  moderateProductSchema,
  moderateReviewSchema,
  platformProductSchema,
} from '../schema/admin.schema.ts';
import type { AdminService } from '../service/admin.service.ts';

function parsePositiveId(raw: string | string[] | undefined, label: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label} id`);
  }
  return parsed;
}

export function createAdminPanelRouter(
  adminService: AdminService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('admin')];

  // Unified overview payload for the Admin Panel UI
  router.get(
    '/overview',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.getOverview();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-01: Pending approvals
  router.get(
    '/approvals',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listPendingApprovals();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-03: Commission settings (global, per category, per seller)
  router.get(
    '/commission',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.getCommissionSettings();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/commission/default',
    ...guard,
    validateBody(commissionPercentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.setDefaultCommission(
          req.auth!.userId,
          req.body.commission_percent,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/commission/categories/:categoryId',
    ...guard,
    validateBody(commissionPercentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const categoryId = parsePositiveId(req.params.categoryId, 'category');
        const data = await adminService.setCategoryCommission(
          req.auth!.userId,
          categoryId,
          req.body.commission_percent,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/commission/sellers/:sellerId',
    ...guard,
    validateBody(commissionPercentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const sellerId = parsePositiveId(req.params.sellerId, 'seller');
        const data = await adminService.setSellerCommission(
          req.auth!.userId,
          sellerId,
          req.body.commission_percent,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-04: Offers list
  router.get(
    '/offers',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listOffers();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-05: Orders, payments, refunds & shipments monitor
  router.get(
    '/monitor',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.getOperationsMonitor();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-06: Disputes, returns & rework resolution
  router.get(
    '/disputes',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listDisputes();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/disputes/:returnRequestId/resolve',
    ...guard,
    validateBody(disputeDecisionSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const returnRequestId = parsePositiveId(req.params.returnRequestId, 'dispute');
        const data = await adminService.resolveDispute(req.auth!.userId, returnRequestId, req.body);
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-07: Product & review moderation
  router.get(
    '/reviews/flagged',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listFlaggedReviews();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/products/:productId/moderate',
    ...guard,
    validateBody(moderateProductSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.productId, 'product');
        const data = await adminService.moderateProduct(
          req.auth!.userId,
          productId,
          req.body.status,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/reviews/:reviewId/moderate',
    ...guard,
    validateBody(moderateReviewSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const reviewId = parsePositiveId(req.params.reviewId, 'review');
        const data = await adminService.moderateReview(req.auth!.userId, reviewId, req.body.action);
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-08: Reports
  router.get(
    '/reports',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.getReports();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-09: Platform's own products
  router.get(
    '/platform-products',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listPlatformProducts();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/platform-products',
    ...guard,
    validateBody(platformProductSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.createPlatformProduct(req.auth!.userId, req.body);
        sendSuccess(res, data, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // ADM-10: Audit log
  router.get(
    '/audit-logs',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const action = typeof req.query.action === 'string' ? req.query.action : undefined;
        const entity = typeof req.query.entity === 'string' ? req.query.entity : undefined;
        const userId =
          typeof req.query.userId === 'string' && Number.isInteger(Number(req.query.userId))
            ? Number(req.query.userId)
            : undefined;
        const limit =
          typeof req.query.limit === 'string' && Number.isInteger(Number(req.query.limit))
            ? Number(req.query.limit)
            : undefined;
        const data = await adminService.listAuditLogs({ action, entity, userId, limit });
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/customers',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listCustomers();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/customers/:customerId/status',
    ...guard,
    validateBody(customerStatusSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const customerId = parsePositiveId(req.params.customerId, 'customer');
        const data = await adminService.setCustomerStatus(
          req.auth!.userId,
          customerId,
          req.body.status,
        );
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/products',
    ...guard,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const data = await adminService.listAllProducts();
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
