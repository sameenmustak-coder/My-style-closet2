import type { StorageMode } from './types.ts';

export type NodeEnv = 'development' | 'test' | 'production';
export type LogLevel = 'info' | 'warn' | 'error';

export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  apiPrefix: string;
  logLevel: LogLevel;
  bodyLimit: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  storageMode: StorageMode;
  databaseUrl?: string;
  pgliteDataDir?: string;
}

const VALID_NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const VALID_LOG_LEVELS: readonly LogLevel[] = ['info', 'warn', 'error'];
const VALID_STORAGE_MODES: readonly StorageMode[] = ['in-memory', 'postgresql'];

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid configuration for ${name}: expected a positive integer`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawEnv = (env.NODE_ENV?.trim() || 'development') as NodeEnv;
  if (!VALID_NODE_ENVS.includes(rawEnv)) {
    throw new Error(`Invalid configuration for NODE_ENV: "${rawEnv}"`);
  }

  const rawLogLevel = (env.LOG_LEVEL?.trim() || (rawEnv === 'test' ? 'error' : 'info')) as LogLevel;
  if (!VALID_LOG_LEVELS.includes(rawLogLevel)) {
    throw new Error(`Invalid configuration for LOG_LEVEL: "${rawLogLevel}"`);
  }

  const rawStorageMode = (env.STORAGE_MODE?.trim() || 'in-memory') as StorageMode;
  if (!VALID_STORAGE_MODES.includes(rawStorageMode)) {
    throw new Error(`Invalid configuration for STORAGE_MODE: "${rawStorageMode}"`);
  }

  const port = parsePositiveInt(env.PORT, 3000, 'PORT');
  if (port > 65535) {
    throw new Error('Invalid configuration for PORT: must be between 1 and 65535');
  }

  const databaseUrl = env.DATABASE_URL?.trim();
  const pgliteDataDir = env.PGLITE_DATA_DIR?.trim();

  return {
    nodeEnv: rawEnv,
    port,
    apiPrefix: env.API_PREFIX?.trim() || '/api/v1',
    logLevel: rawLogLevel,
    bodyLimit: env.BODY_LIMIT?.trim() || '1mb',
    rateLimitWindowMs: parsePositiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, 'RATE_LIMIT_WINDOW_MS'),
    rateLimitMax: parsePositiveInt(env.RATE_LIMIT_MAX, 100, 'RATE_LIMIT_MAX'),
    storageMode: rawStorageMode,
    ...(databaseUrl ? { databaseUrl } : {}),
    ...(pgliteDataDir ? { pgliteDataDir } : {}),
  };
}
