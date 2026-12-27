import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import {
  assertSafeWebUrl,
  ConflictError,
  createErrorHandler,
  createLogger,
  createRateLimiter,
  createRequestLoggerMiddleware,
  createSecurityHeadersMiddleware,
  ForbiddenError,
  isSafeWebUrl,
  loadConfig,
  NotFoundError,
  redactMeta,
  sendSuccess,
  TooManyRequestsError,
  UnauthorizedError,
  validateBody,
  validateObject,
  ValidationError,
} from '../index.ts';

describe('Stage 3 — Core infrastructure', () => {
  describe('Config loader', () => {
    it('UNIT-INFRA-01: loadConfig applies safe defaults', () => {
      const cfg = loadConfig({});
      expect(cfg).toEqual({
        nodeEnv: 'development',
        port: 3000,
        apiPrefix: '/api/v1',
        logLevel: 'info',
        bodyLimit: '1mb',
        rateLimitWindowMs: 60_000,
        rateLimitMax: 100,
        storageMode: 'in-memory',
      });
    });

    it('UNIT-INFRA-02: loadConfig parses valid overrides and uses error level in test env', () => {
      const cfg = loadConfig({
        NODE_ENV: 'test',
        PORT: '4000',
        API_PREFIX: '/api/v2',
        BODY_LIMIT: '2mb',
        RATE_LIMIT_WINDOW_MS: '5000',
        RATE_LIMIT_MAX: '20',
        STORAGE_MODE: 'postgresql',
      });
      expect(cfg.nodeEnv).toBe('test');
      expect(cfg.port).toBe(4000);
      expect(cfg.logLevel).toBe('error');
      expect(cfg.apiPrefix).toBe('/api/v2');
      expect(cfg.bodyLimit).toBe('2mb');
      expect(cfg.rateLimitWindowMs).toBe(5000);
      expect(cfg.rateLimitMax).toBe(20);
      expect(cfg.storageMode).toBe('postgresql');
    });

    it('UNIT-INFRA-03: loadConfig rejects invalid NODE_ENV, LOG_LEVEL, STORAGE_MODE, and PORT', () => {
      expect(() => loadConfig({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
      expect(() => loadConfig({ LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
      expect(() => loadConfig({ STORAGE_MODE: 'sqlite' })).toThrow(/STORAGE_MODE/);
      expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
      expect(() => loadConfig({ PORT: '70000' })).toThrow(/PORT/);
      expect(() => loadConfig({ RATE_LIMIT_MAX: '0' })).toThrow(/RATE_LIMIT_MAX/);
    });
  });

  describe('Logger & redaction', () => {
    it('UNIT-INFRA-04: redactMeta masks sensitive nested fields', () => {
      expect(
        redactMeta({
          userId: 1,
          password: 'secret',
          nested: { otpCode: '1234', city: 'Gokak', upiId: 'a@upi' },
        }),
      ).toEqual({
        userId: 1,
        password: '[REDACTED]',
        nested: { otpCode: '[REDACTED]', city: 'Gokak', upiId: '[REDACTED]' },
      });
    });

    it('UNIT-INFRA-05: createLogger respects threshold and formats UTC JSON lines', () => {
      const lines: Array<{ level: string; line: string }> = [];
      const logger = createLogger({
        level: 'warn',
        write: (line, level) => lines.push({ level, line }),
      });

      logger.info('ignored');
      logger.warn('visible_warn', { token: 'abc' });
      logger.error('visible_error');

      expect(lines).toHaveLength(2);
      const parsedWarn = JSON.parse(lines[0].line);
      expect(parsedWarn.level).toBe('warn');
      expect(parsedWarn.message).toBe('visible_warn');
      expect(parsedWarn.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(parsedWarn.meta).toEqual({ token: '[REDACTED]' });
      expect(JSON.parse(lines[1].line).level).toBe('error');
    });
  });

  describe('Error classes & unified JSON format', () => {
    it('UNIT-INFRA-06: standard error classes carry expected HTTP codes', () => {
      expect(new ValidationError().statusCode).toBe(400);
      expect(new UnauthorizedError().statusCode).toBe(401);
      expect(new ForbiddenError().statusCode).toBe(403);
      expect(new NotFoundError().statusCode).toBe(404);
      expect(new ConflictError().statusCode).toBe(409);
      expect(new TooManyRequestsError('slow down', 12).statusCode).toBe(429);
      expect(new TooManyRequestsError('slow down', 12).retryAfterSeconds).toBe(12);
    });

    it('API-INFRA-01: sendSuccess returns unified envelope with optional meta', async () => {
      const app = express();
      app.get('/ok', (_req, res) => sendSuccess(res, { id: 1 }, 201, { page: 1 }));

      const res = await request(app).get('/ok');
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        success: true,
        data: { id: 1 },
        meta: { page: 1 },
      });
    });

    it('API-INFRA-02: malformed JSON body returns consistent 400 VALIDATION_ERROR', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/api/v1/health')
        .set('Content-Type', 'application/json')
        .send('{bad-json');

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Malformed JSON payload',
        },
      });
    });
  });

  describe('Request validation helper', () => {
    const sampleSchema = {
      name: { type: 'string' as const, required: true, trim: true, minLength: 2, maxLength: 30 },
      phone: { type: 'string' as const, required: true, pattern: /^\d{10}$/ },
      role: { type: 'string' as const, enum: ['customer', 'seller', 'tailor'] as const },
      pricePaise: { type: 'integer' as const, required: true, min: 100, max: 10_000_000 },
      rating: { type: 'number' as const, min: 1, max: 5 },
      active: { type: 'boolean' as const },
      sizes: { type: 'array' as const, minLength: 1, maxLength: 3 },
    };

    it('UNIT-INFRA-07: validateObject returns trimmed valid object', () => {
      const output = validateObject(
        {
          name: '  Meera  ',
          phone: '9876543210',
          role: 'tailor',
          pricePaise: 50000,
          rating: 4.5,
          active: true,
          sizes: ['S', 'M'],
        },
        sampleSchema,
      );
      expect(output.name).toBe('Meera');
      expect(output.pricePaise).toBe(50000);
    });

    it('UNIT-INFRA-08: validateObject rejects unexpected fields, bad types, and out-of-range values', () => {
      expect(() => validateObject('not-object', sampleSchema)).toThrow(ValidationError);

      try {
        validateObject(
          {
            name: 'A',
            phone: '123',
            role: 'superadmin',
            pricePaise: 10.5,
            rating: 9,
            active: 'yes',
            sizes: [],
            extra: true,
          },
          sampleSchema,
        );
      } catch (err) {
        expect(err).toBeInstanceOf(ValidationError);
        const fields = (err as ValidationError).details?.map((d) => d.field) ?? [];
        expect(fields).toEqual(
          expect.arrayContaining([
            'extra',
            'name',
            'phone',
            'role',
            'pricePaise',
            'rating',
            'active',
            'sizes',
          ]),
        );
      }
    });

    it('UNIT-INFRA-09: validateObject checks missing required fields, max limits, and string/number types', () => {
      try {
        validateObject(
          {
            name: ' '.repeat(3),
            phone: 9876543210,
            pricePaise: 'free',
            sizes: ['XS', 'S', 'M', 'L'],
          },
          sampleSchema,
          { rejectUnknown: false },
        );
      } catch (err) {
        const fields = (err as ValidationError).details?.map((d) => d.field) ?? [];
        expect(fields).toEqual(expect.arrayContaining(['name', 'phone', 'pricePaise', 'sizes']));
      }

      try {
        validateObject(
          {
            name: 'X'.repeat(31),
            phone: '9876543210',
            pricePaise: 99_999_999,
            rating: 0,
            sizes: 'not-array',
          },
          sampleSchema,
        );
      } catch (err) {
        const fields = (err as ValidationError).details?.map((d) => d.field) ?? [];
        expect(fields).toEqual(expect.arrayContaining(['name', 'pricePaise', 'rating', 'sizes']));
      }

      try {
        validateObject({}, { name: { type: 'string', required: true } });
      } catch (err) {
        expect((err as ValidationError).details).toEqual([
          { field: 'name', message: 'name is required' },
        ]);
      }

      try {
        validateObject({ count: 5 }, { count: { type: 'integer', min: 10 } });
      } catch (err) {
        expect((err as ValidationError).details?.[0].field).toBe('count');
      }

      try {
        validateObject({ count: 4 }, { count: { type: 'integer', enum: [1, 2, 3] } });
      } catch (err) {
        expect((err as ValidationError).details?.[0].field).toBe('count');
      }
    });

    it('API-INFRA-03: validateBody middleware returns consistent 400 error on invalid input', async () => {
      const app = express();
      app.use(express.json());
      app.post(
        '/test-item',
        validateBody({
          title: { type: 'string', required: true, trim: true, minLength: 2 },
        }),
        (req, res) => sendSuccess(res, req.body, 201),
      );
      app.use(createErrorHandler());

      const badRes = await request(app).post('/test-item').send({ title: 'x', unexpected: 1 });
      expect(badRes.status).toBe(400);
      expect(badRes.body.success).toBe(false);
      expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
      expect(badRes.body.error.details.length).toBe(2);

      const goodRes = await request(app).post('/test-item').send({ title: '  Kurti  ' });
      expect(goodRes.status).toBe(201);
      expect(goodRes.body).toEqual({
        success: true,
        data: { title: 'Kurti' },
      });
    });
  });

  describe('Rate limiter', () => {
    it('API-INFRA-04: returns 429 RATE_LIMITED with Retry-After and resets after window', async () => {
      let currentTime = 1_000_000;
      const app = createApp({
        rateLimiter: createRateLimiter({
          windowMs: 10_000,
          max: 2,
          now: () => currentTime,
        }),
      });

      const r1 = await request(app).get('/health');
      expect(r1.status).toBe(200);
      expect(r1.headers['x-ratelimit-limit']).toBe('2');
      expect(r1.headers['x-ratelimit-remaining']).toBe('1');

      const r2 = await request(app).get('/health');
      expect(r2.status).toBe(200);
      expect(r2.headers['x-ratelimit-remaining']).toBe('0');

      const r3 = await request(app).get('/health');
      expect(r3.status).toBe(429);
      expect(r3.headers['retry-after']).toBe('10');
      expect(r3.body).toEqual({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests, please try again later',
        },
      });

      currentTime += 10_001;
      const r4 = await request(app).get('/health');
      expect(r4.status).toBe(200);
    });

    it('API-INFRA-04b: rate limiter supports skip predicate and maxBuckets eviction; URL validator handles safe/unsafe edge inputs', async () => {
      let currentTime = 2_000_000;
      const limiter = createRateLimiter({
        windowMs: 5_000,
        max: 1,
        maxBuckets: 2,
        now: () => currentTime,
        skip: (req) => req.path === '/bypass',
      });
      const app = express();
      app.set('trust proxy', 1);
      app.use(limiter);
      app.get('/bypass', (_req, res) => sendSuccess(res, { skipped: true }));
      app.get('/hit', (_req, res) => sendSuccess(res, { hit: true }));
      app.use(createErrorHandler());

      await request(app).get('/bypass').expect(200);
      await request(app).get('/bypass').expect(200);

      await request(app).get('/hit').set('X-Forwarded-For', '10.0.0.1').expect(200);
      await request(app).get('/hit').set('X-Forwarded-For', '10.0.0.2').expect(200);
      currentTime += 6_000;
      await request(app).get('/hit').set('X-Forwarded-For', '10.0.0.3').expect(200);

      expect(isSafeWebUrl('')).toBe(false);
      expect(isSafeWebUrl('https://example.com\n')).toBe(true);
      expect(isSafeWebUrl('https://example.com/bad space')).toBe(false);
      expect(isSafeWebUrl(`https://example.com/${'a'.repeat(2050)}`)).toBe(false);
      expect(isSafeWebUrl('#home', { allowHash: true })).toBe(true);
      expect(isSafeWebUrl('#', { allowHash: true })).toBe(false);
      expect(isSafeWebUrl('/products', { allowRelative: true })).toBe(true);
      expect(isSafeWebUrl('//evil.com', { allowRelative: true })).toBe(false);
      expect(assertSafeWebUrl('https://mystylecloset.in/img.jpg', 'url')).toBe(
        'https://mystylecloset.in/img.jpg',
      );
      expect(() =>
        assertSafeWebUrl('ftp://bad.host', 'url', { allowRelative: true, allowHash: true }),
      ).toThrow(ValidationError);
    });

    it('API-INFRA-04c: unmatched /api/v1/* routes falling through to 404 do not double-decrement rate limit budget', async () => {
      const app = createApp({
        rateLimiter: createRateLimiter({
          windowMs: 60_000,
          max: 3,
        }),
      });

      const first = await request(app).get('/api/v1/sellers').expect(404);
      expect(first.headers['x-ratelimit-remaining']).toBe('2');

      const second = await request(app).get('/api/v1/offers').expect(404);
      expect(second.headers['x-ratelimit-remaining']).toBe('1');

      const third = await request(app).get('/api/v1/health').expect(200);
      expect(third.headers['x-ratelimit-remaining']).toBe('0');

      const fourth = await request(app).get('/api/v1/health').expect(429);
      expect(fourth.body.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('Security headers', () => {
    it('API-INFRA-05: sets security headers and hides X-Powered-By', async () => {
      const app = createApp();
      const res = await request(app).get('/api/v1/health');

      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
      expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
      expect(res.headers['content-security-policy']).toBe(
        "default-src 'none'; frame-ancestors 'none'",
      );
      expect(res.headers['x-frame-options']).toBeUndefined();
      expect(res.headers['strict-transport-security']).toBeUndefined();
    });

    it('API-INFRA-06: sets HSTS header in production mode', async () => {
      const app = express();
      app.use(createSecurityHeadersMiddleware({ isProduction: true }));
      app.get('/ping', (_req, res) => sendSuccess(res, { pong: true }));

      const res = await request(app).get('/ping');
      expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
      expect(res.headers['content-security-policy']).toBeUndefined();
    });
  });

  describe('Browser client module boundary', () => {
    it('UNIT-INFRA-10: frontend runtime graph from src/main.tsx never imports Node-only or shared barrel modules', () => {
      const repoRoot = process.cwd();
      const entryFile = path.resolve(repoRoot, 'src/main.tsx');
      const visited = new Set<string>();
      const queue = [entryFile];
      const violations: string[] = [];

      const collectRuntimeSpecifiers = (filePath: string): string[] => {
        const stripped = readFileSync(filePath, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '');
        const specs: string[] = [];

        const importRe =
          /(?:^|;|\n)\s*import\s+(?:(type)\s+)?(?:([\s\S]*?)\s+from\s+)?['"]([^'"]+)['"]/g;
        let match: RegExpExecArray | null;
        while ((match = importRe.exec(stripped)) !== null) {
          const [, isTypeOnly, clause, spec] = match;
          if (isTypeOnly) continue;
          if (!clause) {
            specs.push(spec);
            continue;
          }
          const trimmedClause = clause.trim();
          const braceIdx = trimmedClause.indexOf('{');
          if (braceIdx === -1) {
            specs.push(spec);
            continue;
          }
          const beforeBrace = trimmedClause.slice(0, braceIdx).replace(/,\s*$/, '').trim();
          if (beforeBrace.length > 0) {
            specs.push(spec);
            continue;
          }
          const inner = trimmedClause.slice(braceIdx + 1, trimmedClause.lastIndexOf('}'));
          const items = inner
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if (items.some((item) => !/^type\s+/.test(item))) {
            specs.push(spec);
          }
        }

        const exportRe =
          /(?:^|;|\n)\s*export\s+(?:(type)\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/g;
        while ((match = exportRe.exec(stripped)) !== null) {
          const [, isTypeOnly, spec] = match;
          if (!isTypeOnly) {
            specs.push(spec);
          }
        }
        return specs;
      };

      while (queue.length > 0) {
        const current = queue.shift()!;
        if (visited.has(current)) continue;
        visited.add(current);

        for (const spec of collectRuntimeSpecifiers(current)) {
          if (
            spec.startsWith('node:') ||
            spec === 'pg' ||
            spec.startsWith('@electric-sql/pglite')
          ) {
            violations.push(`${path.relative(repoRoot, current)} -> ${spec}`);
            continue;
          }
          if (!spec.startsWith('.')) continue;

          const resolved = path.resolve(path.dirname(current), spec);
          const rel = path.relative(repoRoot, resolved).replace(/\\/g, '/');
          if (
            rel === 'src/shared/index.ts' ||
            rel.startsWith('src/shared/db/') ||
            rel.startsWith('src/shared/deployment/') ||
            rel.startsWith('src/shared/monitoring/') ||
            rel.startsWith('src/shared/storage/') ||
            rel === 'src/shared/repository/postgres.ts'
          ) {
            violations.push(`${path.relative(repoRoot, current)} -> ${rel}`);
            continue;
          }
          if (/\.(ts|tsx)$/.test(resolved) && existsSync(resolved)) {
            queue.push(resolved);
          }
        }
      }

      expect(violations).toEqual([]);
      expect(visited.size).toBeGreaterThan(5);
    });

    it('UNIT-INFRA-11: request logger omits successful Vite dev module requests while logging API and 4xx/5xx requests', async () => {
      const entries: Array<{ message: string; path: unknown; statusCode: unknown }> = [];
      const customLogger = {
        info: (message: string, meta?: Record<string, unknown>) => {
          entries.push({ message, path: meta?.path, statusCode: meta?.statusCode });
        },
        warn: () => {},
        error: () => {},
      };
      const app = express();
      app.use(createRequestLoggerMiddleware(customLogger));
      app.get('/src/shared/errors.ts', (_req, res) => res.status(200).send('ok'));
      app.get('/@vite/client', (_req, res) => res.status(200).send('ok'));
      app.get('/api/v1/health', (_req, res) => res.status(200).json({ ok: true }));
      app.get('/src/missing.ts', (_req, res) => res.status(404).send('missing'));

      await request(app).get('/src/shared/errors.ts');
      await request(app).get('/@vite/client');
      await request(app).get('/api/v1/health');
      await request(app).get('/src/missing.ts');

      expect(entries).toEqual([
        { message: 'http_request', path: '/api/v1/health', statusCode: 200 },
        { message: 'http_request', path: '/src/missing.ts', statusCode: 404 },
      ]);
    });
  });
});
