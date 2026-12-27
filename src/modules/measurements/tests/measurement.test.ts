import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig, ValidationError } from '../../../shared/index.ts';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import { buildStoredSession } from '../../account/services/sessionStore.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import {
  convertDraftUnit,
  EMPTY_MEASUREMENT_VALUES,
  validateMeasurementDraft,
} from '../components/MeasurementProfilesPanel.tsx';
import { pickMeasurementRepositories } from '../repository/measurement.repository.ts';
import {
  convertMeasurementRecord,
  convertMeasurementValue,
  MEASUREMENT_GUIDE,
  validateMeasurementsMap,
} from '../schema/measurement.schema.ts';
import { MeasurementService } from '../service/measurement.service.ts';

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
      agent.send(init.body as string);
    }

    const res = await agent;
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

async function setupMeasurementEnv() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-21-measurement-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const measurementService = new MeasurementService(pickMeasurementRepositories(repositories));
  const app = createApp({ config, repositories, authService, measurementService });

  const customerOne = await authService.register({
    name: 'Ananya Deshmukh',
    email: 'ananya-meas@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const customerTwo = await authService.register({
    name: 'Meera Joshi',
    email: 'meera-meas@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });

  const sellerAuth = await authService.register({
    name: 'Seller One',
    email: 'seller-meas@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });

  return { app, customerOne, customerTwo, sellerAuth };
}

describe('Stage 21: Measurement profiles unit, API, and E2E tests', () => {
  it('UNIT-MEA-01: rejects impossible values, missing required fields, and unknown keys', () => {
    expect(() =>
      validateMeasurementsMap({ bust: -5, waist: 28, hip: 38, length: 42 }, 'inch'),
    ).toThrow(ValidationError);

    expect(() =>
      validateMeasurementsMap({ bust: 0, waist: 28, hip: 38, length: 42 }, 'inch'),
    ).toThrow(ValidationError);

    expect(() =>
      validateMeasurementsMap({ bust: 300, waist: 28, hip: 38, length: 42 }, 'inch'),
    ).toThrow(ValidationError);

    expect(() =>
      validateMeasurementsMap({ bust: 34, waist: 28, hip: 38, length: 1200 }, 'cm'),
    ).toThrow(ValidationError);

    expect(() =>
      validateMeasurementsMap({ bust: Number.NaN, waist: 28, hip: 38, length: 42 }, 'inch'),
    ).toThrow(ValidationError);

    expect(() => validateMeasurementsMap({ bust: 34, waist: 28, hip: 38 }, 'inch')).toThrow(
      ValidationError,
    );

    expect(() =>
      validateMeasurementsMap({ bust: 34, waist: 28, hip: 38, length: 42, shoe_size: 8 }, 'inch'),
    ).toThrow(ValidationError);

    const draftCheck = validateMeasurementDraft({
      id: null,
      label: '',
      unit: 'inch',
      values: {
        ...EMPTY_MEASUREMENT_VALUES,
        bust: '-10',
        waist: '28',
        hip: '500',
        length: '',
        neck_depth: '20',
      },
    });

    expect(draftCheck.errors.label).toBeDefined();
    expect(draftCheck.errors.bust).toContain('between 22 and 65 inch');
    expect(draftCheck.errors.hip).toContain('between 26 and 69 inch');
    expect(draftCheck.errors.length).toContain('required');
    expect(draftCheck.errors.neck_depth).toContain('between 2 and 14 inch');
  });

  it('UNIT-MEA-02: performs exact inch <-> cm conversions across values, records, and drafts', () => {
    expect(convertMeasurementValue(36, 'inch', 'cm')).toBe(91.44);
    expect(convertMeasurementValue(91.44, 'cm', 'inch')).toBe(36);
    expect(convertMeasurementValue(40, 'cm', 'cm')).toBe(40);
    expect(() => convertMeasurementValue(Number.POSITIVE_INFINITY, 'inch', 'cm')).toThrow(
      ValidationError,
    );

    const recordCm = convertMeasurementRecord(
      { bust: 36, waist: 30, hip: 40, length: 44 },
      'inch',
      'cm',
    );
    expect(recordCm).toEqual({
      bust: 91.44,
      waist: 76.2,
      hip: 101.6,
      length: 111.76,
    });

    const convertedDraft = convertDraftUnit(
      {
        id: null,
        label: 'Festive Kurti',
        unit: 'inch',
        values: {
          ...EMPTY_MEASUREMENT_VALUES,
          bust: '36',
          waist: '30',
          hip: '40',
          length: '44',
        },
      },
      'cm',
    );
    expect(convertedDraft.unit).toBe('cm');
    expect(convertedDraft.values.bust).toBe('91.44');
    expect(convertedDraft.values.waist).toBe('76.2');
    expect(convertedDraft.values.hip).toBe('101.6');
    expect(convertedDraft.values.length).toBe('111.76');
  });

  it('API-MEA-01: supports public guide, CRUD, unit query/conversion, duplicate guard, and customer isolation', async () => {
    const { app, customerOne, customerTwo, sellerAuth } = await setupMeasurementEnv();

    const guideRes = await request(app).get('/api/v1/measurements/guide');
    expect(guideRes.status).toBe(200);
    expect(guideRes.body.data.cm_per_inch).toBe(2.54);
    expect(guideRes.body.data.fields.length).toBe(MEASUREMENT_GUIDE.fields.length);
    expect(guideRes.body.data.fields[0].howToMeasure).toContain('bust');

    const unauthRes = await request(app).get('/api/v1/customer/measurements');
    expect(unauthRes.status).toBe(401);

    const sellerForbiddenRes = await request(app)
      .get('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${sellerAuth.accessToken}`);
    expect(sellerForbiddenRes.status).toBe(403);

    const invalidCreate = await request(app)
      .post('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        label: 'Impossible',
        unit: 'inch',
        measurements: { bust: 5, waist: 28, hip: 38, length: 42 },
      });
    expect(invalidCreate.status).toBe(400);
    expect(invalidCreate.body.error.code).toBe('VALIDATION_ERROR');

    const createdRes = await request(app)
      .post('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        label: 'Daily Kurti',
        unit: 'inch',
        measurements: {
          bust: 36,
          waist: 30,
          hip: 40,
          length: 44,
          shoulder: 14.5,
        },
      });
    expect(createdRes.status).toBe(201);
    const profileId = createdRes.body.data.id as number;
    expect(createdRes.body.data.label).toBe('Daily Kurti');
    expect(createdRes.body.data.unit).toBe('inch');
    expect(createdRes.body.data.measurements.bust).toBe(36);

    const dupRes = await request(app)
      .post('/api/v1/customer/measurements')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        label: 'daily kurti',
        unit: 'inch',
        measurements: { bust: 34, waist: 28, hip: 38, length: 42 },
      });
    expect(dupRes.status).toBe(409);

    const listInCmRes = await request(app)
      .get('/api/v1/customer/measurements?unit=cm')
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(listInCmRes.status).toBe(200);
    expect(listInCmRes.body.data).toHaveLength(1);
    expect(listInCmRes.body.data[0].unit).toBe('cm');
    expect(listInCmRes.body.data[0].measurements.bust).toBe(91.44);
    expect(listInCmRes.body.data[0].measurements.shoulder).toBe(36.83);

    const convertEndpointRes = await request(app)
      .post('/api/v1/customer/measurements/convert')
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({
        from_unit: 'cm',
        to_unit: 'inch',
        measurements: { bust: 91.44, waist: 76.2, hip: 101.6, length: 111.76 },
      });
    expect(convertEndpointRes.status).toBe(200);
    expect(convertEndpointRes.body.data.unit).toBe('inch');
    expect(convertEndpointRes.body.data.measurements).toEqual({
      bust: 36,
      waist: 30,
      hip: 40,
      length: 44,
    });

    const patchUnitRes = await request(app)
      .patch(`/api/v1/customer/measurements/${profileId}`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`)
      .send({ unit: 'cm', convert_values: true });
    expect(patchUnitRes.status).toBe(200);
    expect(patchUnitRes.body.data.unit).toBe('cm');
    expect(patchUnitRes.body.data.measurements.bust).toBe(91.44);

    const idorGetRes = await request(app)
      .get(`/api/v1/customer/measurements/${profileId}`)
      .set('Authorization', `Bearer ${customerTwo.accessToken}`);
    expect(idorGetRes.status).toBe(404);

    const idorDeleteRes = await request(app)
      .delete(`/api/v1/customer/measurements/${profileId}`)
      .set('Authorization', `Bearer ${customerTwo.accessToken}`);
    expect(idorDeleteRes.status).toBe(404);

    const invalidQueryRes = await request(app)
      .get('/api/v1/customer/measurements?unit=mm')
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(invalidQueryRes.status).toBe(400);

    const deleteRes = await request(app)
      .delete(`/api/v1/customer/measurements/${profileId}`)
      .set('Authorization', `Bearer ${customerOne.accessToken}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted).toBe(true);
  });

  it('E2E-MEA-01: creates, fetches converted, updates, reuses, and deletes a profile via AccountApiClient', async () => {
    const { app, customerOne } = await setupMeasurementEnv();
    const api = new AccountApiClient({ fetchImpl: createSupertestFetch(app) });
    const session = buildStoredSession(customerOne, Date.now());

    const guide = await api.getMeasurementGuide();
    expect(guide.fields.some((f) => f.key === 'bust' && f.required)).toBe(true);

    const created = await api.createMeasurementProfile(session, {
      label: 'Saree Blouse Fit',
      unit: 'inch',
      measurements: {
        bust: 34,
        waist: 28,
        hip: 38,
        length: 14.5,
        armhole: 15,
        neck_depth: 7.5,
      },
    });
    expect(created.id).toBeGreaterThan(0);

    const listedCm = await api.listMeasurementProfiles(session, 'cm');
    expect(listedCm).toHaveLength(1);
    expect(listedCm[0].measurements.bust).toBe(86.36);

    const fetchedInch = await api.getMeasurementProfile(session, created.id, 'inch');
    expect(fetchedInch.measurements.length).toBe(14.5);

    const converted = await api.convertMeasurements(session, {
      from_unit: 'inch',
      to_unit: 'cm',
      measurements: fetchedInch.measurements,
    });
    expect(converted.measurements.armhole).toBe(38.1);

    const updated = await api.updateMeasurementProfile(session, created.id, {
      label: 'Updated Blouse Fit',
      unit: 'inch',
      measurements: {
        bust: 35,
        waist: 29,
        hip: 38,
        length: 15,
      },
    });
    expect(updated.label).toBe('Updated Blouse Fit');
    expect(updated.measurements.bust).toBe(35);

    const deleted = await api.deleteMeasurementProfile(session, created.id);
    expect(deleted.deleted).toBe(true);

    const afterDelete = await api.listMeasurementProfiles(session);
    expect(afterDelete).toHaveLength(0);
  });
});
