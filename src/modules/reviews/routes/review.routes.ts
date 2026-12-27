import { type NextFunction, type Response, Router } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CreateReviewDto,
  createReviewSchema,
  type ReportAbuseDto,
  reportAbuseSchema,
  type SellerReplyDto,
  sellerReplySchema,
} from '../service/review.service.ts';
import type { ReviewService } from '../service/review.service.ts';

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

export function createReviewRouter(reviewService: ReviewService, authService: AuthService): Router {
  const router = Router();
  const authenticate = requireAuth(authService);

  router.get(
    '/products/:productId',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveIntParam(req.params.productId, 'productId', 'product ID');
        const summary = await reviewService.getProductReviews(productId);
        sendSuccess(res, summary);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    authenticate,
    validateBody(createReviewSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const review = await reviewService.createReview(
          req.auth!.userId,
          req.body as CreateReviewDto,
        );
        sendSuccess(res, review, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/abuse',
    authenticate,
    validateBody(reportAbuseSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const reviewId = parsePositiveIntParam(req.params.id, 'id', 'review ID');
        const review = await reviewService.reportAbuse(
          req.auth!.userId,
          reviewId,
          req.body as ReportAbuseDto,
        );
        sendSuccess(res, review);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/reply',
    authenticate,
    requireRole('seller'),
    validateBody(sellerReplySchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const reviewId = parsePositiveIntParam(req.params.id, 'id', 'review ID');
        const review = await reviewService.replyToReview(
          req.auth!.userId,
          reviewId,
          req.body as SellerReplyDto,
        );
        sendSuccess(res, review);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
