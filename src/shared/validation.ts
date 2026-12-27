import type { NextFunction, Request, Response } from 'express';
import { type ErrorDetail, ValidationError } from './errors.ts';

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';

export interface FieldRule {
  type: FieldType;
  required?: boolean;
  trim?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: RegExp;
  enum?: readonly (string | number)[];
}

export type ValidationSchema = Record<string, FieldRule>;

export interface ValidateOptions {
  rejectUnknown?: boolean;
}

function checkValue(
  field: string,
  rawValue: unknown,
  rule: FieldRule,
): { value: unknown; error?: ErrorDetail } {
  let value = rawValue;

  if (rule.type === 'string') {
    if (typeof value !== 'string') {
      return { value, error: { field, message: `${field} must be a string` } };
    }
    if (rule.trim) {
      value = value.trim();
    }
    const str = value as string;
    if (rule.required && str.length === 0) {
      return { value, error: { field, message: `${field} is required` } };
    }
    if (rule.minLength !== undefined && str.length < rule.minLength) {
      return {
        value,
        error: { field, message: `${field} must be at least ${rule.minLength} characters` },
      };
    }
    if (rule.maxLength !== undefined && str.length > rule.maxLength) {
      return {
        value,
        error: { field, message: `${field} must be at most ${rule.maxLength} characters` },
      };
    }
    if (rule.pattern && !rule.pattern.test(str)) {
      return { value, error: { field, message: `${field} format is invalid` } };
    }
    if (rule.enum && !rule.enum.includes(str)) {
      return { value, error: { field, message: `${field} must be one of the allowed values` } };
    }
    return { value };
  }

  if (rule.type === 'number' || rule.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { value, error: { field, message: `${field} must be a number` } };
    }
    if (rule.type === 'integer' && !Number.isInteger(value)) {
      return { value, error: { field, message: `${field} must be an integer` } };
    }
    if (rule.min !== undefined && value < rule.min) {
      return { value, error: { field, message: `${field} must be at least ${rule.min}` } };
    }
    if (rule.max !== undefined && value > rule.max) {
      return { value, error: { field, message: `${field} must be at most ${rule.max}` } };
    }
    if (rule.enum && !rule.enum.includes(value)) {
      return { value, error: { field, message: `${field} must be one of the allowed values` } };
    }
    return { value };
  }

  if (rule.type === 'boolean') {
    if (typeof value !== 'boolean') {
      return { value, error: { field, message: `${field} must be a boolean` } };
    }
    return { value };
  }

  if (rule.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { value, error: { field, message: `${field} must be an object` } };
    }
    return { value };
  }

  if (!Array.isArray(value)) {
    return { value, error: { field, message: `${field} must be an array` } };
  }
  if (rule.minLength !== undefined && value.length < rule.minLength) {
    return {
      value,
      error: { field, message: `${field} must contain at least ${rule.minLength} item(s)` },
    };
  }
  if (rule.maxLength !== undefined && value.length > rule.maxLength) {
    return {
      value,
      error: { field, message: `${field} must contain at most ${rule.maxLength} item(s)` },
    };
  }
  return { value };
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function validateObject<T extends Record<string, unknown>>(
  input: unknown,
  schema: ValidationSchema,
  options?: ValidateOptions,
): T {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError('Request body must be a JSON object', [
      { field: 'body', message: 'Expected a JSON object' },
    ]);
  }

  const rejectUnknown = options?.rejectUnknown ?? true;
  const source = input as Record<string, unknown>;
  const errors: ErrorDetail[] = [];
  const result: Record<string, unknown> = {};

  for (const key of Object.keys(source)) {
    if (FORBIDDEN_KEYS.has(key)) {
      errors.push({ field: key, message: `Forbidden field "${key}"` });
      continue;
    }
    if (rejectUnknown && !Object.prototype.hasOwnProperty.call(schema, key)) {
      errors.push({ field: key, message: `Unexpected field "${key}"` });
    }
  }

  for (const [field, rule] of Object.entries(schema)) {
    const rawValue = source[field];
    if (rawValue === undefined || rawValue === null) {
      if (rule.required) {
        errors.push({ field, message: `${field} is required` });
      }
      continue;
    }
    const checked = checkValue(field, rawValue, rule);
    if (checked.error) {
      errors.push(checked.error);
    } else {
      result[field] = checked.value;
    }
  }

  if (errors.length > 0) {
    throw new ValidationError('Invalid request input', errors);
  }

  return result as T;
}

export function validateBody(schema: ValidationSchema, options?: ValidateOptions) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = validateObject(req.body, schema, options);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export interface SafeWebUrlOptions {
  allowRelative?: boolean;
  allowHash?: boolean;
}

export function isSafeWebUrl(raw: string, options: SafeWebUrlOptions = {}): boolean {
  const value = raw.trim();
  if (!value || value.length > 2048) {
    return false;
  }
  // Reject ASCII control characters and whitespace inside URLs
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || /\s/.test(value[i]!)) {
      return false;
    }
  }
  if (options.allowHash && value.startsWith('#')) {
    return value.length > 1;
  }
  if (options.allowRelative && value.startsWith('/')) {
    // Disallow protocol-relative "//evil.com" open-redirect bypasses
    return !value.startsWith('//');
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function assertSafeWebUrl(
  raw: string,
  field: string,
  options: SafeWebUrlOptions = {},
): string {
  const trimmed = raw.trim();
  if (!isSafeWebUrl(trimmed, options)) {
    throw new ValidationError('Invalid URL', [
      {
        field,
        message: `${field} must be a valid http/https URL${options.allowRelative ? ' or root-relative path' : ''}${options.allowHash ? ' or fragment' : ''}`,
      },
    ]);
  }
  return trimmed;
}
