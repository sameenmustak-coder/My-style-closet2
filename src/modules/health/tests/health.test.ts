import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { API_PREFIX, AppError, errorHandler } from '../../../shared/index.ts';
import { InMemoryHealthRepository } from '../repository/health.repository.ts';
import { HealthService } from '../service/health.service.ts';

describe('Health module (Stage 2 pipeline)', () => {
  it('UNIT-HEALTH-01: InMemoryHealthRepository reports in-memory mode and UTC ISO timestamp', () => {
    const repo = new InMemoryHealthRepository();

    expect(repo.getStorageMode()).toBe('in-memory');
    expect(repo.getTimestamp()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('UNIT-HEALTH-02: HealthService returns ok status using repository interface', () => {
    const service = new HealthService({
      getStorageMode: () => 'in-memory',
      getTimestamp: () => '2026-12-23T00:00:00.000Z',
    });

    expect(service.getStatus()).toEqual({
      status: 'ok',
      service: 'my-style-closet-api',
      storage: 'in-memory',
      timestamp: '2026-12-23T00:00:00.000Z',
    });
  });

  it('API-HEALTH-01: GET /health returns 200 ok with unified JSON envelope', async () => {
    const app = createApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('my-style-closet-api');
    expect(res.body.data.storage).toBe('in-memory');
    expect(typeof res.body.data.timestamp).toBe('string');
  });

  it('API-HEALTH-02: GET /api/v1/health returns 200 ok', async () => {
    const app = createApp();
    const res = await request(app).get(`${API_PREFIX}/health`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('API-COMMON-01: Unknown route returns consistent 404 JSON error', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found',
      },
    });
  });

  it('API-COMMON-02: App with mountNotFound=false still guards /api/* with 404 JSON', async () => {
    const app = createApp({ mountNotFound: false });
    const res = await request(app).get('/api/v1/unknown');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('API-COMMON-03: errorHandler handles AppError and unexpected errors safely', async () => {
    const app = express();
    app.get('/app-error', () => {
      throw new AppError(400, 'BAD_REQUEST', 'Invalid input');
    });
    app.get('/unexpected-error', () => {
      throw new Error('secret stack detail');
    });
    app.use(errorHandler);

    const badRes = await request(app).get('/app-error');
    expect(badRes.status).toBe(400);
    expect(badRes.body).toEqual({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid input',
      },
    });

    const errRes = await request(app).get('/unexpected-error');
    expect(errRes.status).toBe(500);
    expect(errRes.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });
});
