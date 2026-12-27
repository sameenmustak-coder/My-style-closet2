import express, { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CreateQuotationDto,
  createQuotationSchema,
  type CreateStitchRequestDto,
  createStitchRequestSchema,
  type HandleReworkDto,
  handleReworkSchema,
  type UpdateStitchProgressStageDto,
  updateStitchProgressStageSchema,
} from '../schema/stitching.schema.ts';
import type { StitchingService } from '../service/stitching.service.ts';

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

export function createStitchingRouter(
  stitchingService: StitchingService,
  authService: AuthService,
  maxUploadBytes: number,
): Router {
  const router = Router();
  const customerGuard = [requireAuth(authService), requireRole('customer')];
  const rawBodyParser = express.raw({
    type: (req) => {
      const contentType = req.headers['content-type'] ?? '';
      return !contentType.toLowerCase().includes('application/json');
    },
    limit: maxUploadBytes + 1_048_576,
  });

  router.post(
    '/designs/upload',
    ...customerGuard,
    rawBodyParser,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const uploaded = await stitchingService.uploadDesignImage(
          buffer,
          req.headers['content-type'],
        );
        sendSuccess(res, uploaded, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/requests',
    ...customerGuard,
    validateBody(createStitchRequestSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const created = await stitchingService.createRequest(
          req.auth!.userId,
          req.body as CreateStitchRequestDto,
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/requests',
    ...customerGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const requests = await stitchingService.listCustomerRequests(req.auth!.userId);
        sendSuccess(res, requests);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/requests/:id',
    ...customerGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const requestView = await stitchingService.getCustomerRequest(req.auth!.userId, id);
        sendSuccess(res, requestView);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/requests/:id/quotations/:quotationId/accept',
    ...customerGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const requestId = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const quotationId = parsePositiveIntParam(
          req.params.quotationId,
          'quotationId',
          'quotation ID',
        );
        const updated = await stitchingService.acceptQuotation(
          req.auth!.userId,
          requestId,
          quotationId,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/requests/:id/quotations/:quotationId/decline',
    ...customerGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const requestId = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const quotationId = parsePositiveIntParam(
          req.params.quotationId,
          'quotationId',
          'quotation ID',
        );
        const updated = await stitchingService.declineQuotation(
          req.auth!.userId,
          requestId,
          quotationId,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/quotations/expire',
    requireAuth(authService),
    requireRole('admin', 'tailor'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result =
          req.auth!.role === 'tailor'
            ? await stitchingService.expireOverdueQuotationsForTailor(req.auth!.userId)
            : await stitchingService.expireOverdueQuotations();
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createTailorStitchingRouter(
  stitchingService: StitchingService,
  authService: AuthService,
): Router {
  const router = Router();
  const tailorGuard = [requireAuth(authService), requireRole('tailor')];

  router.get(
    '/requests',
    ...tailorGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const requests = await stitchingService.listTailorRequests(req.auth!.userId);
        sendSuccess(res, requests);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/requests/:id',
    ...tailorGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const requestView = await stitchingService.getTailorRequest(req.auth!.userId, id);
        sendSuccess(res, requestView);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/requests/:id/quotations',
    ...tailorGuard,
    validateBody(createQuotationSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const updated = await stitchingService.sendQuotation(
          req.auth!.userId,
          id,
          req.body as CreateQuotationDto,
        );
        sendSuccess(res, updated, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/requests/:id/progress',
    ...tailorGuard,
    validateBody(updateStitchProgressStageSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parsePositiveIntParam(req.params.id, 'id', 'stitching request ID');
        const dto = req.body as UpdateStitchProgressStageDto;
        const updated = await stitchingService.updateProgress(req.auth!.userId, id, dto.stage);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/rework/:returnRequestId',
    ...tailorGuard,
    validateBody(handleReworkSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const returnRequestId = parsePositiveIntParam(
          req.params.returnRequestId,
          'returnRequestId',
          'rework request ID',
        );
        const dto = req.body as HandleReworkDto;
        const updated = await stitchingService.handleReworkRequest(
          req.auth!.userId,
          returnRequestId,
          dto.status,
          dto.note,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/quotations/expire',
    ...tailorGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await stitchingService.expireOverdueQuotationsForTailor(req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
