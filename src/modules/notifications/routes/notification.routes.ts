import { type NextFunction, type Response, Router } from 'express';
import { NotFoundError, sendSuccess, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import type { NotificationService } from '../service/notification.service.ts';

function parsePositiveIntParam(rawId: string | string[], field: string, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label}`, [
      { field, message: `${label} must be a positive integer` },
    ]);
  }
  return parsed;
}

export function createNotificationRouter(
  notificationService: NotificationService,
  authService: AuthService,
): Router {
  const router = Router();
  const authenticate = requireAuth(authService);
  const adminOnly = requireRole('admin');

  // GET /api/v1/notifications
  router.get(
    '/',
    authenticate,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const notifications = await notificationService.getUserNotifications(req.auth!.userId);
        sendSuccess(res, notifications, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // GET /api/v1/notifications/admin/all (admin only)
  router.get(
    '/admin/all',
    authenticate,
    adminOnly,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const allNotifications = await notificationService.listAllNotifications();
        sendSuccess(res, allNotifications, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  // GET /api/v1/notifications/:id
  router.get(
    '/:id',
    authenticate,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveIntParam(req.params.id as string, 'id', 'Notification ID');
        const notification = await notificationService.getNotificationById(id, req.auth!.userId);
        if (!notification) {
          throw new NotFoundError('Notification not found');
        }
        sendSuccess(res, notification, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
