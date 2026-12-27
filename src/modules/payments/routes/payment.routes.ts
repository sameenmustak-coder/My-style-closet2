import { type NextFunction, type Request, type Response, Router } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type InitiatePaymentDto,
  initiatePaymentSchema,
  type PaymentCallbackDto,
  paymentCallbackSchema,
  type SandboxCompletePaymentDto,
  sandboxCompletePaymentSchema,
} from '../schema/payment.schema.ts';
import type { PaymentService } from '../service/payment.service.ts';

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

export function createPaymentRouter(
  paymentService: PaymentService,
  authService: AuthService,
): Router {
  const router = Router();
  const authenticate = requireAuth(authService);
  const customerOnly = requireRole('customer');

  router.post(
    '/initiate',
    authenticate,
    customerOnly,
    validateBody(initiatePaymentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await paymentService.initiatePayment(
          req.auth!.userId,
          req.body as InitiatePaymentDto,
        );
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/callback',
    validateBody(paymentCallbackSchema),
    async (req: RequestWithRawBody, res: Response, next: NextFunction) => {
      try {
        const signature = req.header('x-payment-signature');
        const rawPayload = req.rawBody ?? JSON.stringify(req.body);
        const result = await paymentService.handleCallback(
          rawPayload,
          signature,
          req.body as PaymentCallbackDto,
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/sandbox-complete',
    authenticate,
    customerOnly,
    validateBody(sandboxCompletePaymentSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const paymentId = parsePositiveIntParam(req.params.id, 'id', 'payment ID');
        const result = await paymentService.sandboxCompletePayment(
          req.auth!.userId,
          paymentId,
          req.body as SandboxCompletePaymentDto,
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/orders/:orderId',
    authenticate,
    customerOnly,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.orderId, 'orderId', 'order ID');
        const payments = await paymentService.listOrderPayments(req.auth!.userId, orderId);
        sendSuccess(res, payments);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
