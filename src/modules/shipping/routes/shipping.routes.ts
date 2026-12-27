import { type NextFunction, type Request, type Response, Router } from 'express';
import {
  NotFoundError,
  sendSuccess,
  validateBody,
  ValidationError,
} from '../../../shared/index.ts';
import { type AuthenticatedRequest, requireAuth } from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CreateShipmentDto,
  createShipmentSchema,
  type IngestShipmentEventDto,
  ingestShipmentEventSchema,
} from '../schema/shipping.schema.ts';
import type { ShippingService } from '../service/shipping.service.ts';

interface RequestWithRawBody extends Request {
  rawBody?: string;
}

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

export function createShippingRouter(
  shippingService: ShippingService,
  authService: AuthService,
): Router {
  const router = Router();
  const authenticate = requireAuth(authService);

  router.post(
    '/shipments',
    authenticate,
    validateBody(createShipmentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await shippingService.createShipment(
          req.auth!.userId,
          req.auth!.role,
          req.body as CreateShipmentDto,
        );
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/events',
    validateBody(ingestShipmentEventSchema),
    async (req: RequestWithRawBody, res: Response, next: NextFunction) => {
      try {
        const signature = req.header('x-courier-signature');
        const rawPayload = req.rawBody ?? JSON.stringify(req.body);
        shippingService.verifyWebhookSignature(rawPayload, signature);
        const result = await shippingService.ingestShipmentEvent(
          req.body as IngestShipmentEventDto,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/orders/:orderId',
    authenticate,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.orderId, 'orderId', 'order ID');
        const result = await shippingService.getShipmentForOrder(
          orderId,
          req.auth!.userId,
          req.auth!.role,
        );
        if (!result) {
          throw new NotFoundError('Shipment not found for order');
        }
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
