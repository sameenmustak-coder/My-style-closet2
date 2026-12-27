import type { ValidationSchema } from '../../../shared/validation.ts';

export const ALLOWED_LANGUAGES = ['en', 'kn', 'hi'] as const;
export type PreferredLanguage = (typeof ALLOWED_LANGUAGES)[number];

export const INDIAN_PINCODE_PATTERN = /^[1-9]\d{5}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface UpdateProfileDto {
  name?: string;
  email?: string;
  birth_date?: string;
  preferred_language?: PreferredLanguage;
}

export interface CreateAddressDto {
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default?: boolean;
}

export interface UpdateAddressDto {
  label?: string;
  line1?: string;
  city?: string;
  state?: string;
  pincode?: string;
  is_default?: boolean;
}

export const updateProfileSchema: ValidationSchema = {
  name: { type: 'string', required: false, trim: true, minLength: 2, maxLength: 100 },
  email: { type: 'string', required: false, trim: true, maxLength: 200, pattern: EMAIL_PATTERN },
  birth_date: { type: 'string', required: false, trim: true, pattern: DATE_PATTERN },
  preferred_language: { type: 'string', required: false, enum: ALLOWED_LANGUAGES },
};

export const createAddressSchema: ValidationSchema = {
  label: { type: 'string', required: true, trim: true, minLength: 1, maxLength: 50 },
  line1: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 200 },
  city: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 100 },
  state: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 100 },
  pincode: { type: 'string', required: true, trim: true, pattern: INDIAN_PINCODE_PATTERN },
  is_default: { type: 'boolean', required: false },
};

export const updateAddressSchema: ValidationSchema = {
  label: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 50 },
  line1: { type: 'string', required: false, trim: true, minLength: 3, maxLength: 200 },
  city: { type: 'string', required: false, trim: true, minLength: 2, maxLength: 100 },
  state: { type: 'string', required: false, trim: true, minLength: 2, maxLength: 100 },
  pincode: { type: 'string', required: false, trim: true, pattern: INDIAN_PINCODE_PATTERN },
  is_default: { type: 'boolean', required: false },
};
