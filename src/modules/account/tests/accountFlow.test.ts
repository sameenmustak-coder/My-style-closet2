import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { AccountApiClient, SessionExpiredError } from '../services/accountApi.ts';
import { buildStoredSession, isSessionExpired } from '../services/sessionStore.ts';
import {
  validateAddressForm,
  validateForgotPasswordRequestForm,
  validateLoginForm,
  validateOtpRequestForm,
  validateOtpVerifyForm,
  validateProfileForm,
  validateRegisterForm,
  validateResetPasswordForm,
} from '../services/validators.ts';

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

function setup() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const otpProvider = new FakeOtpProvider();
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider,
    config: {
      tokenSecret: 'stage-16-account-client-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      passwordResetTtlSeconds: 900,
      passwordResetMaxAttempts: 5,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ config, repositories, authService });
  return { app, otpProvider, fetchImpl: createSupertestFetch(app) };
}

describe('Stage 16: Customer account client, email validation, recovery, and session expiry', () => {
  it('UNIT-ACC-01: validates login, OTP, sign-up, forgot-password, reset-password, profile, and address forms accurately', () => {
    expect(validateLoginForm('not-an-email', '')).toEqual({
      email: 'Enter a valid email address.',
      password: 'Enter your password.',
    });
    expect(validateLoginForm('', 'secret')).toEqual({
      email: 'Email address is required.',
    });
    expect(validateLoginForm('ananya@example.com', 'secret')).toEqual({});

    expect(validateOtpRequestForm('bad')).toEqual({
      email: 'Enter a valid email address.',
    });
    expect(validateOtpVerifyForm('ananya@example.com', '12')).toEqual({
      otp: 'Enter the 6-digit OTP code.',
    });
    expect(validateOtpVerifyForm('ananya@example.com', '654321')).toEqual({});

    expect(validateRegisterForm({ name: 'A', email: 'bad', password: 'short' })).toEqual({
      name: 'Name must be between 2 and 100 characters.',
      email: 'Enter a valid email address.',
      password: 'Password must be at least 8 characters.',
    });
    expect(validateRegisterForm({ name: 'Ananya Rao', email: '', password: 'Password123!' })).toEqual(
      {
        email: 'Email address is required.',
      },
    );
    expect(
      validateRegisterForm({
        name: 'Ananya Rao',
        email: 'ananya@example.com',
        password: 'Password123!',
      }),
    ).toEqual({});

    expect(validateForgotPasswordRequestForm('bad')).toEqual({
      email: 'Enter a valid email address.',
    });
    expect(validateForgotPasswordRequestForm('ananya@example.com')).toEqual({});
    expect(
      validateResetPasswordForm({
        email: 'ananya@example.com',
        code: '12',
        newPassword: 'short',
        confirmPassword: 'other',
      }),
    ).toEqual({
      code: 'Enter the 6-digit reset code.',
      newPassword: 'Password must be at least 8 characters.',
      confirmPassword: 'Passwords do not match.',
    });
    expect(
      validateResetPasswordForm({
        email: 'ananya@example.com',
        code: '123456',
        newPassword: 'Password123!',
        confirmPassword: 'Password123!',
      }),
    ).toEqual({});

    expect(
      validateProfileForm({ name: 'Ananya', email: 'bad-email', birth_date: '2026-02-31' }),
    ).toEqual({
      email: 'Enter a valid email address.',
      birth_date: 'Enter a valid calendar date.',
    });
    expect(
      validateProfileForm({
        name: 'Ananya',
        email: 'ananya@example.com',
        birth_date: '1996-05-12',
      }),
    ).toEqual({});
    expect(validateProfileForm({ name: 'Ananya', email: '', birth_date: '12-05-1996' })).toEqual({
      birth_date: 'Use YYYY-MM-DD format.',
    });

    expect(
      validateAddressForm({
        label: '',
        line1: 'ab',
        city: 'G',
        state: 'K',
        pincode: '012345',
      }),
    ).toEqual({
      label: 'Enter a short label (e.g. Home, Work).',
      line1: 'Street address must be at least 3 characters.',
      city: 'Enter a valid city name.',
      state: 'Enter a valid state name.',
      pincode: 'Enter a valid 6-digit Indian pincode.',
    });
    expect(
      validateAddressForm({
        label: 'Home',
        line1: '12 MG Road',
        city: 'Gokak',
        state: 'Karnataka',
        pincode: '591307',
      }),
    ).toEqual({});
  });

  it('UNIT-ACC-02: detects expired sessions accurately', () => {
    expect(isSessionExpired(null, 1000)).toBe(true);
    const session = buildStoredSession(
      {
        accessToken: 'a',
        refreshToken: 'r',
        expiresInSeconds: 60,
        user: {
          id: 1,
          role: 'customer',
          name: 'Ananya',
          email: 'ananya@example.com',
          phone: null,
          status: 'active',
          created_at: '2026-12-23T00:00:00.000Z',
          updated_at: '2026-12-23T00:00:00.000Z',
        },
        approvalStatus: null,
      },
      1_000,
    );
    expect(isSessionExpired(session, 60_999)).toBe(false);
    expect(isSessionExpired(session, 61_000)).toBe(true);
    expect(isSessionExpired(session, 90_000)).toBe(true);
  });

  it('E2E-ACC-01: runs complete sign-up -> login -> profile edit -> address CRUD -> logout -> reset flow', async () => {
    const { fetchImpl, otpProvider } = setup();
    const api = new AccountApiClient({ fetchImpl });

    // Sign up by email
    const registered = await api.register({
      name: 'Ananya Rao',
      email: 'ananya@example.com',
      password: 'Password123!',
    });
    expect(registered.user.name).toBe('Ananya Rao');
    expect(registered.user.email).toBe('ananya@example.com');

    // Update profile
    const updatedProfile = await api.updateProfile(registered, {
      name: 'Ananya Kulkarni',
      birth_date: '1997-04-15',
      preferred_language: 'kn',
    });
    expect(updatedProfile.user.name).toBe('Ananya Kulkarni');
    expect(updatedProfile.profile.preferred_language).toBe('kn');

    // Address CRUD
    const home = await api.addAddress(registered, {
      label: 'Home',
      line1: '10 MG Road',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
    });
    expect(home.is_default).toBe(true);

    const work = await api.addAddress(registered, {
      label: 'Work',
      line1: '24 Station Road',
      city: 'Gokak',
      state: 'Karnataka',
      pincode: '591307',
    });
    expect(work.is_default).toBe(false);

    await api.setDefaultAddress(registered, work.id);
    const updatedAddr = await api.updateAddress(registered, home.id, {
      line1: '12 MG Road, Near Clock Tower',
    });
    expect(updatedAddr.line1).toContain('Clock Tower');

    const listed = await api.listAddresses(registered);
    expect(listed).toHaveLength(2);
    expect(listed[0].id).toBe(work.id);
    expect(listed[0].is_default).toBe(true);

    await api.deleteAddress(registered, home.id);
    expect(await api.listAddresses(registered)).toHaveLength(1);

    // Logout & sign back in with email + password
    await api.logout(registered);
    const loggedIn = await api.loginWithPassword('ananya@example.com', 'Password123!', 'customer');
    expect(loggedIn.user.name).toBe('Ananya Kulkarni');

    // Password recovery flow
    const resetReq = await api.requestPasswordReset('ananya@example.com');
    expect(resetReq.message).toContain('password reset instructions');
    const code = otpProvider.getLatestResetCode('ananya@example.com')!;
    expect(code).toMatch(/^\d{6}$/);

    await api.resetPassword({
      email: 'ananya@example.com',
      code,
      newPassword: 'UpdatedPassword123!',
    });
    const relogged = await api.loginWithPassword(
      'ananya@example.com',
      'UpdatedPassword123!',
      'customer',
    );
    expect(relogged.user.email).toBe('ananya@example.com');
  });

  it('E2E-ACC-02: refreshes expired access token transparently and redirects to login when refresh fails', async () => {
    const { fetchImpl } = setup();
    let nowMs = 10_000;
    const onSessionExpired = vi.fn();
    const onSessionUpdate = vi.fn();

    const api = new AccountApiClient({
      fetchImpl,
      now: () => nowMs,
      onSessionUpdate,
      onSessionExpired,
    });

    const session = await api.register({
      name: 'Meera Patil',
      email: 'meera.patil@example.com',
      password: 'Password123!',
    });

    // Advance past access token TTL -> should silently refresh and succeed
    nowMs += 901_000;
    const profile = await api.getProfile(session);
    expect(profile.user.name).toBe('Meera Patil');
    expect(onSessionExpired).not.toHaveBeenCalled();

    // Corrupt both tokens -> refresh fails -> triggers expired redirect callback & throws
    const expiredInvalid = {
      ...session,
      accessToken: 'invalid-access-token',
      refreshToken: 'invalid-refresh-token',
      expiresAtMs: nowMs - 5_000,
    };
    await expect(api.getProfile(expiredInvalid)).rejects.toBeInstanceOf(SessionExpiredError);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    // Also handle server 401 with un-expired client clock + bad refresh token
    const server401Session = {
      ...session,
      accessToken: 'tampered-access-token',
      refreshToken: 'tampered-refresh-token',
      expiresAtMs: nowMs + 60_000,
    };
    await expect(api.listAddresses(server401Session)).rejects.toBeInstanceOf(SessionExpiredError);
    expect(onSessionExpired).toHaveBeenCalledTimes(2);
  });

  it('E2E-ACC-03: completes email OTP request and verify login flow and surfaces invalid OTP error', async () => {
    const { fetchImpl, otpProvider } = setup();
    const api = new AccountApiClient({ fetchImpl });

    await api.register({
      name: 'Kavya Desai',
      email: 'kavya.desai@example.com',
      password: 'Password123!',
    });

    const otpReq = await api.requestOtp('kavya.desai@example.com');
    expect(otpReq.message).toContain('If the email address is registered');

    const sent = otpProvider.getLatestOtp('kavya.desai@example.com');
    expect(sent).toMatch(/^\d{6}$/);

    await expect(api.verifyOtp('kavya.desai@example.com', '000000')).rejects.toThrow(
      /Invalid OTP/i,
    );

    const otpSession = await api.verifyOtp('kavya.desai@example.com', sent!);
    expect(otpSession.user.email).toBe('kavya.desai@example.com');
  });
});
