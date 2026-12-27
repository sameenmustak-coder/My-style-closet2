import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  AppError,
  type ErrorDetail,
  NotFoundError,
  PayloadTooLargeError,
  ValidationError,
} from './errors.ts';
import type { Logger } from './logger.ts';

export interface ApiSuccessBody<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
}

export type ApiResponseBody<T> = ApiSuccessBody<T> | ApiErrorBody;

export function sendSuccess<T>(
  res: Response<ApiSuccessBody<T>>,
  data: T,
  statusCode = 200,
  meta?: Record<string, unknown>,
): void {
  const body: ApiSuccessBody<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };
  res.status(statusCode).json(body);
}

export function sendError(res: Response<ApiErrorBody>, error: AppError): void {
  res.status(error.statusCode).json({
    success: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
    },
  });
}

const DEV_MODULE_PREFIXES = ['/src/', '/@', '/node_modules/'];

function isViteModuleAsset(path: string): boolean {
  return DEV_MODULE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function createRequestLoggerMiddleware(logger: Logger): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = Date.now();
    res.on('finish', () => {
      const path = req.originalUrl.split('?')[0];
      if (res.statusCode < 400 && isViteModuleAsset(path)) {
        return;
      }
      logger.info('http_request', {
        method: req.method,
        path,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  };
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError('Resource not found'));
}

export function createErrorHandler(logger?: Logger) {
  return (err: unknown, _req: Request, res: Response<ApiErrorBody>, _next: NextFunction): void => {
    if (err instanceof AppError) {
      sendError(res, err);
      return;
    }

    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      sendError(res, new ValidationError('Malformed JSON payload'));
      return;
    }

    if (
      err instanceof Error &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      sendError(res, new PayloadTooLargeError('Uploaded payload exceeds maximum allowed size'));
      return;
    }

    logger?.error('unhandled_error', {
      message: err instanceof Error ? err.message : 'Unknown error',
    });

    sendError(res, new AppError(500, 'INTERNAL_ERROR', 'Internal server error'));
  };
}

export const errorHandler = createErrorHandler();

export {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from './errors.ts';
