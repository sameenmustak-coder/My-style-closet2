import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
  ValidationError,
} from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickMeasurementRepositories } from '../../measurements/repository/measurement.repository.ts';
import { MeasurementService } from '../../measurements/service/measurement.service.ts';
import { pickTailorRepositories } from '../../tailors/repository/tailor.repository.ts';
import { TailorService } from '../../tailors/service/tailor.service.ts';
import { validateDesignImageUrls } from '../schema/stitching.schema.ts';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function createSupertestFetch(app: ReturnType<typeof createApp>): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    const req = request(app);

    let agent;
    if (method === 'POST') agent = req.post(url);
    else if (method === 'PATCH') agent = req.patch(url);
    else if (method === 'DELETE') agent = req.delete(url);
    else agent = req.get(url);

    const headers = init?.headers as Record<string, string> | undefined;
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        agent.set(k, v);
      }
    }
    if (init?.body) {
      if (init.body instanceof Uint8Array) {
        agent.send(Buffer.from(init.body));
      } else {
        agent.send(init.body as string);
      }
    }

    const res = await agent;
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

async function setupStitchingEnv() {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-stitch-test-'));
  tempDirs.push(storageDir);

  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes: 1_048_576,
  });

  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-22-stitching-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const tailorService = new TailorService(pickTailorRepositories(repositories));
  const measurementService = new MeasurementService(pickMeasurementRepositories(repositories));
  const app = createApp({
    config,
    repositories,
    authService,
    tailorService,
    imageStorage,
  });

  const adminReg = await authService.register({
    name: 'Admin',
    email: 'admin.stitch@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });

  const customerOne = await authService.register({
    name: 'Kavya Patil',
    email: 'kavya.stitch@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const customerTwo = await authService.register({
    name: 'Priya Kulkarni',
    email: 'priya.stitch@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const tailorOneAuth = await authService.register({
    name: 'Savita Tailor',
    email: 'savita.stitch@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const approvedTailorView = await tailorService.upsertProfile(tailorOneAuth.user.id, {
    turnaround_days: 5,
    service_area: 'Gokak',
    services: [{ garment_type: 'Anarkali Suit', base_price_paise: 120_000 }],
  });
  await tailorService.approveTailor(approvedTailorView.tailor.id, adminReg.user.id);

  const tailorTwoAuth = await authService.register({
    name: 'Pending Tailor',
    email: 'pending.stitch@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const pendingTailorView = await tailorService.upsertProfile(tailorTwoAuth.user.id, {
    turnaround_days: 7,
    service_area: 'Belagavi',
    services: [{ garment_type: 'Blouse', base_price_paise: 60_000 }],
  });

  const customerOneProfile = await measurementService.createProfile(customerOne.user.id, {
    label: 'Kavya Daily Fit',
    unit: 'inch',
    measurements: { bust: 36, waist: 30, hip: 40, length: 44 },
  });

  const customerTwoProfile = await measurementService.createProfile(customerTwo.user.id, {
    label: 'Priya Fit',
    unit: 'inch',
    measurements: { bust: 34, waist: 28, hip: 38, length: 42 },
  });

  return {
    app,
    repositories,
    imageStorage,
    customerOne,
    customerTwo,
    tailorOneAuth,
    approvedTailor: approvedTailorView.tailor,
    pendingTailor: pendingTailorView.tailor,
    customerOneProfile,
    customerTwoProfile,
  };
}

describe('Stage 22: Custom stitching request unit, API, and E2E tests', () => {
  it('UNIT-STI-01: validates design image URLs against empty list, duplicates, and external non-storage URLs', async () => {
    const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-stitch-unit-'));
    tempDirs.push(storageDir);
    const storage = new LocalDiskImageStorage({
      rootDir: storageDir,
      publicBaseUrl: '/api/v1/media',
      maxBytes: 1024 * 1024,
    });

    const saved = await storage.save({
      data: PNG_BYTES,
      contentType: 'image/png',
      folder: 'stitch-designs',
    });

    expect(validateDesignImageUrls([saved.url], storage)).toEqual([saved.url]);
    expect(() => validateDesignImageUrls([], storage)).toThrow(ValidationError);
    expect(() => validateDesignImageUrls(['https://evil.example/a.png'], storage)).toThrow(
      ValidationError,
    );
    expect(() => validateDesignImageUrls([saved.url, saved.url], storage)).toThrow(ValidationError);
  });

  it('API-STI-01: uploads design image, creates QUOTE_REQUESTED request, and rejects missing design, foreign profile, and unapproved tailor', async () => {
    const {
      app,
      repositories,
      customerOne,
      customerTwo,
      tailorOneAuth,
      approvedTailor,
      pendingTailor,
      customerOneProfile,
      customerTwoProfile,
    } = await setupStitchingEnv();

    // Unauthenticated request rejected
    const unauthRes = await request(app).get('/api/v1/stitching/requests');
    expect(unauthRes.status).toBe(401);

    // Non-customer role rejected
    const tailorForbidden = await request(app)
      .post('/api/v1/stitching/designs/upload')
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(tailorForbidden.status).toBe(403);

    // Empty / spoofed design upload rejected
    const spoofedUpload = await request(app)
      .post('/api/v1/stitching/designs/upload')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .set('Content-Type', 'image/png')
      .send(JPEG_BYTES);
    expect(spoofedUpload.status).toBe(400);

    // Valid design upload succeeds
    const uploadRes = await request(app)
      .post('/api/v1/stitching/designs/upload')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(uploadRes.status).toBe(201);
    const designUrl = uploadRes.body.data.url as string;
    expect(designUrl).toMatch(/^\/api\/v1\/media\/.+\.png$/);

    // Missing design images rejected
    const missingDesignRes = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailor.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'customer',
        design_image_urls: [],
      });
    expect(missingDesignRes.status).toBe(400);

    // External non-platform design URL rejected
    const externalUrlRes = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailor.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'customer',
        design_image_urls: ['https://example.com/design.png'],
      });
    expect(externalUrlRes.status).toBe(400);

    // Foreign measurement profile rejected
    const foreignProfileRes = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailor.id,
        measurement_id: customerTwoProfile.id,
        fabric_source: 'customer',
        design_image_urls: [designUrl],
      });
    expect(foreignProfileRes.status).toBe(404);

    // Unapproved (pending) tailor rejected
    const unapprovedTailorRes = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: pendingTailor.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'seller',
        design_image_urls: [designUrl],
      });
    expect(unapprovedTailorRes.status).toBe(403);

    // Valid creation succeeds with status QUOTE_REQUESTED
    const createRes = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailor.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'customer',
        design_image_urls: [designUrl],
      });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.stitch_request.id as number;
    expect(createRes.body.data.stitch_request.status).toBe('QUOTE_REQUESTED');
    expect(createRes.body.data.stitch_request.fabric_source).toBe('customer');
    expect(createRes.body.data.design_images).toHaveLength(1);
    expect(createRes.body.data.design_images[0].url).toBe(designUrl);
    expect(createRes.body.data.measurement_profile.label).toBe('Kavya Daily Fit');
    expect(createRes.body.data.tailor.name).toBe('Savita Tailor');

    // Tailor received notification
    const tailorNotifications = await repositories.notifications.findWhere(
      (n) => n.user_id === tailorOneAuth.user.id,
    );
    expect(tailorNotifications.some((n) => n.message.includes(`#${createdId}`))).toBe(true);

    // Cross-customer IDOR isolation on GET /:id
    const foreignGetRes = await request(app)
      .get(`/api/v1/stitching/requests/${createdId}`)
      .set('Authorization', `Bearer ${customerTwo.accessToken}`);
    expect(foreignGetRes.status).toBe(404);
  });

  it('E2E-STI-01: completes design upload, tailor pick, and QUOTE_REQUESTED submission via AccountApiClient', async () => {
    const { app, customerOne, customerOneProfile } = await setupStitchingEnv();
    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const session = buildStoredSession(customerOne, Date.now());

    const tailors = await api.listApprovedTailors();
    expect(tailors).toHaveLength(1);
    expect(tailors[0].name).toBe('Savita Tailor');

    const uploaded = await api.uploadStitchDesignImage(session, JPEG_BYTES, 'image/jpeg');
    expect(uploaded.contentType).toBe('image/jpeg');

    const created = await api.createStitchRequest(session, {
      tailor_id: tailors[0].tailor.id,
      measurement_id: customerOneProfile.id,
      fabric_source: 'seller',
      design_image_urls: [uploaded.url],
    });
    expect(created.stitch_request.status).toBe('QUOTE_REQUESTED');
    expect(created.stitch_request.fabric_source).toBe('seller');

    const allRequests = await api.listStitchRequests(session);
    expect(allRequests).toHaveLength(1);
    expect(allRequests[0].stitch_request.id).toBe(created.stitch_request.id);

    const single = await api.getStitchRequest(session, created.stitch_request.id);
    expect(single.design_images[0].url).toBe(uploaded.url);
  });
});
