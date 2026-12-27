import express, { Router, type NextFunction, type Response } from 'express';
import {
  type ImageStorage,
  NotFoundError,
  sendSuccess,
  ValidationError,
} from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import { validateAttachImageUrl, validateReorderImages } from '../schema/image.schema.ts';
import type { ImageService } from '../service/image.service.ts';

function parsePositiveId(rawId: string | string[], label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${label}`, [
      { field: 'id', message: `${label} must be a positive integer` },
    ]);
  }
  return parsed;
}

export function createSellerProductImageRouter(
  imageService: ImageService,
  authService: AuthService,
  maxUploadBytes: number,
): Router {
  const router = Router();
  const guard = [requireAuth(authService), requireRole('seller')];
  const rawBodyParser = express.raw({
    type: (req) => {
      const contentType = req.headers['content-type'] ?? '';
      return !contentType.toLowerCase().includes('application/json');
    },
    limit: maxUploadBytes + 1_048_576,
  });

  router.post(
    '/:id/images',
    ...guard,
    rawBodyParser,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const contentType = req.headers['content-type'] ?? '';

        if (contentType.toLowerCase().includes('application/json')) {
          const dto = validateAttachImageUrl(req.body);
          const created = await imageService.attachProductImageUrl(
            req.auth!.userId,
            productId,
            dto,
          );
          sendSuccess(res, created, 201);
          return;
        }

        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const created = await imageService.uploadProductImage(
          req.auth!.userId,
          productId,
          buffer,
          contentType,
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id/images/order',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const dto = validateReorderImages(req.body);
        const ordered = await imageService.reorderProductImages(
          req.auth!.userId,
          productId,
          dto.image_ids,
        );
        sendSuccess(res, ordered);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id/images/:imageId',
    ...guard,
    rawBodyParser,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const imageId = parsePositiveId(req.params.imageId, 'image ID');
        const contentType = req.headers['content-type'] ?? '';
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const updated = await imageService.replaceProductImage(
          req.auth!.userId,
          productId,
          imageId,
          buffer,
          contentType,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:id/images/:imageId',
    ...guard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const productId = parsePositiveId(req.params.id, 'product ID');
        const imageId = parsePositiveId(req.params.imageId, 'image ID');
        const remaining = await imageService.deleteProductImage(
          req.auth!.userId,
          productId,
          imageId,
        );
        sendSuccess(res, remaining);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createMediaRouter(imageStorage: ImageStorage): Router {
  const router = Router();

  router.get('/:filename', async (req, res: Response, next: NextFunction) => {
    try {
      if (!imageStorage.resolveLocalFile) {
        throw new NotFoundError('Media file not found');
      }
      const filename = Array.isArray(req.params.filename)
        ? req.params.filename[0]
        : req.params.filename;
      const found = await imageStorage.resolveLocalFile(filename);
      if (!found) {
        throw new NotFoundError('Media file not found');
      }
      res.setHeader('Content-Type', found.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(found.filePath, (err) => {
        if (err) {
          next(err);
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
