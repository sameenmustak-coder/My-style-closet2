import crypto from 'crypto';
import type { ApprovalStatus, UserRole } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const PUBLIC_REGISTER_ROLES = ['customer', 'seller', 'tailor'] as const;
export type PublicRegisterRole = (typeof PUBLIC_REGISTER_ROLES)[number];

export const LOGIN_PORTAL_ROLES = ['customer', 'seller', 'tailor', 'admin'] as const;
export type LoginPortalRole = (typeof LOGIN_PORTAL_ROLES)[number];

export const DEMO_LOGIN_ROLES = ['customer', 'seller', 'admin'] as const;
export type DemoLoginRole = (typeof DEMO_LOGIN_ROLES)[number];

export interface AuthConfig {
  tokenSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  passwordResetTtlSeconds?: number;
  passwordResetMaxAttempts?: number;
  loginMaxAttempts: number;
  loginLockoutMs: number;
}

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const secretFromEnv = env.AUTH_TOKEN_SECRET?.trim();
  return {
    // Generate an ephemeral per-process secret when unset; never hardcode a literal secret.
    tokenSecret:
      secretFromEnv && secretFromEnv.length >= 16
        ? secretFromEnv
        : crypto.randomBytes(32).toString('hex'),
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 604_800,
    otpTtlSeconds: 300,
    otpMaxAttempts: 3,
    passwordResetTtlSeconds: 900,
    passwordResetMaxAttempts: 5,
    loginMaxAttempts: 5,
    loginLockoutMs: 900_000,
  };
}

export interface SafeUser {
  id: number;
  role: Exclude<UserRole, 'guest'>;
  name: string;
  email: string;
  phone?: string | null;
  status: 'active' | 'blocked';
  created_at: string;
  updated_at: string;
}

export interface AuthTokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

export interface AuthSessionResult extends AuthTokenBundle {
  user: SafeUser;
  approvalStatus: ApprovalStatus | null;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  role?: PublicRegisterRole;
  device?: string;
}

export interface OtpRequestDto {
  email: string;
}

export interface OtpVerifyDto {
  email: string;
  otp: string;
  device?: string;
}

export interface PasswordLoginDto {
  email: string;
  password: string;
  expectedRole?: LoginPortalRole;
  device?: string;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface ResetPasswordDto {
  email: string;
  code: string;
  newPassword: string;
}

export interface RefreshTokenDto {
  refreshToken: string;
}

export interface DemoLoginDto {
  role: DemoLoginRole;
  device?: string;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_PATTERN = /^\d{6}$/;

export const registerSchema: ValidationSchema = {
  name: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 100 },
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
  password: { type: 'string', required: true, minLength: 8, maxLength: 128 },
  role: { type: 'string', required: false, enum: PUBLIC_REGISTER_ROLES },
  device: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 100 },
};

export const otpRequestSchema: ValidationSchema = {
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
};

export const otpVerifySchema: ValidationSchema = {
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
  otp: { type: 'string', required: true, trim: true, pattern: OTP_PATTERN },
  device: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 100 },
};

export const passwordLoginSchema: ValidationSchema = {
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
  password: { type: 'string', required: true, minLength: 1, maxLength: 128 },
  expectedRole: { type: 'string', required: false, enum: LOGIN_PORTAL_ROLES },
  device: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 100 },
};

export const forgotPasswordSchema: ValidationSchema = {
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
};

export const resetPasswordSchema: ValidationSchema = {
  email: { type: 'string', required: true, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
  code: { type: 'string', required: true, trim: true, pattern: OTP_PATTERN },
  newPassword: { type: 'string', required: true, minLength: 8, maxLength: 128 },
};

export const refreshTokenSchema: ValidationSchema = {
  refreshToken: { type: 'string', required: true, trim: true, minLength: 10, maxLength: 2000 },
};

export const demoLoginSchema: ValidationSchema = {
  role: { type: 'string', required: true, enum: DEMO_LOGIN_ROLES },
  device: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 100 },
};
