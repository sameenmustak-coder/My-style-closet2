import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError, type UserRole } from '../../../shared/index.ts';
import type { AuthContext, AuthService } from '../service/auth.service.ts';

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export function requireAuth(authService: AuthService): RequestHandler {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    res.setHeader('Cache-Control', 'no-store');
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing bearer token'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Missing bearer token'));
      return;
    }

    authService
      .verifyAccessToken(token)
      .then((context) => {
        req.auth = context;
        next();
      })
      .catch((err: unknown) => {
        next(err);
      });
  };
}

export function requireRole(...allowedRoles: Exclude<UserRole, 'guest'>[]): RequestHandler {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(new ForbiddenError('Insufficient permissions for this resource'));
      return;
    }

    next();
  };
}
