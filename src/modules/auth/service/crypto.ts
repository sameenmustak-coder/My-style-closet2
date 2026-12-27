import crypto from 'crypto';
import type { UserRole } from '../../../shared/index.ts';

export type TokenType = 'access' | 'refresh';

export interface SignedTokenPayload {
  sub: number;
  role: Exclude<UserRole, 'guest'>;
  sid: number;
  typ: TokenType;
  jti?: string;
  iat: number;
  exp: number;
}

const SCRYPT_KEY_LENGTH = 64;
const TOKEN_HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
  'base64url',
);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return false;
  }
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) {
    return false;
  }
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export function hashOtp(code: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

export function verifyOtpHash(code: string, storedHash: string, secret: string): boolean {
  const computed = Buffer.from(hashOtp(code, secret), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (computed.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(computed, stored);
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

function signSegment(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

export function issueSignedToken(
  payload: Omit<SignedTokenPayload, 'iat' | 'exp'>,
  ttlSeconds: number,
  secret: string,
  nowMs: number,
): string {
  const iat = Math.floor(nowMs / 1000);
  const fullPayload: SignedTokenPayload = {
    ...payload,
    iat,
    exp: iat + ttlSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signingInput = `${TOKEN_HEADER}.${encodedPayload}`;
  const signature = signSegment(signingInput, secret);
  return `${signingInput}.${signature}`;
}

export function verifySignedToken(
  token: string,
  secret: string,
  expectedType: TokenType,
  nowMs: number,
): SignedTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [header, encodedPayload, providedSig] = parts;
  if (!header || !encodedPayload || !providedSig) {
    return null;
  }
  const headerBuf = Buffer.from(header, 'utf8');
  const expectedHeaderBuf = Buffer.from(TOKEN_HEADER, 'utf8');
  if (
    headerBuf.length !== expectedHeaderBuf.length ||
    !crypto.timingSafeEqual(headerBuf, expectedHeaderBuf)
  ) {
    return null;
  }
  const expectedSig = signSegment(`${header}.${encodedPayload}`, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const payload = parsed as Partial<SignedTokenPayload>;
  if (
    typeof payload.sub !== 'number' ||
    typeof payload.sid !== 'number' ||
    typeof payload.role !== 'string' ||
    payload.typ !== expectedType ||
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number'
  ) {
    return null;
  }

  const nowSeconds = Math.floor(nowMs / 1000);
  if (payload.exp <= nowSeconds) {
    return null;
  }

  return payload as SignedTokenPayload;
}
