import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import { sendSuccess, validateBody } from '../../../shared/index.ts';
import {
  demoLoginSchema,
  forgotPasswordSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordLoginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
} from '../schema/auth.schema.ts';
import type { AuthService } from '../service/auth.service.ts';
import { type AuthenticatedRequest, requireAuth } from './auth.middleware.ts';

const noopMiddleware: RequestHandler = (_req, _res, next) => next();

export function createAuthRouter(
  authService: AuthService,
  authRateLimiter?: RequestHandler,
  options?: { enableDemoLogin?: boolean },
): Router {
  const router = Router();
  const authGuard = requireAuth(authService);
  const bruteForceGuard = authRateLimiter ?? noopMiddleware;

  router.post(
    '/register',
    bruteForceGuard,
    validateBody(registerSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.register(req.body);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/otp/request',
    bruteForceGuard,
    validateBody(otpRequestSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.requestOtp(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/otp/verify',
    bruteForceGuard,
    validateBody(otpVerifySchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.verifyOtp(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/login',
    bruteForceGuard,
    validateBody(passwordLoginSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.loginWithPassword(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  if (options?.enableDemoLogin) {
    router.post(
      '/demo-login',
      bruteForceGuard,
      validateBody(demoLoginSchema),
      async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
        try {
          const result = await authService.loginDemoAccount(req.body);
          sendSuccess(res, result, 200);
        } catch (err) {
          next(err);
        }
      },
    );
  }

  router.post(
    '/forgot-password',
    bruteForceGuard,
    validateBody(forgotPasswordSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.forgotPassword(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/reset-password',
    bruteForceGuard,
    validateBody(resetPasswordSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.resetPassword(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/refresh',
    bruteForceGuard,
    validateBody(refreshTokenSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.refreshTokens(req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/logout',
    authGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.logout(req.auth!);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/me',
    authGuard,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await authService.getCurrentUser(req.auth!);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
