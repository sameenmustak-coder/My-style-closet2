import { type NextFunction, type Response, Router } from 'express';
import { sendSuccess, validateBody, ValidationError } from '../../../shared/index.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../../auth/routes/auth.middleware.ts';
import type { AuthService } from '../../auth/service/auth.service.ts';
import {
  type CancelOrderDto,
  cancelOrderSchema,
  type PlaceOrderDto,
  placeOrderSchema,
  type PreviewOrderDto,
  previewOrderSchema,
  type ProcessReturnConditionDto,
  processReturnConditionSchema,
  type RequestReturnDto,
  requestReturnSchema,
  type RequestReworkDto,
  requestReworkSchema,
  type ResolveDisputeDto,
  resolveDisputeSchema,
  type UpdateOrderStatusDto,
  updateOrderStatusSchema,
  type UpdateStitchingProgressDto,
  updateStitchingProgressSchema,
} from '../schema/order.schema.ts';
import type { OrderService } from '../service/order.service.ts';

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

export function createOrderRouter(orderService: OrderService, authService: AuthService): Router {
  const router = Router();
  const authenticate = requireAuth(authService);
  const customerOnly = requireRole('customer');

  router.post(
    '/preview',
    authenticate,
    customerOnly,
    validateBody(previewOrderSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const preview = await orderService.previewCheckout(
          req.auth!.userId,
          req.body as PreviewOrderDto,
        );
        sendSuccess(res, preview);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    authenticate,
    customerOnly,
    validateBody(placeOrderSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const headerKey = req.header('Idempotency-Key');
        const result = await orderService.placeOrder(
          req.auth!.userId,
          req.body as PlaceOrderDto,
          headerKey,
        );
        sendSuccess(res, result, result.idempotent_replay ? 200 : 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/',
    authenticate,
    customerOnly,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orders = await orderService.listCustomerOrders(req.auth!.userId);
        sendSuccess(res, orders);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id',
    authenticate,
    customerOnly,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const order = await orderService.getCustomerOrder(req.auth!.userId, orderId);
        sendSuccess(res, order);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/invoice',
    authenticate,
    customerOnly,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const invoice = await orderService.getOrderInvoice(req.auth!.userId, orderId);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${invoice.invoice_number}.json"`,
        );
        sendSuccess(res, invoice);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/status',
    authenticate,
    validateBody(updateOrderStatusSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.updateOrderStatus(
          req.auth!.userId,
          req.auth!.role,
          orderId,
          req.body as UpdateOrderStatusDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/stitching-progress',
    authenticate,
    validateBody(updateStitchingProgressSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const dto = req.body as UpdateStitchingProgressDto;
        const updated = await orderService.updateStitchingProgress(
          req.auth!.userId,
          req.auth!.role,
          orderId,
          dto.stitching_status,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/cancel',
    authenticate,
    validateBody(cancelOrderSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.cancelOrder(
          req.auth!.userId,
          req.auth!.role,
          orderId,
          req.body as CancelOrderDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/return',
    authenticate,
    customerOnly,
    validateBody(requestReturnSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.requestReturn(
          req.auth!.userId,
          orderId,
          req.body as RequestReturnDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/return-condition',
    authenticate,
    validateBody(processReturnConditionSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.processReturnCondition(
          req.auth!.userId,
          req.auth!.role,
          orderId,
          req.body as ProcessReturnConditionDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/dispute-decision',
    authenticate,
    requireRole('admin'),
    validateBody(resolveDisputeSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.resolveDispute(
          req.auth!.userId,
          req.auth!.role,
          orderId,
          req.body as ResolveDisputeDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/rework',
    authenticate,
    customerOnly,
    validateBody(requestReworkSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const orderId = parsePositiveIntParam(req.params.id, 'id', 'order ID');
        const updated = await orderService.requestRework(
          req.auth!.userId,
          orderId,
          req.body as RequestReworkDto,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
