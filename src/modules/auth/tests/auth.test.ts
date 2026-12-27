import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  createErrorHandler,
  createInMemoryRepositories,
  sendSuccess,
} from '../../../shared/index.ts';
import { pickAuthRepositories } from '../repository/auth.repository.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../routes/auth.middleware.ts';
import { type AuthConfig, loadAuthConfig } from '../schema/auth.schema.ts';
import { AuthService } from '../service/auth.service.ts';
import {
  generateOtpCode,
  hashOtp,
  hashPassword,
  issueSignedToken,
  verifyOtpHash,
  verifyPassword,
  verifySignedToken,
} from '../service/crypto.ts';
import { FakeOtpProvider } from '../service/otp.provider.ts';

function createTestHarness() {
  let nowMs = Date.parse('2026-12-23T00:00:00.000Z');
  const repos = createInMemoryRepositories();
  const otpProvider = new FakeOtpProvider();
  const config: AuthConfig = {
    tokenSecret: 'test-signing-secret-value-for-unit-tests-only',
    accessTokenTtlSeconds: 60,
    refreshTokenTtlSeconds: 300,
    otpTtlSeconds: 120,
    otpMaxAttempts: 3,
    passwordResetTtlSeconds: 300,
    passwordResetMaxAttempts: 3,
    loginMaxAttempts: 3,
    loginLockoutMs: 60_000,
  };
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider,
    config,
    now: () => nowMs,
  });
  const app = createApp({ repositories: repos, authService });
  return {
    app,
    repos,
    otpProvider,
    authService,
    config,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    getNowMs: () => nowMs,
  };
}

describe('Auth module (Stage 5 — Email Primary Auth, Role Portals & Password Recovery)', () => {
  describe('Crypto & OTP helpers', () => {
    it('UNIT-AUTH-01: hashes and verifies passwords securely with scrypt', () => {
      const hash = hashPassword('StrongPass123!');
      expect(hash).not.toContain('StrongPass123!');
      expect(verifyPassword('StrongPass123!', hash)).toBe(true);
      expect(verifyPassword('WrongPass', hash)).toBe(false);
      expect(verifyPassword('anything', 'malformed')).toBe(false);
      expect(verifyPassword('anything', 'salt:')).toBe(false);
    });

    it('UNIT-AUTH-02: generates 6-digit OTPs, hashes/verifies them, and records emails in FakeOtpProvider', async () => {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);

      const secret = 'otp-test-secret';
      const hashed = hashOtp(code, secret);
      expect(verifyOtpHash(code, hashed, secret)).toBe(true);
      expect(verifyOtpHash('000000', hashed, secret)).toBe(false);
      expect(verifyOtpHash(code, 'deadbeef', secret)).toBe(false);

      const provider = new FakeOtpProvider();
      expect(provider.getLatestOtp('aarohi@example.com')).toBeNull();
      await provider.sendOtp('Aarohi@example.com', code);
      expect(provider.getLatestOtp('aarohi@example.com')).toBe(code);
      await provider.sendPasswordReset('Aarohi@example.com', '654321', 15);
      expect(provider.getLatestResetCode('aarohi@example.com')).toBe('654321');
      expect(provider.getAllMessages()).toHaveLength(2);
    });

    it('UNIT-AUTH-03: signs, verifies, rejects tampered/wrong-type/expired tokens', () => {
      const secret = 'token-secret-unit-test';
      const now = 1_700_000_000_000;
      const token = issueSignedToken(
        { sub: 1, role: 'customer', sid: 10, typ: 'access' },
        60,
        secret,
        now,
      );

      expect(verifySignedToken(token, secret, 'access', now)?.sub).toBe(1);
      expect(verifySignedToken(token, secret, 'refresh', now)).toBeNull();
      expect(verifySignedToken(token, secret, 'access', now + 61_000)).toBeNull();
      expect(verifySignedToken(`${token}x`, secret, 'access', now)).toBeNull();
      expect(verifySignedToken('not-a-token', secret, 'access', now)).toBeNull();
      expect(verifySignedToken('a.b.c', secret, 'access', now)).toBeNull();
    });

    it('UNIT-AUTH-04: loadAuthConfig reads env override or creates ephemeral secret', () => {
      const withEnv = loadAuthConfig({ AUTH_TOKEN_SECRET: 'custom-secret-at-least-16-chars' });
      expect(withEnv.tokenSecret).toBe('custom-secret-at-least-16-chars');

      const fallback = loadAuthConfig({});
      expect(fallback.tokenSecret.length).toBeGreaterThanOrEqual(32);
    });
  });

  describe('Registration, email validation & role escalation protection', () => {
    it('API-AUTH-01: registers customer, seller (pending), and tailor (pending) by email without leaking password_hash', async () => {
      const { app, repos } = createTestHarness();

      const custRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi Sharma',
        email: 'Aarohi@example.com',
        password: 'Password123!',
      });
      expect(custRes.status).toBe(201);
      expect(custRes.body.success).toBe(true);
      expect(custRes.body.data.user.role).toBe('customer');
      expect(custRes.body.data.user.email).toBe('aarohi@example.com');
      expect(custRes.body.data.user.password_hash).toBeUndefined();
      expect(custRes.body.data.approvalStatus).toBeNull();
      expect(await repos.customer_profiles.count()).toBe(1);

      const sellerRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Kavya Boutique',
        email: 'seller@example.com',
        password: 'Password123!',
        role: 'seller',
      });
      expect(sellerRes.status).toBe(201);
      expect(sellerRes.body.data.user.role).toBe('seller');
      expect(sellerRes.body.data.approvalStatus).toBe('pending');
      expect(await repos.sellers.count()).toBe(1);

      const tailorRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Meera Rao',
        email: 'tailor@example.com',
        password: 'Password123!',
        role: 'tailor',
      });
      expect(tailorRes.status).toBe(201);
      expect(tailorRes.body.data.user.role).toBe('tailor');
      expect(tailorRes.body.data.approvalStatus).toBe('pending');
      expect(await repos.tailors.count()).toBe(1);

      // Case-insensitive duplicate email rejected with 409
      const dupRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Duplicate',
        email: 'AAROHI@EXAMPLE.COM',
        password: 'Password123!',
      });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('CONFLICT');

      // Missing / invalid email or mobile-only registration rejected with 400
      const mobileOnlyRes = await request(app).post('/api/v1/auth/register').send({
        name: 'No Email',
        phone: '9876543210',
        password: 'Password123!',
      });
      expect(mobileOnlyRes.status).toBe(400);

      const badEmailRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Bad Email',
        email: 'not-an-email',
        password: 'Password123!',
      });
      expect(badEmailRes.status).toBe(400);
    });

    it('API-AUTH-02: blocks role escalation attempts (admin / guest) on public register', async () => {
      const { app } = createTestHarness();

      const adminAttempt = await request(app).post('/api/v1/auth/register').send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'Password123!',
        role: 'admin',
      });
      expect(adminAttempt.status).toBe(400);
      expect(adminAttempt.body.error.code).toBe('VALIDATION_ERROR');

      const guestAttempt = await request(app).post('/api/v1/auth/register').send({
        name: 'GuestTry',
        email: 'guesttry@example.com',
        password: 'Password123!',
        role: 'guest',
      });
      expect(guestAttempt.status).toBe(400);
    });
  });

  describe('Email OTP login & wrong-attempt lockout', () => {
    it('API-AUTH-03: requests email OTP without revealing code or account existence, verifies, and blocks replay', async () => {
      const { app, otpProvider } = createTestHarness();

      await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });

      const unknownReq = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ email: 'unknown@example.com' });
      const knownReq = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ email: 'aarohi@example.com' });

      expect(unknownReq.status).toBe(200);
      expect(knownReq.status).toBe(200);
      expect(knownReq.body.data).toEqual(unknownReq.body.data);
      expect(knownReq.body.data.otp).toBeUndefined();

      const otp = otpProvider.getLatestOtp('aarohi@example.com');
      expect(otp).toMatch(/^\d{6}$/);

      const verifyRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'aarohi@example.com', otp });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.accessToken).toBeTruthy();

      // Replay of same OTP is rejected
      const replayRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'aarohi@example.com', otp });
      expect(replayRes.status).toBe(401);
    });

    it('API-AUTH-04: blocks user after repeated wrong OTPs and rejects expired OTP', async () => {
      const { app, otpProvider, advanceMs } = createTestHarness();

      await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });
      await request(app).post('/api/v1/auth/otp/request').send({ email: 'aarohi@example.com' });
      const validOtp = otpProvider.getLatestOtp('aarohi@example.com')!;
      const wrongOtp = validOtp === '111111' ? '222222' : '111111';

      expect(
        (
          await request(app)
            .post('/api/v1/auth/otp/verify')
            .send({ email: 'aarohi@example.com', otp: wrongOtp })
        ).status,
      ).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/otp/verify')
            .send({ email: 'aarohi@example.com', otp: wrongOtp })
        ).status,
      ).toBe(401);

      const thirdWrong = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'aarohi@example.com', otp: wrongOtp });
      expect(thirdWrong.status).toBe(429);
      expect(thirdWrong.body.error.code).toBe('RATE_LIMITED');

      // Even the valid OTP is blocked once attempts hit the limit
      const validAfterLock = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'aarohi@example.com', otp: validOtp });
      expect(validAfterLock.status).toBe(429);

      // Fresh OTP expires after TTL
      await request(app).post('/api/v1/auth/otp/request').send({ email: 'aarohi@example.com' });
      const freshOtp = otpProvider.getLatestOtp('aarohi@example.com')!;
      advanceMs(121_000);
      const expiredRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'aarohi@example.com', otp: freshOtp });
      expect(expiredRes.status).toBe(401);

      // Unknown email returns 401
      const noUserRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'nobody@example.com', otp: '123456' });
      expect(noUserRes.status).toBe(401);
    });
  });

  describe('Password login, role enforcement, lockout, tokens, logout & recovery', () => {
    it('API-AUTH-05: supports email password login and locks out after repeated failures', async () => {
      const { app, advanceMs } = createTestHarness();

      await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });

      const okRes = await request(app).post('/api/v1/auth/login').send({
        email: 'AAROHI@example.com',
        password: 'Password123!',
        expectedRole: 'customer',
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.accessToken).toBeTruthy();

      // Portal role mismatch rejected with 403
      const wrongPortalRes = await request(app).post('/api/v1/auth/login').send({
        email: 'aarohi@example.com',
        password: 'Password123!',
        expectedRole: 'seller',
      });
      expect(wrongPortalRes.status).toBe(403);

      const unknownEmailRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'missing@example.com', password: 'Password123!' });
      expect(unknownEmailRes.status).toBe(401);
      expect(unknownEmailRes.body.error.message).toMatch(/no account found/i);

      const wrongPwRes1 = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'aarohi@example.com', password: 'bad' });
      expect(wrongPwRes1.status).toBe(401);
      expect(wrongPwRes1.body.error.message).toMatch(/incorrect password/i);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/login')
            .send({ email: 'aarohi@example.com', password: 'bad' })
        ).status,
      ).toBe(401);

      const lockedRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'aarohi@example.com', password: 'bad' });
      expect(lockedRes.status).toBe(429);

      const duringLock = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'aarohi@example.com', password: 'Password123!' });
      expect(duringLock.status).toBe(429);

      advanceMs(61_000);
      const afterLock = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'aarohi@example.com', password: 'Password123!' });
      expect(afterLock.status).toBe(200);
    });

    it('API-AUTH-06: protects /me against missing, malformed, and expired tokens', async () => {
      const { app, advanceMs } = createTestHarness();

      const reg = await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });
      const { accessToken } = reg.body.data;

      expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
      expect(
        (await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer   ')).status,
      ).toBe(401);
      expect(
        (await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer invalid.tok.en'))
          .status,
      ).toBe(401);

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe('aarohi@example.com');

      advanceMs(61_000);
      const expiredMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(expiredMe.status).toBe(401);
    });

    it('API-AUTH-07: refreshes active tokens and rejects access token used as refresh token', async () => {
      const { app, advanceMs } = createTestHarness();

      const reg = await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });
      const { accessToken, refreshToken } = reg.body.data;

      const wrongType = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: accessToken });
      expect(wrongType.status).toBe(401);

      advanceMs(65_000);
      const refreshed = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
      expect(refreshed.status).toBe(200);
      expect(refreshed.body.data.accessToken).toBeTruthy();

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
      expect(meRes.status).toBe(200);
    });

    it('API-AUTH-08: logout revokes session so access and refresh tokens stop working', async () => {
      const { app } = createTestHarness();

      const reg = await request(app).post('/api/v1/auth/register').send({
        name: 'Aarohi',
        email: 'aarohi@example.com',
        password: 'Password123!',
      });
      const { accessToken, refreshToken } = reg.body.data;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.data).toEqual({ loggedOut: true });

      expect(
        (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`))
          .status,
      ).toBe(401);
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(
        401,
      );
    });

    it('API-AUTH-10: supports forgot-password -> reset-password email recovery and revokes old sessions across roles', async () => {
      const { app, otpProvider, repos } = createTestHarness();

      const sellerReg = await request(app).post('/api/v1/auth/register').send({
        name: 'Seller Studio',
        email: 'studio@example.com',
        password: 'OldPassword123!',
        role: 'seller',
      });
      const oldToken = sellerReg.body.data.accessToken;

      await repos.users.create({
        role: 'admin',
        name: 'Platform Admin',
        email: 'admin-recovery@example.com',
        phone: null,
        password_hash: hashPassword('AdminOld123!'),
        status: 'active',
      });

      const unknownForgot = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'missing@example.com' });
      const knownForgot = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'studio@example.com' });
      expect(unknownForgot.status).toBe(200);
      expect(knownForgot.status).toBe(200);
      expect(knownForgot.body.data).toEqual(unknownForgot.body.data);

      const sellerResetCode = otpProvider.getLatestResetCode('studio@example.com')!;
      expect(sellerResetCode).toMatch(/^\d{6}$/);

      // Cannot use a password-reset code as a login OTP
      const crossPurposeLoginOtp = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: 'studio@example.com', otp: sellerResetCode });
      expect(crossPurposeLoginOtp.status).toBe(401);

      const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
        email: 'studio@example.com',
        code: sellerResetCode,
        newPassword: 'NewPassword456!',
      });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.data.reset).toBe(true);

      // Replay rejected
      const replayReset = await request(app).post('/api/v1/auth/reset-password').send({
        email: 'studio@example.com',
        code: sellerResetCode,
        newPassword: 'AnotherPassword789!',
      });
      expect(replayReset.status).toBe(401);

      // Previous access token was revoked on reset
      const oldMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${oldToken}`);
      expect(oldMe.status).toBe(401);

      // Old password fails; new password succeeds under seller portal
      const oldLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'studio@example.com',
        password: 'OldPassword123!',
        expectedRole: 'seller',
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'studio@example.com',
        password: 'NewPassword456!',
        expectedRole: 'seller',
      });
      expect(newLogin.status).toBe(200);

      // Admin password recovery also works by registered email
      await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'admin-recovery@example.com' })
        .expect(200);
      const adminResetCode = otpProvider.getLatestResetCode('admin-recovery@example.com')!;
      await request(app)
        .post('/api/v1/auth/reset-password')
        .send({
          email: 'admin-recovery@example.com',
          code: adminResetCode,
          newPassword: 'AdminNewPass789!',
        })
        .expect(200);
      const adminNewLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'admin-recovery@example.com',
        password: 'AdminNewPass789!',
        expectedRole: 'admin',
      });
      expect(adminNewLogin.status).toBe(200);
    });
  });

  describe('Role guards & blocked accounts', () => {
    it('API-AUTH-09: customer token cannot reach seller, tailor, or admin routes; blocked user rejected', async () => {
      const { app, authService, repos } = createTestHarness();

      const protectedApp = express();
      protectedApp.use(express.json());
      const authGuard = requireAuth(authService);
      protectedApp.get(
        '/customer',
        authGuard,
        requireRole('customer'),
        (req: AuthenticatedRequest, res) => sendSuccess(res, { role: req.auth!.role }),
      );
      protectedApp.get(
        '/seller',
        authGuard,
        requireRole('seller'),
        (req: AuthenticatedRequest, res) => sendSuccess(res, { role: req.auth!.role }),
      );
      protectedApp.get(
        '/tailor',
        authGuard,
        requireRole('tailor'),
        (req: AuthenticatedRequest, res) => sendSuccess(res, { role: req.auth!.role }),
      );
      protectedApp.get(
        '/admin',
        authGuard,
        requireRole('admin'),
        (req: AuthenticatedRequest, res) => sendSuccess(res, { role: req.auth!.role }),
      );
      protectedApp.get('/unauth-role-guard', requireRole('admin'), (_req, res) =>
        sendSuccess(res, { ok: true }),
      );
      protectedApp.use(createErrorHandler());

      const cust = await request(app).post('/api/v1/auth/register').send({
        name: 'Customer',
        email: 'customer@example.com',
        password: 'Password123!',
      });
      const custToken = cust.body.data.accessToken;

      expect(
        (await request(protectedApp).get('/customer').set('Authorization', `Bearer ${custToken}`))
          .status,
      ).toBe(200);
      expect(
        (await request(protectedApp).get('/seller').set('Authorization', `Bearer ${custToken}`))
          .status,
      ).toBe(403);
      expect(
        (await request(protectedApp).get('/tailor').set('Authorization', `Bearer ${custToken}`))
          .status,
      ).toBe(403);
      expect(
        (await request(protectedApp).get('/admin').set('Authorization', `Bearer ${custToken}`))
          .status,
      ).toBe(403);
      expect((await request(protectedApp).get('/unauth-role-guard')).status).toBe(401);

      // Provision admin directly through repository (never via public register)
      await repos.users.create({
        role: 'admin',
        name: 'Platform Admin',
        email: 'admin@example.com',
        phone: null,
        password_hash: hashPassword('AdminPass123!'),
        status: 'active',
      });
      const adminLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'admin@example.com',
        password: 'AdminPass123!',
        expectedRole: 'admin',
      });
      expect(
        (
          await request(protectedApp)
            .get('/admin')
            .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`)
        ).status,
      ).toBe(200);

      // Blocking customer immediately denies access token, password login, and OTP verify
      const custId = cust.body.data.user.id;
      await request(app).post('/api/v1/auth/otp/request').send({ email: 'customer@example.com' });
      await repos.users.update(custId, { status: 'blocked' });

      expect(
        (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${custToken}`))
          .status,
      ).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/login')
            .send({ email: 'customer@example.com', password: 'Password123!' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/otp/verify')
            .send({ email: 'customer@example.com', otp: '123456' })
        ).status,
      ).toBe(403);
    });

    it('API-AUTH-11: supports dev-only one-click demo login for customer, approved seller, & admin, rejects invalid role, and disables in production', async () => {
      const { app, repos } = createTestHarness();

      const customerDemo = await request(app)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'customer', device: 'web' });
      expect(customerDemo.status).toBe(200);
      expect(customerDemo.body.data.user.email).toBe('demo.customer@mystylecloset.in');
      expect(customerDemo.body.data.user.role).toBe('customer');
      expect(customerDemo.body.data.accessToken).toBeTruthy();

      const sellerDemo = await request(app)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'seller', device: 'web' });
      expect(sellerDemo.status).toBe(200);
      expect(sellerDemo.body.data.user.email).toBe('demo.seller@mystylecloset.in');
      expect(sellerDemo.body.data.user.role).toBe('seller');
      expect(sellerDemo.body.data.approvalStatus).toBe('approved');
      expect((await repos.shops.count())).toBe(1);

      const adminDemo = await request(app)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'admin', device: 'web' });
      expect(adminDemo.status).toBe(200);
      expect(adminDemo.body.data.user.email).toBe('demo.admin@mystylecloset.in');
      expect(adminDemo.body.data.user.role).toBe('admin');

      const invalidDemo = await request(app)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'superadmin', device: 'web' });
      expect(invalidDemo.status).toBe(400);

      // Production mode does not expose /demo-login for any role
      const prodApp = createApp({
        repositories: repos,
        config: (await import('../../../shared/index.ts')).loadConfig({ NODE_ENV: 'production' }),
      });
      const prodDemoAdmin = await request(prodApp)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'admin' });
      expect(prodDemoAdmin.status).toBe(404);
      const prodDemoCustomer = await request(prodApp)
        .post('/api/v1/auth/demo-login')
        .send({ role: 'customer' });
      expect(prodDemoCustomer.status).toBe(404);
    });
  });
});
