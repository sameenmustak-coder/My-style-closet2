import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  ConflictError,
  createRepositories,
  loadConfig,
  LocalDiskImageStorage,
  QUOTATION_STATUSES,
  type QuotationStatus,
  STITCHING_STATUSES,
  type StitchingStatus,
  ValidationError,
} from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickCustomerRepositories } from '../../customer/repository/customer.repository.ts';
import { CustomerService } from '../../customer/service/customer.service.ts';
import { pickMeasurementRepositories } from '../../measurements/repository/measurement.repository.ts';
import { MeasurementService } from '../../measurements/service/measurement.service.ts';
import { pickTailorRepositories } from '../../tailors/repository/tailor.repository.ts';
import { TailorService } from '../../tailors/service/tailor.service.ts';
import { pickStitchingRepositories } from '../repository/stitching.repository.ts';
import {
  ALLOWED_QUOTATION_TRANSITIONS,
  ALLOWED_STITCH_QUOTE_TRANSITIONS,
  assertQuotationTransition,
  assertStitchQuoteTransition,
  calculateAdvancePaise,
  validateQuotationDates,
} from '../schema/stitching.schema.ts';
import { StitchingService } from '../service/stitching.service.ts';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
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

async function setupQuotationEnv(initialNowIso = '2026-12-24T10:00:00.000Z') {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-quote-test-'));
  tempDirs.push(storageDir);

  let currentTimeMs = Date.parse(initialNowIso);
  const now = () => new Date(currentTimeMs);
  const advanceMs = (deltaMs: number) => {
    currentTimeMs += deltaMs;
  };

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
      tokenSecret: 'stage-23-quotation-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const customerService = new CustomerService(pickCustomerRepositories(repositories));
  const tailorService = new TailorService(pickTailorRepositories(repositories));
  const measurementService = new MeasurementService(pickMeasurementRepositories(repositories));
  const stitchingService = new StitchingService({
    repos: pickStitchingRepositories(repositories),
    tailorService,
    measurementService,
    customerService,
    imageStorage,
    now,
  });

  const app = createApp({
    config,
    repositories,
    authService,
    tailorService,
    measurementService,
    stitchingService,
    imageStorage,
  });

  const adminAuth = await authService.register({
    name: 'Platform Admin',
    email: 'admin.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminAuth.user.id, { role: 'admin' });

  const customerOne = await authService.register({
    name: 'Kavya Patil',
    email: 'kavya.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const customerTwo = await authService.register({
    name: 'Priya Kulkarni',
    email: 'priya.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const tailorOneAuth = await authService.register({
    name: 'Savita Tailor',
    email: 'savita.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const approvedTailorOne = await tailorService.upsertProfile(tailorOneAuth.user.id, {
    turnaround_days: 5,
    service_area: 'Gokak',
    services: [{ garment_type: 'Anarkali Suit', base_price_paise: 120_000 }],
  });
  await tailorService.approveTailor(approvedTailorOne.tailor.id, adminAuth.user.id);

  const tailorTwoAuth = await authService.register({
    name: 'Rukmini Tailor',
    email: 'rukmini.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const approvedTailorTwo = await tailorService.upsertProfile(tailorTwoAuth.user.id, {
    turnaround_days: 6,
    service_area: 'Gokak',
    services: [{ garment_type: 'Lehenga', base_price_paise: 180_000 }],
  });
  await tailorService.approveTailor(approvedTailorTwo.tailor.id, adminAuth.user.id);

  const pendingTailorAuth = await authService.register({
    name: 'Pending Tailor',
    email: 'pending.quote@mystylecloset.test',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  await tailorService.upsertProfile(pendingTailorAuth.user.id, {
    turnaround_days: 7,
    service_area: 'Belagavi',
    services: [{ garment_type: 'Blouse', base_price_paise: 50_000 }],
  });

  const customerOneProfile = await measurementService.createProfile(customerOne.user.id, {
    label: 'Kavya Festive Fit',
    unit: 'inch',
    measurements: { bust: 36, waist: 30, hip: 40, length: 44 },
  });

  const savedDesign = await imageStorage.save({
    data: PNG_BYTES,
    contentType: 'image/png',
    folder: 'stitch-designs',
  });

  return {
    app,
    repositories,
    stitchingService,
    tailorService,
    adminAuth,
    customerOne,
    customerTwo,
    tailorOneAuth,
    tailorTwoAuth,
    pendingTailorAuth,
    approvedTailorOne: approvedTailorOne.tailor,
    approvedTailorTwo: approvedTailorTwo.tailor,
    customerOneProfile,
    savedDesignUrl: savedDesign.url,
    advanceMs,
    now,
  };
}

describe('Stage 23: Quotation and acceptance unit, API, and E2E tests', () => {
  it('UNIT-STI-02: tests every allowed and forbidden transition across StitchRequest and Quotation state machines', () => {
    // Exhaustively test every (from, to) pair in STITCHING_STATUSES (7 x 7 = 49 pairs)
    const allowedStitchPairs: Array<[StitchingStatus, StitchingStatus]> = [];
    const forbiddenStitchPairs: Array<[StitchingStatus, StitchingStatus]> = [];

    for (const from of STITCHING_STATUSES) {
      const allowedTargets = ALLOWED_STITCH_QUOTE_TRANSITIONS[from];
      for (const to of STITCHING_STATUSES) {
        if (allowedTargets.includes(to)) {
          allowedStitchPairs.push([from, to]);
          expect(() => assertStitchQuoteTransition(from, to)).not.toThrow();
        } else {
          forbiddenStitchPairs.push([from, to]);
          expect(() => assertStitchQuoteTransition(from, to)).toThrow(ConflictError);
        }
      }
    }

    expect(allowedStitchPairs).toEqual([
      ['QUOTE_REQUESTED', 'QUOTED'],
      ['QUOTED', 'ACCEPTED'],
      ['ACCEPTED', 'CUTTING'],
      ['CUTTING', 'STITCHING'],
      ['STITCHING', 'QUALITY_CHECK'],
      ['QUALITY_CHECK', 'READY'],
    ]);
    expect(forbiddenStitchPairs).toHaveLength(STITCHING_STATUSES.length ** 2 - 6);

    // Exhaustively test every (from, to) pair in QUOTATION_STATUSES (4 x 4 = 16 pairs)
    const allowedQuotePairs: Array<[QuotationStatus, QuotationStatus]> = [];
    const forbiddenQuotePairs: Array<[QuotationStatus, QuotationStatus]> = [];

    for (const from of QUOTATION_STATUSES) {
      const allowedTargets = ALLOWED_QUOTATION_TRANSITIONS[from];
      for (const to of QUOTATION_STATUSES) {
        if (allowedTargets.includes(to)) {
          allowedQuotePairs.push([from, to]);
          expect(() => assertQuotationTransition(from, to)).not.toThrow();
        } else {
          forbiddenQuotePairs.push([from, to]);
          expect(() => assertQuotationTransition(from, to)).toThrow(ConflictError);
        }
      }
    }

    expect(allowedQuotePairs).toEqual([
      ['sent', 'accepted'],
      ['sent', 'declined'],
      ['sent', 'expired'],
    ]);
    expect(forbiddenQuotePairs).toHaveLength(QUOTATION_STATUSES.length ** 2 - 3);
  });

  it('UNIT-STI-03: validates quotation dates, 50% advance calculation, and exact-timestamp expiry enforcement', async () => {
    const fixedNow = new Date('2026-12-24T10:00:00.000Z');
    expect(calculateAdvancePaise(145_000)).toBe(72_500);
    expect(validateQuotationDates('2026-12-29', '2026-12-26T10:00:00.000Z', fixedNow)).toEqual({
      promised_date: '2026-12-29',
      expires_at: '2026-12-26T10:00:00.000Z',
    });

    // Invalid calendar date
    expect(() =>
      validateQuotationDates('2026-02-30', '2026-12-26T10:00:00.000Z', fixedNow),
    ).toThrow(ValidationError);

    // Past promised_date
    expect(() =>
      validateQuotationDates('2026-12-23', '2026-12-26T10:00:00.000Z', fixedNow),
    ).toThrow(ValidationError);

    // Non-future expires_at
    expect(() =>
      validateQuotationDates('2026-12-29', '2026-12-24T10:00:00.000Z', fixedNow),
    ).toThrow(ValidationError);

    const {
      stitchingService,
      customerOne,
      tailorOneAuth,
      approvedTailorOne,
      customerOneProfile,
      savedDesignUrl,
      advanceMs,
    } = await setupQuotationEnv('2026-12-24T10:00:00.000Z');

    const reqView = await stitchingService.createRequest(customerOne.user.id, {
      tailor_id: approvedTailorOne.id,
      measurement_id: customerOneProfile.id,
      fabric_source: 'customer',
      design_image_urls: [savedDesignUrl],
    });

    const quoted = await stitchingService.sendQuotation(
      tailorOneAuth.user.id,
      reqView.stitch_request.id,
      {
        price_paise: 145_000,
        promised_date: '2026-12-30',
        expires_at: '2026-12-24T12:00:00.000Z',
      },
    );
    const quoteId = quoted.latest_quotation!.id;

    // Advance exactly to expiry timestamp -> accepting fails and marks expired
    advanceMs(2 * 60 * 60 * 1000);
    await expect(
      stitchingService.acceptQuotation(customerOne.user.id, reqView.stitch_request.id, quoteId),
    ).rejects.toThrow(ConflictError);

    const refreshed = await stitchingService.getCustomerRequest(
      customerOne.user.id,
      reqView.stitch_request.id,
    );
    expect(refreshed.latest_quotation?.status).toBe('expired');
    expect(refreshed.stitch_request.status).toBe('QUOTED');
  });

  it('API-STI-02: enforces quotation send, decline, expiry rejection, acceptance to ACCEPTED, and RBAC/IDOR guards', async () => {
    const {
      app,
      repositories,
      customerOne,
      customerTwo,
      tailorOneAuth,
      tailorTwoAuth,
      pendingTailorAuth,
      approvedTailorOne,
      customerOneProfile,
      savedDesignUrl,
      advanceMs,
    } = await setupQuotationEnv('2026-12-24T10:00:00.000Z');

    // Create two requests for approvedTailorOne
    const createOne = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailorOne.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'seller',
        design_image_urls: [savedDesignUrl],
      });
    expect(createOne.status).toBe(201);
    const reqOneId = createOne.body.data.stitch_request.id as number;

    const createTwo = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailorOne.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'customer',
        design_image_urls: [savedDesignUrl],
      });
    expect(createTwo.status).toBe(201);
    const reqTwoId = createTwo.body.data.stitch_request.id as number;

    // Tailor lists assigned requests and inspects measurement + customer name
    const tailorListRes = await request(app)
      .get('/api/v1/stitching/tailor/requests')
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`);
    expect(tailorListRes.status).toBe(200);
    expect(tailorListRes.body.data).toHaveLength(2);
    expect(tailorListRes.body.data[0].customer_name).toBe('Kavya Patil');
    expect(tailorListRes.body.data[0].measurement_profile.measurements.bust).toBe(36);

    // Role / ownership checks on tailor endpoints
    const customerOnTailorRes = await request(app)
      .get('/api/v1/stitching/tailor/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(customerOnTailorRes.status).toBe(403);

    const foreignTailorGetRes = await request(app)
      .get(`/api/v1/stitching/tailor/requests/${reqOneId}`)
      .set('Authorization', `Bearer ${tailorTwoAuth.accessToken}`);
    expect(foreignTailorGetRes.status).toBe(404);

    const pendingTailorQuoteRes = await request(app)
      .post(`/api/v1/stitching/tailor/requests/${reqOneId}/quotations`)
      .set('Authorization', `Bearer ${pendingTailorAuth.accessToken}`)
      .send({
        price_paise: 150_000,
        promised_date: '2026-12-30',
        expires_at: '2026-12-26T10:00:00.000Z',
      });
    expect(pendingTailorQuoteRes.status).toBe(403);

    // Tailor sends quotation for Request 1 -> QUOTE_REQUESTED -> QUOTED
    const quoteOneRes = await request(app)
      .post(`/api/v1/stitching/tailor/requests/${reqOneId}/quotations`)
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`)
      .send({
        price_paise: 160_000,
        promised_date: '2026-12-30',
        expires_at: '2026-12-26T10:00:00.000Z',
      });
    expect(quoteOneRes.status).toBe(201);
    expect(quoteOneRes.body.data.stitch_request.status).toBe('QUOTED');
    expect(quoteOneRes.body.data.latest_quotation.status).toBe('sent');
    expect(quoteOneRes.body.data.latest_quotation.price_paise).toBe(160_000);
    const quoteOneId = quoteOneRes.body.data.latest_quotation.id as number;

    // Duplicate quotation on QUOTED request rejected with 409 ConflictError
    const dupQuoteRes = await request(app)
      .post(`/api/v1/stitching/tailor/requests/${reqOneId}/quotations`)
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`)
      .send({
        price_paise: 155_000,
        promised_date: '2026-12-31',
        expires_at: '2026-12-26T10:00:00.000Z',
      });
    expect(dupQuoteRes.status).toBe(409);

    // Customer notification recorded for sent quotation
    const customerNotifs = await repositories.notifications.findWhere(
      (n) => n.user_id === customerOne.user.id,
    );
    expect(customerNotifs.some((n) => n.message.includes(`Quotation #${quoteOneId}`))).toBe(true);

    // Foreign customer cannot accept or decline
    const foreignAcceptRes = await request(app)
      .post(`/api/v1/stitching/requests/${reqOneId}/quotations/${quoteOneId}/accept`)
      .set('Authorization', `Bearer ${customerTwo.accessToken}`);
    expect(foreignAcceptRes.status).toBe(404);

    // Customer declines Quotation 1
    const declineRes = await request(app)
      .post(`/api/v1/stitching/requests/${reqOneId}/quotations/${quoteOneId}/decline`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(declineRes.status).toBe(200);
    expect(declineRes.body.data.latest_quotation.status).toBe('declined');
    expect(declineRes.body.data.stitch_request.status).toBe('QUOTED');

    // Declined quotation cannot be accepted
    const acceptDeclinedRes = await request(app)
      .post(`/api/v1/stitching/requests/${reqOneId}/quotations/${quoteOneId}/accept`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(acceptDeclinedRes.status).toBe(409);

    // Tailor sends quotation on Request 2 with 1-hour expiry, then expires before acceptance
    const quoteTwoRes = await request(app)
      .post(`/api/v1/stitching/tailor/requests/${reqTwoId}/quotations`)
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`)
      .send({
        price_paise: 130_000,
        promised_date: '2026-12-29',
        expires_at: '2026-12-24T11:00:00.000Z',
      });
    expect(quoteTwoRes.status).toBe(201);
    const quoteTwoId = quoteTwoRes.body.data.latest_quotation.id as number;

    advanceMs(90 * 60 * 1000); // 11:30 UTC (past 11:00 expiry)

    const expireEndpointRes = await request(app)
      .post('/api/v1/stitching/tailor/quotations/expire')
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`);
    expect(expireEndpointRes.status).toBe(200);
    expect(expireEndpointRes.body.data.expired_quotation_ids).toContain(quoteTwoId);

    const acceptExpiredRes = await request(app)
      .post(`/api/v1/stitching/requests/${reqTwoId}/quotations/${quoteTwoId}/accept`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(acceptExpiredRes.status).toBe(409);

    // Create Request 3, quote, and accept before expiry -> QUOTED -> ACCEPTED
    const createThree = await request(app)
      .post('/api/v1/stitching/requests')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        tailor_id: approvedTailorOne.id,
        measurement_id: customerOneProfile.id,
        fabric_source: 'seller',
        design_image_urls: [savedDesignUrl],
      });
    const reqThreeId = createThree.body.data.stitch_request.id as number;

    const quoteThreeRes = await request(app)
      .post(`/api/v1/stitching/tailor/requests/${reqThreeId}/quotations`)
      .set('Authorization', `Bearer ${tailorOneAuth.accessToken}`)
      .send({
        price_paise: 195_000,
        promised_date: '2026-12-31',
        expires_at: '2026-12-25T11:30:00.000Z',
      });
    expect(quoteThreeRes.status).toBe(201);
    const quoteThreeId = quoteThreeRes.body.data.latest_quotation.id as number;

    const acceptValidRes = await request(app)
      .post(`/api/v1/stitching/requests/${reqThreeId}/quotations/${quoteThreeId}/accept`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(acceptValidRes.status).toBe(200);
    expect(acceptValidRes.body.data.stitch_request.status).toBe('ACCEPTED');
    expect(acceptValidRes.body.data.latest_quotation.status).toBe('accepted');

    // Cannot decline or re-accept an already accepted quotation
    const declineAfterAccept = await request(app)
      .post(`/api/v1/stitching/requests/${reqThreeId}/quotations/${quoteThreeId}/decline`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(declineAfterAccept.status).toBe(409);

    const tailorNotifs = await repositories.notifications.findWhere(
      (n) => n.user_id === tailorOneAuth.user.id,
    );
    expect(tailorNotifs.some((n) => n.message.includes('accepted quotation'))).toBe(true);
  });

  it('E2E-STI-02: completes tailor quotation send and customer acceptance via AccountApiClient', async () => {
    const {
      app,
      customerOne,
      tailorOneAuth,
      approvedTailorOne,
      customerOneProfile,
      savedDesignUrl,
    } = await setupQuotationEnv('2026-12-24T10:00:00.000Z');

    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const customerSession = buildStoredSession(customerOne, Date.now());
    const tailorSession = buildStoredSession(tailorOneAuth, Date.now());

    // Customer submits request
    const created = await api.createStitchRequest(customerSession, {
      tailor_id: approvedTailorOne.id,
      measurement_id: customerOneProfile.id,
      fabric_source: 'seller',
      design_image_urls: [savedDesignUrl],
    });
    expect(created.stitch_request.status).toBe('QUOTE_REQUESTED');

    // Tailor views assigned request and sends quotation
    const assigned = await api.listTailorStitchRequests(tailorSession);
    expect(assigned).toHaveLength(1);
    expect(assigned[0].stitch_request.id).toBe(created.stitch_request.id);

    const quoted = await api.sendStitchQuotation(tailorSession, created.stitch_request.id, {
      price_paise: 175_000,
      promised_date: '2026-12-30',
      expires_at: '2026-12-26T10:00:00.000Z',
    });
    expect(quoted.stitch_request.status).toBe('QUOTED');
    expect(quoted.latest_quotation?.status).toBe('sent');

    // Customer inspects and accepts quotation
    const customerList = await api.listStitchRequests(customerSession);
    expect(customerList[0].latest_quotation?.price_paise).toBe(175_000);

    const accepted = await api.acceptStitchQuotation(
      customerSession,
      created.stitch_request.id,
      quoted.latest_quotation!.id,
    );
    expect(accepted.stitch_request.status).toBe('ACCEPTED');
    expect(accepted.latest_quotation?.status).toBe('accepted');

    // Tailor sees updated ACCEPTED status on their workbench
    const tailorViewAfter = await api.getTailorStitchRequest(
      tailorSession,
      created.stitch_request.id,
    );
    expect(tailorViewAfter.stitch_request.status).toBe('ACCEPTED');
    expect(tailorViewAfter.latest_quotation?.status).toBe('accepted');
  });
});
