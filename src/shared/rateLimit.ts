import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { TooManyRequestsError } from './errors.ts';

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  now?: () => number;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  maxBuckets?: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const { windowMs, max } = options;
  const now = options.now ?? (() => Date.now());
  const keyGenerator = options.keyGenerator ?? ((req: Request) => req.ip || 'unknown');
  const maxBuckets = options.maxBuckets ?? 10_000;
  const buckets = new Map<string, Bucket>();
  const processedRequests = new WeakSet<Request>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (options.skip?.(req) || processedRequests.has(req)) {
      next();
      return;
    }
    processedRequests.add(req);

    const currentTime = now();

    if (buckets.size > 1000 || buckets.size >= maxBuckets) {
      for (const [key, entry] of buckets.entries()) {
        if (entry.resetAt <= currentTime) {
          buckets.delete(key);
        }
      }
      // Enforce hard cap if flooded within a single window (LRU-like eviction by Map insertion order)
      while (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    const key = keyGenerator(req);
    const existing = buckets.get(key);
    const bucket =
      existing && existing.resetAt > currentTime
        ? existing
        : { count: 0, resetAt: currentTime + windowMs };

    bucket.count += 1;
    buckets.delete(key);
    buckets.set(key, bucket);

    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.ceil(bucket.resetAt / 1000);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new TooManyRequestsError('Too many requests, please try again later', retryAfterSeconds),
      );
      return;
    }

    next();
  };
}
