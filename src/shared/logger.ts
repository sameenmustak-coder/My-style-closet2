import type { LogLevel } from './config.ts';

const LEVEL_RANK: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
};

const REDACTED_KEY_PATTERN =
  /password|token|secret|authorization|cookie|otp|card|cvv|pan|bank|upi|phone|mobile|email|address|gstin|ifsc|account|signature|aadhaar|refresh|hash/i;

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

export interface Logger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) =>
      item && typeof item === 'object' ? redactMeta(item as Record<string, unknown>) : item,
    );
  }
  if (value && typeof value === 'object') {
    return redactMeta(value as Record<string, unknown>);
  }
  return value;
}

export function redactMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactValue(value);
    }
  }
  return sanitized;
}

export function createLogger(options?: {
  level?: LogLevel;
  write?: (line: string, level: LogLevel) => void;
}): Logger {
  const threshold = LEVEL_RANK[options?.level ?? 'info'];
  const write =
    options?.write ??
    ((line: string, level: LogLevel) => {
      const stream = level === 'error' ? process.stderr : process.stdout;
      stream.write(`${line}\n`);
    });

  function log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (LEVEL_RANK[level] > threshold) {
      return;
    }
    const entry: LogEntry = {
      level,
      message,
      timestamp: new Date().toISOString(),
      ...(meta ? { meta: redactMeta(meta) } : {}),
    };
    write(JSON.stringify(entry), level);
  }

  return {
    info: (message, meta) => log('info', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    error: (message, meta) => log('error', message, meta),
  };
}
