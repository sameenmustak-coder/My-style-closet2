import { ValidationError } from '../../../shared/errors.ts';
import type { Category } from '../../../shared/repository/entities.ts';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SIZES_SETTING_KEY = 'catalogue_sizes';
export const COLOURS_SETTING_KEY = 'catalogue_colours';

export const DEFAULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const DEFAULT_COLOURS = [
  'Ivory',
  'Burgundy',
  'Sage',
  'Mustard',
  'Navy',
  'Terracotta',
  'Blush',
  'Black',
  'White',
];

export interface CreateCategoryDto {
  name: string;
  slug: string;
  parent_id: number | null;
}

export interface UpdateCategoryDto {
  name?: string;
  slug?: string;
  parent_id?: number | null;
}

export interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[];
}

export interface CatalogueAttributes {
  sizes: string[];
  colours: string[];
}

function assertObject(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError('Request body must be a JSON object', [
      { field: 'body', message: 'Expected a JSON object' },
    ]);
  }
  return input as Record<string, unknown>;
}

function assertAllowedKeys(source: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(source)) {
    if (!allowed.includes(key)) {
      throw new ValidationError('Invalid request input', [
        { field: key, message: `Unexpected field "${key}"` },
      ]);
    }
  }
}

function parseName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Invalid request input', [
      { field: 'name', message: 'name must be a string' },
    ]);
  }
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 80) {
    throw new ValidationError('Invalid request input', [
      { field: 'name', message: 'name must be between 2 and 80 characters' },
    ]);
  }
  return trimmed;
}

function parseSlug(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Invalid request input', [
      { field: 'slug', message: 'slug must be a string' },
    ]);
  }
  const trimmed = raw.trim().toLowerCase();
  if (!SLUG_PATTERN.test(trimmed) || trimmed.length > 80) {
    throw new ValidationError('Invalid request input', [
      { field: 'slug', message: 'slug must be lowercase alphanumeric words joined by hyphens' },
    ]);
  }
  return trimmed;
}

function parseNullableParentId(raw: unknown): number | null {
  if (raw === null) {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
    throw new ValidationError('Invalid request input', [
      { field: 'parent_id', message: 'parent_id must be a positive integer or null' },
    ]);
  }
  return raw;
}

export function validateCreateCategory(input: unknown): CreateCategoryDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['name', 'slug', 'parent_id']);
  return {
    name: parseName(source.name),
    slug: parseSlug(source.slug),
    parent_id: source.parent_id === undefined ? null : parseNullableParentId(source.parent_id),
  };
}

export function validateUpdateCategory(input: unknown): UpdateCategoryDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['name', 'slug', 'parent_id']);
  const result: UpdateCategoryDto = {};
  if ('name' in source) {
    result.name = parseName(source.name);
  }
  if ('slug' in source) {
    result.slug = parseSlug(source.slug);
  }
  if ('parent_id' in source) {
    result.parent_id = parseNullableParentId(source.parent_id);
  }
  if (Object.keys(result).length === 0) {
    throw new ValidationError('Provide at least one field to update');
  }
  return result;
}

export function validateAttributeValues(
  input: unknown,
  field: 'sizes' | 'colours',
  minLen: number,
  maxLen: number,
): string[] {
  const source = assertObject(input);
  assertAllowedKeys(source, ['values']);
  if (!Array.isArray(source.values) || source.values.length === 0) {
    throw new ValidationError(`${field} must be a non-empty array`, [
      { field: 'values', message: 'Provide at least one value' },
    ]);
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (let i = 0; i < source.values.length; i += 1) {
    const raw = source.values[i];
    if (typeof raw !== 'string') {
      throw new ValidationError('Invalid attribute value', [
        { field: `values[${i}]`, message: 'Value must be a string' },
      ]);
    }
    const trimmed = raw.trim();
    if (trimmed.length < minLen || trimmed.length > maxLen) {
      throw new ValidationError('Invalid attribute value', [
        {
          field: `values[${i}]`,
          message: `Value must be between ${minLen} and ${maxLen} characters`,
        },
      ]);
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      throw new ValidationError(`Duplicate value in ${field}`, [
        { field: `values[${i}]`, message: `Duplicate value "${trimmed}"` },
      ]);
    }
    seen.add(key);
    cleaned.push(trimmed);
  }

  return cleaned;
}
