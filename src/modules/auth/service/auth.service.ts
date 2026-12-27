import crypto from 'node:crypto';
import {
  type ApprovalStatus,
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
  type UserRole,
  ValidationError,
} from '../../../shared/index.ts';
import type { User } from '../../../shared/repository/entities.ts';
import type { AuthRepositories } from '../repository/auth.repository.ts';
import {
  type AuthConfig,
  type AuthSessionResult,
  type AuthTokenBundle,
  DEMO_LOGIN_ROLES,
  type DemoLoginDto,
  type ForgotPasswordDto,
  type LoginPortalRole,
  type OtpRequestDto,
  type OtpVerifyDto,
  type PasswordLoginDto,
  PUBLIC_REGISTER_ROLES,
  type RefreshTokenDto,
  type RegisterRequest,
  type ResetPasswordDto,
  type SafeUser,
} from '../schema/auth.schema.ts';
import {
  generateOtpCode,
  hashOtp,
  hashPassword,
  issueSignedToken,
  verifyOtpHash,
  verifyPassword,
  verifySignedToken,
} from './crypto.ts';
import type { OtpProvider } from './otp.provider.ts';

export interface AuthContext {
  userId: number;
  role: Exclude<UserRole, 'guest'>;
  sessionId: number;
}

interface LoginAttemptState {
  failures: number;
  lockedUntilMs: number | null;
}

const LOGIN_OTP_PREFIX = 'login:';
const RESET_CODE_PREFIX = 'reset:';

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

function matchesPortalRole(actual: Exclude<UserRole, 'guest'>, expected: LoginPortalRole): boolean {
  if (expected === 'seller') {
    return actual === 'seller' || actual === 'tailor';
  }
  return actual === expected;
}

export class AuthService {
  private readonly repos: AuthRepositories;
  private readonly otpProvider: OtpProvider;
  private readonly config: AuthConfig;
  private readonly now: () => number;
  private readonly loginAttempts = new Map<string, LoginAttemptState>();
  private readonly activeRefreshJtiBySessionId = new Map<number, string>();

  constructor(options: {
    repos: AuthRepositories;
    otpProvider: OtpProvider;
    config: AuthConfig;
    now?: () => number;
  }) {
    this.repos = options.repos;
    this.otpProvider = options.otpProvider;
    this.config = options.config;
    this.now = options.now ?? (() => Date.now());
  }

  private pruneLoginAttempts(nowMs: number): void {
    if (this.loginAttempts.size <= 1000) {
      return;
    }
    for (const [email, state] of this.loginAttempts.entries()) {
      if (state.lockedUntilMs !== null && state.lockedUntilMs <= nowMs) {
        this.loginAttempts.delete(email);
      }
    }
    while (this.loginAttempts.size >= 10_000) {
      const oldest = this.loginAttempts.keys().next().value;
      if (oldest === undefined) break;
      this.loginAttempts.delete(oldest);
    }
  }

  private async getApprovalStatus(user: User): Promise<ApprovalStatus | null> {
    if (user.role === 'seller') {
      const records = await this.repos.sellers.findWhere((s) => s.user_id === user.id);
      return records[0]?.status ?? null;
    }
    if (user.role === 'tailor') {
      const records = await this.repos.tailors.findWhere((t) => t.user_id === user.id);
      return records[0]?.status ?? null;
    }
    return null;
  }

  private issueTokens(user: User, sessionId: number, nowMs: number): AuthTokenBundle {
    const base = {
      sub: user.id,
      role: user.role,
      sid: sessionId,
    };
    const refreshJti = crypto.randomUUID();
    this.activeRefreshJtiBySessionId.set(sessionId, refreshJti);

    return {
      accessToken: issueSignedToken(
        { ...base, typ: 'access' },
        this.config.accessTokenTtlSeconds,
        this.config.tokenSecret,
        nowMs,
      ),
      refreshToken: issueSignedToken(
        { ...base, typ: 'refresh', jti: refreshJti },
        this.config.refreshTokenTtlSeconds,
        this.config.tokenSecret,
        nowMs,
      ),
      expiresInSeconds: this.config.accessTokenTtlSeconds,
    };
  }

  private async createSessionAndTokens(
    user: User,
    device: string,
    action: string,
  ): Promise<AuthSessionResult> {
    const nowMs = this.now();
    const sessionExpiresAt = new Date(
      nowMs + this.config.refreshTokenTtlSeconds * 1000,
    ).toISOString();

    const session = await this.repos.sessions.create({
      user_id: user.id,
      device,
      expires_at: sessionExpiresAt,
      revoked: false,
    });

    await this.repos.audit_logs.create({
      user_id: user.id,
      action,
      entity: 'sessions',
      entity_id: session.id,
    });

    const tokens = this.issueTokens(user, session.id, nowMs);
    const approvalStatus = await this.getApprovalStatus(user);

    return {
      user: toSafeUser(user),
      approvalStatus,
      ...tokens,
    };
  }

  async register(input: RegisterRequest): Promise<AuthSessionResult> {
    const role = input.role ?? 'customer';
    if (!PUBLIC_REGISTER_ROLES.includes(role)) {
      throw new ValidationError('Invalid registration role');
    }

    const email = normalizeEmail(input.email);
    const existing = await this.repos.users.findByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email address already exists');
    }

    const user = await this.repos.users.create({
      role,
      name: input.name.trim(),
      email,
      phone: null,
      password_hash: hashPassword(input.password),
      status: 'active',
    });

    if (role === 'customer') {
      await this.repos.customer_profiles.create({
        user_id: user.id,
        birth_date: null,
        preferred_language: 'en',
      });
    } else if (role === 'seller') {
      await this.repos.sellers.create({
        user_id: user.id,
        legal_name: input.name.trim(),
        gstin: null,
        pan: null,
        status: 'pending',
        commission_percent: 0,
      });
    } else {
      await this.repos.tailors.create({
        user_id: user.id,
        status: 'pending',
        turnaround_days: 7,
        service_area: '',
        rating_avg: 0,
      });
    }

    await this.repos.audit_logs.create({
      user_id: user.id,
      action: 'register',
      entity: 'users',
      entity_id: user.id,
    });

    return this.createSessionAndTokens(user, input.device ?? 'web', 'login_register');
  }

  async requestOtp(input: OtpRequestDto): Promise<{ message: string }> {
    const email = normalizeEmail(input.email);
    const user = await this.repos.users.findByEmail(email);
    if (user && user.status === 'active') {
      const code = generateOtpCode();
      const expiresAt = new Date(this.now() + this.config.otpTtlSeconds * 1000).toISOString();
      await this.repos.otp_codes.create({
        user_id: user.id,
        code_hash: `${LOGIN_OTP_PREFIX}${hashOtp(code, this.config.tokenSecret)}`,
        expires_at: expiresAt,
        attempts: 0,
      });
      await this.otpProvider.sendOtp(user.email, code);
    }

    // Generic message avoids disclosing whether an email address is registered.
    return { message: 'If the email address is registered, an OTP has been sent.' };
  }

  async verifyOtp(input: OtpVerifyDto): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const user = await this.repos.users.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid or expired OTP');
    }
    if (user.status !== 'active') {
      throw new ForbiddenError('Account is blocked');
    }

    const records = await this.repos.otp_codes.findWhere(
      (o) => o.user_id === user.id && o.code_hash.startsWith(LOGIN_OTP_PREFIX),
    );
    const latest = records.sort((a, b) => b.id - a.id)[0];
    if (!latest) {
      throw new UnauthorizedError('Invalid or expired OTP');
    }

    const nowMs = this.now();
    if (new Date(latest.expires_at).getTime() <= nowMs) {
      throw new UnauthorizedError('Invalid or expired OTP');
    }

    if (latest.attempts >= this.config.otpMaxAttempts) {
      throw new TooManyRequestsError(
        'Too many invalid OTP attempts. Please request a new OTP.',
        this.config.otpTtlSeconds,
      );
    }

    const digest = latest.code_hash.slice(LOGIN_OTP_PREFIX.length);
    const matches = verifyOtpHash(input.otp, digest, this.config.tokenSecret);
    if (!matches) {
      const nextAttempts = latest.attempts + 1;
      await this.repos.otp_codes.update(latest.id, { attempts: nextAttempts });
      if (nextAttempts >= this.config.otpMaxAttempts) {
        throw new TooManyRequestsError(
          'Too many invalid OTP attempts. Please request a new OTP.',
          this.config.otpTtlSeconds,
        );
      }
      throw new UnauthorizedError('Invalid OTP');
    }

    // Expire OTP immediately so it cannot be replayed (no hard delete per DB §1).
    await this.repos.otp_codes.update(latest.id, {
      expires_at: '1970-01-01T00:00:00.000Z',
    });

    return this.createSessionAndTokens(user, input.device ?? 'web', 'login_otp');
  }

  async loginWithPassword(input: PasswordLoginDto): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const nowMs = this.now();
    this.pruneLoginAttempts(nowMs);
    const state = this.loginAttempts.get(email);
    if (state?.lockedUntilMs && state.lockedUntilMs > nowMs) {
      const retryAfter = Math.max(1, Math.ceil((state.lockedUntilMs - nowMs) / 1000));
      throw new TooManyRequestsError(
        'Account temporarily locked due to repeated failed login attempts',
        retryAfter,
      );
    }

    const user = await this.repos.users.findByEmail(email);
    const valid = user ? verifyPassword(input.password, user.password_hash) : false;

    if (!user || !valid) {
      const prevFailures = state && !state.lockedUntilMs ? state.failures : 0;
      const nextFailures = prevFailures + 1;
      if (nextFailures >= this.config.loginMaxAttempts) {
        const lockedUntilMs = nowMs + this.config.loginLockoutMs;
        this.loginAttempts.set(email, { failures: nextFailures, lockedUntilMs });
        throw new TooManyRequestsError(
          'Account temporarily locked due to repeated failed login attempts',
          Math.ceil(this.config.loginLockoutMs / 1000),
        );
      }
      this.loginAttempts.set(email, { failures: nextFailures, lockedUntilMs: null });
      if (!user) {
        throw new UnauthorizedError('No account found with this email address. Please sign up first.');
      }
      throw new UnauthorizedError('Incorrect password. Please try again or use Forgot Password.');
    }

    if (user.status !== 'active') {
      throw new ForbiddenError('Account is blocked');
    }

    if (input.expectedRole && !matchesPortalRole(user.role, input.expectedRole)) {
      throw new ForbiddenError(
        `This account is registered as "${user.role}" and cannot login through the ${input.expectedRole} portal.`,
      );
    }

    this.loginAttempts.delete(email);
    return this.createSessionAndTokens(user, input.device ?? 'web', 'login_password');
  }

  async loginDemoAccount(input: DemoLoginDto): Promise<AuthSessionResult> {
    if (!DEMO_LOGIN_ROLES.includes(input.role)) {
      throw new ForbiddenError('Invalid demo login role.');
    }

    const demoEmail =
      input.role === 'admin'
        ? 'demo.admin@mystylecloset.in'
        : input.role === 'seller'
          ? 'demo.seller@mystylecloset.in'
          : 'demo.customer@mystylecloset.in';
    const demoName =
      input.role === 'admin'
        ? 'Demo Admin'
        : input.role === 'seller'
          ? 'Demo Seller Boutique'
          : 'Demo Customer';

    let user = await this.repos.users.findByEmail(demoEmail);
    if (!user) {
      user = await this.repos.users.create({
        role: input.role,
        name: demoName,
        email: demoEmail,
        phone: null,
        password_hash: hashPassword(crypto.randomBytes(32).toString('hex')),
        status: 'active',
      });

      if (input.role === 'customer') {
        await this.repos.customer_profiles.create({
          user_id: user.id,
          birth_date: null,
          preferred_language: 'en',
        });
      } else if (input.role === 'seller') {
        const seller = await this.repos.sellers.create({
          user_id: user.id,
          legal_name: 'Demo Seller Boutique',
          gstin: null,
          pan: null,
          status: 'approved',
          commission_percent: 10,
        });
        if (this.repos.shops) {
          await this.repos.shops.create({
            seller_id: seller.id,
            name: 'Demo Boutique',
            city: 'Gokak',
            address: 'MG Road, Gokak',
            logo_url: null,
            active: true,
          });
        }
      }
    } else if (user.status !== 'active') {
      throw new ForbiddenError('Demo account is currently unavailable.');
    } else if (user.role === 'seller' && this.repos.shops) {
      const existingSellers = await this.repos.sellers.findWhere((s) => s.user_id === user!.id);
      const sellerRecord = existingSellers[0];
      if (sellerRecord) {
        const existingShops = await this.repos.shops.findWhere(
          (shop) => shop.seller_id === sellerRecord.id,
        );
        if (existingShops.length === 0) {
          await this.repos.shops.create({
            seller_id: sellerRecord.id,
            name: 'Demo Boutique',
            city: 'Gokak',
            address: 'MG Road, Gokak',
            logo_url: null,
            active: true,
          });
        }
      }
    }

    return this.createSessionAndTokens(user, input.device ?? 'web', 'login_demo');
  }

  async forgotPassword(input: ForgotPasswordDto): Promise<{ message: string }> {
    const email = normalizeEmail(input.email);
    const user = await this.repos.users.findByEmail(email);
    const resetTtlSeconds = this.config.passwordResetTtlSeconds ?? 900;

    if (user && user.status === 'active') {
      const code = generateOtpCode();
      const expiresAt = new Date(this.now() + resetTtlSeconds * 1000).toISOString();
      await this.repos.otp_codes.create({
        user_id: user.id,
        code_hash: `${RESET_CODE_PREFIX}${hashOtp(code, this.config.tokenSecret)}`,
        expires_at: expiresAt,
        attempts: 0,
      });

      if (this.otpProvider.sendPasswordReset) {
        await this.otpProvider.sendPasswordReset(
          user.email,
          code,
          Math.max(1, Math.ceil(resetTtlSeconds / 60)),
        );
      } else {
        await this.otpProvider.sendOtp(user.email, code);
      }

      await this.repos.audit_logs.create({
        user_id: user.id,
        action: 'password_reset_requested',
        entity: 'users',
        entity_id: user.id,
      });
    }

    return {
      message: 'If the email address is registered, password reset instructions have been sent.',
    };
  }

  async resetPassword(input: ResetPasswordDto): Promise<{ reset: true; message: string }> {
    const email = normalizeEmail(input.email);
    const user = await this.repos.users.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid or expired password reset code');
    }
    if (user.status !== 'active') {
      throw new ForbiddenError('Account is blocked');
    }

    const records = await this.repos.otp_codes.findWhere(
      (o) => o.user_id === user.id && o.code_hash.startsWith(RESET_CODE_PREFIX),
    );
    const latest = records.sort((a, b) => b.id - a.id)[0];
    if (!latest) {
      throw new UnauthorizedError('Invalid or expired password reset code');
    }

    const nowMs = this.now();
    if (new Date(latest.expires_at).getTime() <= nowMs) {
      throw new UnauthorizedError('Invalid or expired password reset code');
    }

    const maxAttempts = this.config.passwordResetMaxAttempts ?? 5;
    const resetTtlSeconds = this.config.passwordResetTtlSeconds ?? 900;
    if (latest.attempts >= maxAttempts) {
      throw new TooManyRequestsError(
        'Too many invalid reset attempts. Please request a new reset code.',
        resetTtlSeconds,
      );
    }

    const digest = latest.code_hash.slice(RESET_CODE_PREFIX.length);
    const matches = verifyOtpHash(input.code, digest, this.config.tokenSecret);
    if (!matches) {
      const nextAttempts = latest.attempts + 1;
      await this.repos.otp_codes.update(latest.id, { attempts: nextAttempts });
      if (nextAttempts >= maxAttempts) {
        throw new TooManyRequestsError(
          'Too many invalid reset attempts. Please request a new reset code.',
          resetTtlSeconds,
        );
      }
      throw new UnauthorizedError('Invalid password reset code');
    }

    await this.repos.otp_codes.update(latest.id, {
      expires_at: '1970-01-01T00:00:00.000Z',
    });

    await this.repos.users.update(user.id, {
      password_hash: hashPassword(input.newPassword),
    });

    const activeSessions = await this.repos.sessions.findWhere(
      (s) => s.user_id === user.id && !s.revoked,
    );
    for (const s of activeSessions) {
      this.activeRefreshJtiBySessionId.delete(s.id);
      await this.repos.sessions.update(s.id, { revoked: true });
    }
    this.loginAttempts.delete(email);

    await this.repos.audit_logs.create({
      user_id: user.id,
      action: 'password_reset_completed',
      entity: 'users',
      entity_id: user.id,
    });

    return {
      reset: true,
      message: 'Your password has been reset. Please login with your new password.',
    };
  }

  async refreshTokens(input: RefreshTokenDto): Promise<AuthTokenBundle> {
    const nowMs = this.now();
    const payload = verifySignedToken(
      input.refreshToken,
      this.config.tokenSecret,
      'refresh',
      nowMs,
    );
    if (!payload) {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const session = await this.repos.sessions.findById(payload.sid);
    if (
      !session ||
      session.revoked ||
      session.user_id !== payload.sub ||
      new Date(session.expires_at).getTime() <= nowMs
    ) {
      throw new UnauthorizedError('Session is no longer active');
    }

    const expectedJti = this.activeRefreshJtiBySessionId.get(session.id);
    if (expectedJti && payload.jti !== expectedJti) {
      // Refresh token replay detected: revoke the compromised session immediately.
      await this.repos.sessions.update(session.id, { revoked: true });
      this.activeRefreshJtiBySessionId.delete(session.id);
      throw new UnauthorizedError('Refresh token has been rotated or revoked');
    }

    const user = await this.repos.users.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedError('Account is unavailable');
    }

    return this.issueTokens(user, session.id, nowMs);
  }

  async logout(auth: AuthContext): Promise<{ loggedOut: true }> {
    this.activeRefreshJtiBySessionId.delete(auth.sessionId);
    await this.repos.sessions.update(auth.sessionId, { revoked: true });
    await this.repos.audit_logs.create({
      user_id: auth.userId,
      action: 'logout',
      entity: 'sessions',
      entity_id: auth.sessionId,
    });
    return { loggedOut: true };
  }

  async verifyAccessToken(token: string): Promise<AuthContext> {
    const nowMs = this.now();
    const payload = verifySignedToken(token, this.config.tokenSecret, 'access', nowMs);
    if (!payload) {
      throw new UnauthorizedError('Invalid or expired access token');
    }

    const session = await this.repos.sessions.findById(payload.sid);
    if (
      !session ||
      session.revoked ||
      session.user_id !== payload.sub ||
      new Date(session.expires_at).getTime() <= nowMs
    ) {
      throw new UnauthorizedError('Session is no longer active');
    }

    const user = await this.repos.users.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedError('Account is unavailable');
    }

    return {
      userId: user.id,
      role: user.role,
      sessionId: session.id,
    };
  }

  async getCurrentUser(
    auth: AuthContext,
  ): Promise<{ user: SafeUser; approvalStatus: ApprovalStatus | null }> {
    const user = await this.repos.users.findById(auth.userId);
    if (!user) {
      throw new UnauthorizedError('Account is unavailable');
    }
    const approvalStatus = await this.getApprovalStatus(user);
    return {
      user: toSafeUser(user),
      approvalStatus,
    };
  }
}
