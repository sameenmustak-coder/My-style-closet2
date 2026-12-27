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
  replaceServicesSchema,
  tailorDecisionReasonSchema,
  tailorProfileSchema,
} from '../schema/tailor.schema.ts';
import type { TailorService } from '../service/tailor.service.ts';

function parseTailorId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid tailor ID', [
      { field: 'id', message: 'Tailor ID must be a positive integer' },
    ]);
  }
  return parsed;
}

export function createTailorRouter(tailorService: TailorService, authService: AuthService): Router {
  const router = Router();
  const tailorGuard = [requireAuth(authService), requireRole('tailor')];

  // Tailor self-management routes (mounted before /:id so /me is not parsed as an ID)
  router.get(
    '/me',
    ...tailorGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await tailorService.getMyProfile(req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/profile',
    ...tailorGuard,
    validateBody(tailorProfileSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await tailorService.upsertProfile(req.auth!.userId, req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/me/services',
    ...tailorGuard,
    validateBody(replaceServicesSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await tailorService.replaceMyServices(req.auth!.userId, req.body.services);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  // Public discovery routes (guest/customer/any role) — approved tailors only
  router.get('/', async (req, res: Response, next: NextFunction) => {
    try {
      const serviceArea =
        typeof req.query.service_area === 'string' ? req.query.service_area : undefined;
      const skill = typeof req.query.skill === 'string' ? req.query.skill : undefined;
      const list = await tailorService.listApprovedTailors({ serviceArea, skill });
      sendSuccess(res, list);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res: Response, next: NextFunction) => {
    try {
      const id = parseTailorId(req.params.id);
      const tailor = await tailorService.getApprovedTailorById(id);
      sendSuccess(res, tailor);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createAdminTailorRouter(
  tailorService: TailorService,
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
        const list = await tailorService.listTailorsForAdmin(statusFilter);
        sendSuccess(res, list);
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
        const id = parseTailorId(req.params.id);
        const result = await tailorService.approveTailor(id, req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/reject',
    ...guard,
    validateBody(tailorDecisionReasonSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseTailorId(req.params.id);
        const result = await tailorService.rejectTailor(id, req.auth!.userId, req.body.reason);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/suspend',
    ...guard,
    validateBody(tailorDecisionReasonSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseTailorId(req.params.id);
        const result = await tailorService.suspendTailor(id, req.auth!.userId, req.body.reason);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
