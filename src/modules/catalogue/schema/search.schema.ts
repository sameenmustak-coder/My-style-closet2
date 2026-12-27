import { ValidationError } from '../../../shared/errors.ts';
import type { ProductWithDetails } from './product.schema.ts';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const MAX_KEYWORD_LENGTH = 100;

export const SORT_OPTIONS = ['newest', 'price_asc', 'price_desc', 'title_asc'] as const;
export type ProductSortOption = (typeof SORT_OPTIONS)[number];

const ALLOWED_QUERY_KEYS = [
  'q',
  'category_id',
  'min_price_paise',
  'max_price_paise',
  'size',
  'colour',
  'seller_id',
  'shop_id',
  'stitching_available',
  'sort',
  'page',
  'limit',
] as const;

export interface ProductSearchQuery {
  q?: string;
  category_id?: number;
  min_price_paise?: number;
  max_price_paise?: number;
  size?: string;
  colour?: string;
  seller_id?: number;
  shop_id?: number;
  stitching_available?: boolean;
  sort: ProductSortOption;
  page: number;
  limit: number;
}

export interface SearchPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
  [key: string]: unknown;
}

export interface ProductSearchResult {
  items: ProductWithDetails[];
  meta: SearchPaginationMeta;
}

function asSingleString(raw: unknown, field: string): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (Array.isArray(raw)) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be provided only once` },
    ]);
  }
  if (typeof raw !== 'string') {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be a string` },
    ]);
  }
  return raw;
}

function parseOptionalPositiveInt(raw: unknown, field: string): number | undefined {
  const str = asSingleString(raw, field);
  if (str === undefined || str.trim() === '') {
    return undefined;
  }
  if (!/^\d+$/.test(str.trim())) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be a positive integer` },
    ]);
  }
  const value = Number(str.trim());
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be a positive integer` },
    ]);
  }
  return value;
}

function parseOptionalNonNegativeInt(raw: unknown, field: string): number | undefined {
  const str = asSingleString(raw, field);
  if (str === undefined || str.trim() === '') {
    return undefined;
  }
  if (!/^\d+$/.test(str.trim())) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be a non-negative integer` },
    ]);
  }
  const value = Number(str.trim());
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be a non-negative integer` },
    ]);
  }
  return value;
}

function parseOptionalBoolean(raw: unknown, field: string): boolean | undefined {
  const str = asSingleString(raw, field);
  if (str === undefined || str.trim() === '') {
    return undefined;
  }
  const lowered = str.trim().toLowerCase();
  if (lowered === 'true') {
    return true;
  }
  if (lowered === 'false') {
    return false;
  }
  throw new ValidationError('Invalid filter parameter', [
    { field, message: `${field} must be "true" or "false"` },
  ]);
}

function parseOptionalText(raw: unknown, field: string, maxLen: number): string | undefined {
  const str = asSingleString(raw, field);
  if (str === undefined) {
    return undefined;
  }
  const trimmed = str.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > maxLen) {
    throw new ValidationError('Invalid filter parameter', [
      { field, message: `${field} must be at most ${maxLen} characters` },
    ]);
  }
  return trimmed;
}

function parseSort(raw: unknown): ProductSortOption {
  const str = asSingleString(raw, 'sort');
  if (str === undefined || str.trim() === '') {
    return 'newest';
  }
  const value = str.trim().toLowerCase();
  if (!SORT_OPTIONS.includes(value as ProductSortOption)) {
    throw new ValidationError('Invalid sort parameter', [
      { field: 'sort', message: `sort must be one of: ${SORT_OPTIONS.join(', ')}` },
    ]);
  }
  return value as ProductSortOption;
}

export function validateProductSearchQuery(rawQuery: Record<string, unknown>): ProductSearchQuery {
  for (const key of Object.keys(rawQuery)) {
    if (!(ALLOWED_QUERY_KEYS as readonly string[]).includes(key)) {
      throw new ValidationError('Invalid filter parameter', [
        { field: key, message: `Unexpected query parameter "${key}"` },
      ]);
    }
  }

  const minPrice = parseOptionalNonNegativeInt(rawQuery.min_price_paise, 'min_price_paise');
  const maxPrice = parseOptionalNonNegativeInt(rawQuery.max_price_paise, 'max_price_paise');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ValidationError('Invalid price range', [
      {
        field: 'min_price_paise',
        message: 'min_price_paise cannot be greater than max_price_paise',
      },
    ]);
  }

  const page = parseOptionalPositiveInt(rawQuery.page, 'page') ?? 1;
  const limit = parseOptionalPositiveInt(rawQuery.limit, 'limit') ?? DEFAULT_PAGE_SIZE;
  if (limit > MAX_PAGE_SIZE) {
    throw new ValidationError('Invalid pagination parameter', [
      { field: 'limit', message: `limit cannot exceed ${MAX_PAGE_SIZE}` },
    ]);
  }

  return {
    q: parseOptionalText(rawQuery.q, 'q', MAX_KEYWORD_LENGTH),
    category_id: parseOptionalPositiveInt(rawQuery.category_id, 'category_id'),
    min_price_paise: minPrice,
    max_price_paise: maxPrice,
    size: parseOptionalText(rawQuery.size, 'size', 20),
    colour: parseOptionalText(rawQuery.colour, 'colour', 40),
    seller_id: parseOptionalPositiveInt(rawQuery.seller_id, 'seller_id'),
    shop_id: parseOptionalPositiveInt(rawQuery.shop_id, 'shop_id'),
    stitching_available: parseOptionalBoolean(rawQuery.stitching_available, 'stitching_available'),
    sort: parseSort(rawQuery.sort),
    page,
    limit,
  };
}
