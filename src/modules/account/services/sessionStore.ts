import type { AuthSessionResult, SafeUser } from '../../auth/schema/auth.schema.ts';

export const SESSION_STORAGE_KEY = 'msc_customer_session_v1';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  user: SafeUser;
}

export function buildStoredSession(
  result: AuthSessionResult,
  nowMs: number = Date.now(),
): StoredSession {
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAtMs: nowMs + result.expiresInSeconds * 1000,
    user: result.user,
  };
}

export function isSessionExpired(
  session: StoredSession | null,
  nowMs: number = Date.now(),
): boolean {
  if (!session) {
    return true;
  }
  return session.expiresAtMs <= nowMs;
}

let inMemorySession: StoredSession | null = null;

function getBrowserSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<StoredSession>;
  return (
    typeof candidate.accessToken === 'string' &&
    typeof candidate.refreshToken === 'string' &&
    typeof candidate.expiresAtMs === 'number' &&
    Boolean(candidate.user && typeof candidate.user.email === 'string' && candidate.user.role)
  );
}

export function saveSession(session: StoredSession): void {
  inMemorySession = session;
  const storage = getBrowserSessionStorage();
  if (storage) {
    try {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }
}

export function loadSession(): StoredSession | null {
  if (inMemorySession) {
    if (!isValidStoredSession(inMemorySession)) {
      inMemorySession = null;
      return null;
    }
    return inMemorySession;
  }
  const storage = getBrowserSessionStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidStoredSession(parsed)) {
      storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    inMemorySession = parsed;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  inMemorySession = null;
  const storage = getBrowserSessionStorage();
  if (storage) {
    try {
      storage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}
