import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createInMemoryRepositories } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';

async function setupCustomerTestApp() {
  const repos = createInMemoryRepositories();
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-customer-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService });

  const registerCustomer = async (name: string, identifier: string) => {
    const email = identifier.includes('@') ? identifier : `cust-${identifier}@example.com`;
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      email,
      password: 'Password123!',
      role: 'customer',
    });
    return {
      userId: res.body.data.user.id as number,
      token: res.body.data.accessToken as string,
    };
  };

  return { app, repos, registerCustomer };
}

describe('Customer profile & addresses module (Stage 6 — CUS-02, DB 4)', () => {
  it('API-CUS-01: reads and updates customer profile with valid fields and rejects invalid birth_date/language', async () => {
    const { app, registerCustomer } = await setupCustomerTestApp();
    const userA = await registerCustomer('Aarohi Sharma', '9876543210');

    const initial = await request(app)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(initial.status).toBe(200);
    expect(initial.body.data.user.name).toBe('Aarohi Sharma');
    expect(initial.body.data.user.password_hash).toBeUndefined();
    expect(initial.body.data.profile.preferred_language).toBe('en');

    const updated = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Aarohi S.',
        email: 'aarohi@example.com',
        birth_date: '1998-05-14',
        preferred_language: 'kn',
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.name).toBe('Aarohi S.');
    expect(updated.body.data.user.email).toBe('aarohi@example.com');
    expect(updated.body.data.profile.birth_date).toBe('1998-05-14');
    expect(updated.body.data.profile.preferred_language).toBe('kn');

    const badDate = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ birth_date: '1998-02-31' });
    expect(badDate.status).toBe(400);

    const badLang = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ preferred_language: 'fr' });
    expect(badLang.status).toBe(400);
  });

  it('API-CUS-02: enforces Indian 6-digit pincode validation on add and edit', async () => {
    const { app, registerCustomer } = await setupCustomerTestApp();
    const userA = await registerCustomer('Aarohi', '9876543210');

    for (const badPin of ['000000', '12345', '1234567', '59130A', '091307']) {
      const res = await request(app)
        .post('/api/v1/customer/addresses')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({
          label: 'Home',
          line1: 'MG Road',
          city: 'Gokak',
          state: 'Karnataka',
          pincode: badPin,
        });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    const created = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        label: 'Home',
        line1: 'MG Road',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
      });
    expect(created.status).toBe(201);

    const badUpdate = await request(app)
      .patch(`/api/v1/customer/addresses/${created.body.data.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ pincode: '123' });
    expect(badUpdate.status).toBe(400);
  });

  it('API-CUS-03: enforces exactly one default address across add, edit, set-default, and delete', async () => {
    const { app, registerCustomer } = await setupCustomerTestApp();
    const userA = await registerCustomer('Aarohi', '9876543210');

    // First address is automatically default even if is_default: false
    const a1 = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        label: 'Home',
        line1: 'MG Road',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
        is_default: false,
      });
    expect(a1.status).toBe(201);
    expect(a1.body.data.is_default).toBe(true);

    // Adding non-default keeps first default intact
    const a2 = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        label: 'Work',
        line1: 'Market Street',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
      });
    expect(a2.status).toBe(201);
    expect(a2.body.data.is_default).toBe(false);

    // Adding a3 with is_default: true demotes a1
    const a3 = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        label: 'Parents',
        line1: 'Station Road',
        city: 'Belagavi',
        state: 'Karnataka',
        pincode: '590001',
        is_default: true,
      });
    expect(a3.status).toBe(201);
    expect(a3.body.data.is_default).toBe(true);

    const list1 = await request(app)
      .get('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(list1.body.data.filter((a: { is_default: boolean }) => a.is_default)).toHaveLength(1);
    expect(list1.body.data[0].id).toBe(a3.body.data.id);

    // Unsetting the active default directly is rejected
    const unsetDefault = await request(app)
      .patch(`/api/v1/customer/addresses/${a3.body.data.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ is_default: false });
    expect(unsetDefault.status).toBe(400);

    // Switching default via PATCH /addresses/:id/default keeps exactly one default
    const switchRes = await request(app)
      .patch(`/api/v1/customer/addresses/${a2.body.data.id}/default`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.data.is_default).toBe(true);

    // Updating a1 with is_default: true switches default to a1
    const patchSwitch = await request(app)
      .patch(`/api/v1/customer/addresses/${a1.body.data.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ line1: 'MG Road Cross', is_default: true });
    expect(patchSwitch.status).toBe(200);
    expect(patchSwitch.body.data.line1).toBe('MG Road Cross');
    expect(patchSwitch.body.data.is_default).toBe(true);

    // Deleting current default auto-promotes one remaining address
    const delDefault = await request(app)
      .delete(`/api/v1/customer/addresses/${a1.body.data.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(delDefault.status).toBe(200);

    const listAfterDel = await request(app)
      .get('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(listAfterDel.body.data).toHaveLength(2);
    expect(
      listAfterDel.body.data.filter((a: { is_default: boolean }) => a.is_default),
    ).toHaveLength(1);
    expect(listAfterDel.body.data[0].id).toBe(a2.body.data.id);
  });

  it('API-CUS-04: isolates ownership — user A cannot read, edit, set default, or delete user B addresses', async () => {
    const { app, registerCustomer } = await setupCustomerTestApp();
    const userA = await registerCustomer('User A', '9876543210');
    const userB = await registerCustomer('User B', '9876543211');

    const bAddr = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        label: 'B Home',
        line1: 'Secret Lane',
        city: 'Hubballi',
        state: 'Karnataka',
        pincode: '580020',
      });
    const bId = bAddr.body.data.id;

    // User A list excludes B's address
    const aList = await request(app)
      .get('/api/v1/customer/addresses')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(aList.body.data).toHaveLength(0);

    // User A cannot read, update, set default, or delete B's address (all return 404)
    expect(
      (
        await request(app)
          .get(`/api/v1/customer/addresses/${bId}`)
          .set('Authorization', `Bearer ${userA.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/customer/addresses/${bId}`)
          .set('Authorization', `Bearer ${userA.token}`)
          .send({ label: 'Hacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/customer/addresses/${bId}/default`)
          .set('Authorization', `Bearer ${userA.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/customer/addresses/${bId}`)
          .set('Authorization', `Bearer ${userA.token}`)
      ).status,
    ).toBe(404);

    // B's address remains intact
    const bCheck = await request(app)
      .get(`/api/v1/customer/addresses/${bId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(bCheck.status).toBe(200);
    expect(bCheck.body.data.label).toBe('B Home');

    // Invalid ID returns 400
    expect(
      (
        await request(app)
          .get('/api/v1/customer/addresses/abc')
          .set('Authorization', `Bearer ${userA.token}`)
      ).status,
    ).toBe(400);
  });

  it('API-CUS-05: blocks unauthenticated users and non-customer roles from customer routes', async () => {
    const { app } = await setupCustomerTestApp();

    expect((await request(app).get('/api/v1/customer/profile')).status).toBe(401);

    const seller = await request(app).post('/api/v1/auth/register').send({
      name: 'Seller Shop',
      email: 'seller-cus-test@example.com',
      password: 'Password123!',
      role: 'seller',
    });
    expect(
      (
        await request(app)
          .get('/api/v1/customer/addresses')
          .set('Authorization', `Bearer ${seller.body.data.accessToken}`)
      ).status,
    ).toBe(403);
  });
});
