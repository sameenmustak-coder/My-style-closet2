import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  createInMemoryRepositories,
  ForbiddenError,
  NotFoundError,
} from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { hashPassword } from '../../auth/service/crypto.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickTailorRepositories } from '../repository/tailor.repository.ts';
import { validateServiceList } from '../schema/tailor.schema.ts';
import { TailorService } from '../service/tailor.service.ts';

async function setupTailorTestApp() {
  const repos = createInMemoryRepositories();
  const tailorService = new TailorService(pickTailorRepositories(repos));
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-tailor-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService, tailorService });

  await repos.users.create({
    role: 'admin',
    name: 'Platform Admin',
    phone: '9000000000',
    email: 'admin@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin@example.com',
    password: 'AdminPass123!',
  });

  const registerTailor = async (name: string, email: string) => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      email,
      password: 'Password123!',
      role: 'tailor',
    });
    return {
      userId: res.body.data.user.id as number,
      token: res.body.data.accessToken as string,
    };
  };

  return {
    app,
    repos,
    tailorService,
    adminToken: adminLogin.body.data.accessToken as string,
    registerTailor,
  };
}

describe('Tailor profiles and approval (Stage 8 — TAI-01, ADM-01, DB 5)', () => {
  it('UNIT-TAI-01: validateServiceList rejects empty list, duplicate garment types, bad prices, and extra fields', () => {
    expect(() => validateServiceList([])).toThrow(/empty/i);
    expect(() =>
      validateServiceList([
        { garment_type: 'Blouse', base_price_paise: 65000 },
        { garment_type: 'blouse', base_price_paise: 70000 },
      ]),
    ).toThrow(/Duplicate/);
    expect(() => validateServiceList([{ garment_type: 'Blouse', base_price_paise: 0 }])).toThrow();
    expect(() =>
      validateServiceList([{ garment_type: 'Blouse', base_price_paise: -100 }]),
    ).toThrow();
    expect(() =>
      validateServiceList([{ garment_type: 'Blouse', base_price_paise: 500.5 }]),
    ).toThrow();
    expect(() =>
      validateServiceList([{ garment_type: 'Blouse', base_price_paise: 50000, extra: true }]),
    ).toThrow();
  });

  it('API-TAI-01: creates/updates tailor profile with skills, price list, turnaround, and service area', async () => {
    const { app, registerTailor } = await setupTailorTestApp();
    const tailor = await registerTailor('Meera Rao', 'meera.tai1@mystylecloset.test');

    const badTurnaround = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({ turnaround_days: 0, service_area: 'Gokak' });
    expect(badTurnaround.status).toBe(400);

    const badPriceList = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({
        turnaround_days: 7,
        service_area: 'Gokak',
        services: [{ garment_type: 'Blouse', base_price_paise: -500 }],
      });
    expect(badPriceList.status).toBe(400);

    const saved = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({
        turnaround_days: 6,
        service_area: 'Gokak, Karnataka',
        services: [
          { garment_type: 'Blouse', base_price_paise: 65000 },
          { garment_type: 'Lehenga', base_price_paise: 250000 },
        ],
      });
    expect(saved.status).toBe(200);
    expect(saved.body.data.tailor.status).toBe('pending');
    expect(saved.body.data.tailor.turnaround_days).toBe(6);
    expect(saved.body.data.skills).toEqual(['Blouse', 'Lehenga']);
    expect(saved.body.data.services).toHaveLength(2);

    // Replace price list via PUT /me/services
    const replaced = await request(app)
      .put('/api/v1/tailors/me/services')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({
        services: [{ garment_type: 'Anarkali Suit', base_price_paise: 180000 }],
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.skills).toEqual(['Anarkali Suit']);
    expect(replaced.body.data.services).toHaveLength(1);

    const me = await request(app)
      .get('/api/v1/tailors/me')
      .set('Authorization', `Bearer ${tailor.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.name).toBe('Meera Rao');
  });

  it('API-TAI-02: only approved tailors appear publicly and can be chosen for stitching', async () => {
    const { app, repos, tailorService, adminToken, registerTailor } = await setupTailorTestApp();
    const tailor = await registerTailor('Meera Rao', 'meera.tai2@mystylecloset.test');

    const saved = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({
        turnaround_days: 5,
        service_area: 'Gokak',
        services: [{ garment_type: 'Blouse', base_price_paise: 65000 }],
      });
    const tailorId = saved.body.data.tailor.id;

    // Pending tailor is hidden publicly and blocked from stitching
    expect((await request(app).get('/api/v1/tailors')).body.data).toHaveLength(0);
    expect((await request(app).get(`/api/v1/tailors/${tailorId}`)).status).toBe(404);
    await expect(tailorService.assertTailorAvailableForStitching(tailorId)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(tailorService.assertTailorAvailableForStitching(9999)).rejects.toThrow(
      NotFoundError,
    );

    // Approve -> visible publicly & eligible for stitching
    const approved = await request(app)
      .post(`/api/v1/admin/tailors/${tailorId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approved.status).toBe(200);
    expect(approved.body.data.tailor.status).toBe('approved');
    expect((await repos.audit_logs.findWhere((a) => a.action === 'tailor_approved')).length).toBe(
      1,
    );
    expect(await repos.notifications.count()).toBe(1);

    const publicList = await request(app).get('/api/v1/tailors?service_area=gokak&skill=blouse');
    expect(publicList.status).toBe(200);
    expect(publicList.body.data).toHaveLength(1);
    expect(publicList.body.data[0].tailor.id).toBe(tailorId);

    const noSkillMatch = await request(app).get('/api/v1/tailors?skill=saree');
    expect(noSkillMatch.body.data).toHaveLength(0);

    const noAreaMatch = await request(app).get('/api/v1/tailors?service_area=mumbai');
    expect(noAreaMatch.body.data).toHaveLength(0);

    const detail = await request(app).get(`/api/v1/tailors/${tailorId}`);
    expect(detail.status).toBe(200);
    expect((await tailorService.assertTailorAvailableForStitching(tailorId)).id).toBe(tailorId);

    // Redundant approve returns 409
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/tailors/${tailorId}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(409);

    // Suspend -> hidden publicly & blocked from stitching
    const suspended = await request(app)
      .post(`/api/v1/admin/tailors/${tailorId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Repeated missed delivery dates' });
    expect(suspended.status).toBe(200);
    expect((await request(app).get('/api/v1/tailors')).body.data).toHaveLength(0);
    await expect(tailorService.assertTailorAvailableForStitching(tailorId)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('API-TAI-03: handles rejection with reason, resubmission to pending, admin filters, and RBAC', async () => {
    const { app, adminToken, registerTailor } = await setupTailorTestApp();
    const tailor = await registerTailor('Asha Stitch', 'asha.tai3@mystylecloset.test');

    const saved = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({ turnaround_days: 10, service_area: 'Belagavi' });
    const tailorId = saved.body.data.tailor.id;

    // Missing reason returns 400
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/tailors/${tailorId}/reject`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({})
      ).status,
    ).toBe(400);

    const rejected = await request(app)
      .post(`/api/v1/admin/tailors/${tailorId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Service area outside launch zone' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.tailor.status).toBe('rejected');

    const filtered = await request(app)
      .get('/api/v1/admin/tailors?status=rejected')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);

    // Resubmit returns to pending
    const resub = await request(app)
      .post('/api/v1/tailors/profile')
      .set('Authorization', `Bearer ${tailor.token}`)
      .send({ turnaround_days: 8, service_area: 'Gokak' });
    expect(resub.status).toBe(200);
    expect(resub.body.data.tailor.status).toBe('pending');

    // RBAC & bad query/ID checks
    expect(
      (
        await request(app)
          .get('/api/v1/admin/tailors')
          .set('Authorization', `Bearer ${tailor.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/tailors?status=bad')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(400);
    expect((await request(app).get('/api/v1/tailors/abc')).status).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/tailors/9999/approve')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(404);
  });
});
