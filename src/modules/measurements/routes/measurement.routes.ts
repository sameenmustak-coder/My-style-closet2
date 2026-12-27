import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type ConvertMeasurementsDto,
  convertMeasurementsSchema,
  type CreateMeasurementProfileDto,
  createMeasurementSchema,
  MEASUREMENT_UNITS,
  type MeasurementUnit,
  type UpdateMeasurementProfileDto,
  updateMeasurementSchema,
} from '../schema/measurement.schema.ts';
import type { MeasurementService } from '../service/measurement.service.ts';

function parseProfileId(rawId: string | string[]): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError('Invalid measurement profile ID', [
      { field: 'id', message: 'Measurement profile ID must be a positive integer' },
    ]);
  }
  return parsed;
}

function parseOptionalUnitQuery(raw: unknown): MeasurementUnit | undefined {
  if (raw === undefined || raw === '') {
    return undefined;
  }
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !MEASUREMENT_UNITS.includes(value as MeasurementUnit)) {
    throw new ValidationError('Invalid measurement unit query parameter', [
      { field: 'unit', message: 'unit must be either "inch" or "cm"' },
    ]);
  }
  return value as MeasurementUnit;
}

export function createPublicMeasurementGuideRouter(measurementService: MeasurementService): Router {
  const router = Router();

  router.get('/guide', (_req, res: Response) => {
    sendSuccess(res, measurementService.getGuide());
  });

  return router;
}

export function createCustomerMeasurementRouter(
  measurementService: MeasurementService,
  authService: AuthService,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('customer')];

  router.get(
    '/',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const unit = parseOptionalUnitQuery(req.query.unit);
        const profiles = await measurementService.listProfiles(req.auth!.userId, unit);
        sendSuccess(res, profiles);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/convert',
    ...guard,
    validateBody(convertMeasurementsSchema),
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const converted = measurementService.convertPayload(req.body as ConvertMeasurementsDto);
        sendSuccess(res, converted);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseProfileId(req.params.id);
        const unit = parseOptionalUnitQuery(req.query.unit);
        const profile = await measurementService.getProfile(req.auth!.userId, id, unit);
        sendSuccess(res, profile);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    ...guard,
    validateBody(createMeasurementSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const profile = await measurementService.createProfile(
          req.auth!.userId,
          req.body as CreateMeasurementProfileDto,
        );
        sendSuccess(res, profile, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    ...guard,
    validateBody(updateMeasurementSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseProfileId(req.params.id);
        const profile = await measurementService.updateProfile(
          req.auth!.userId,
          id,
          req.body as UpdateMeasurementProfileDto,
        );
        sendSuccess(res, profile);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:id',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseProfileId(req.params.id);
        const result = await measurementService.deleteProfile(req.auth!.userId, id);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
