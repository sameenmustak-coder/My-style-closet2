import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface SecurityHeadersOptions {
  isProduction?: boolean;
}

export function createSecurityHeadersMiddleware(options?: SecurityHeadersOptions): RequestHandler {
  const isProduction = options?.isProduction ?? false;

  return (req: Request, res: Response, next: NextFunction): void => {
    res.removeHeader('X-Powered-By');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Origin-Agent-Cluster', '?1');
    res.setHeader('X-XSS-Protection', '0');

    if (req.path.startsWith('/api') || req.path === '/health' || req.path.startsWith('/health/')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    } else if (req.path.startsWith('/.well-known/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }

    if (
      req.path.startsWith('/api/v1/auth') ||
      req.path.startsWith('/api/v1/payments') ||
      req.path.startsWith('/api/v1/customer') ||
      req.path.startsWith('/api/v1/admin') ||
      req.path.startsWith('/api/v1/seller') ||
      req.path.startsWith('/api/v1/orders') ||
      req.path.startsWith('/api/v1/dashboard') ||
      req.path.startsWith('/api/v1/stitching') ||
      req.path.startsWith('/api/v1/notifications')
    ) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }

    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}
