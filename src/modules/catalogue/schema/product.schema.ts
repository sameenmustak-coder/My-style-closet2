import { ValidationError } from '../../../shared/errors.ts';
import type { Product, ProductImage, ProductVariant } from '../../../shared/repository/entities.ts';
import {
  DEFAULT_PRICING_SETTINGS,
  resolveGstPercentForUnitPrice,
} from '../../pricing/schema/pricing.schema.ts';

export const PRODUCT_STATUSES = ['draft', 'active', 'hidden'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** PRD §6.1: sourced from shared pricing settings defaults. */
export const GST_THRESHOLD_PAISE = DEFAULT_PRICING_SETTINGS.gst_threshold_paise;
export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;

export interface CreateVariantDto {
  size: string;
  colour: string;
  sku: string;
  stock: number;
}

export interface UpdateVariantDto {
  size?: string;
  colour?: string;
  sku?: string;
  stock?: number;
}

export interface CreateProductDto {
  shop_id: number;
  category_id: number;
  title: string;
  description: string;
  price_paise: number;
  mrp_paise: number;
  gst_percent?: number;
  stitching_available: boolean;
  status: ProductStatus;
  variants: CreateVariantDto[];
}

export interface UpdateProductDto {
  category_id?: number;
  title?: string;
  description?: string;
  price_paise?: number;
  mrp_paise?: number;
  gst_percent?: number;
  stitching_available?: boolean;
  status?: ProductStatus;
}

export interface ProductWithDetails extends Product {
  variants: ProductVariant[];
  images: ProductImage[];
}

export interface PublicProductReview {
  id: number;
  rating: number;
  comment: string;
  reviewer_name: string;
  created_at: string;
  verified_buyer?: boolean;
  abuse_reported?: boolean;
}

export interface DeliveryEstimate {
  min_days: number;
  max_days: number;
  label: string;
  note: string;
}

export interface PublicProductDetail extends ProductWithDetails {
  category: { id: number; name: string; slug: string } | null;
  shop: { id: number; name: string; city: string } | null;
  seller: { id: number; legal_name: string } | null;
  rating_avg: number | null;
  rating_count: number;
  reviews: PublicProductReview[];
  delivery_estimate: DeliveryEstimate;
}

export interface PublicProductFilter {
  category_id?: number;
  shop_id?: number;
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

function parsePositiveInt(raw: unknown, field: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be a positive integer` },
    ]);
  }
  return raw;
}

function parseNonNegativeInt(raw: unknown, field: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be a non-negative integer` },
    ]);
  }
  return raw;
}

function parseTrimmedString(raw: unknown, field: string, minLen: number, maxLen: number): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be a string` },
    ]);
  }
  const trimmed = raw.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be between ${minLen} and ${maxLen} characters` },
    ]);
  }
  return trimmed;
}

function parseSku(raw: unknown, field: string): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be a string` },
    ]);
  }
  const normalized = raw.trim().toUpperCase();
  if (!SKU_PATTERN.test(normalized)) {
    throw new ValidationError('Invalid request input', [
      {
        field,
        message: `${field} must be 2–64 characters using letters, digits, hyphens, or underscores`,
      },
    ]);
  }
  return normalized;
}

function parseGstPercent(raw: unknown): number {
  const value = parseNonNegativeInt(raw, 'gst_percent');
  if (value > 100) {
    throw new ValidationError('Invalid request input', [
      { field: 'gst_percent', message: 'gst_percent must be between 0 and 100' },
    ]);
  }
  return value;
}

function parseStatus(raw: unknown): ProductStatus {
  if (typeof raw !== 'string' || !PRODUCT_STATUSES.includes(raw as ProductStatus)) {
    throw new ValidationError('Invalid request input', [
      { field: 'status', message: `status must be one of: ${PRODUCT_STATUSES.join(', ')}` },
    ]);
  }
  return raw as ProductStatus;
}

function parseBoolean(raw: unknown, field: string): boolean {
  if (typeof raw !== 'boolean') {
    throw new ValidationError('Invalid request input', [
      { field, message: `${field} must be a boolean` },
    ]);
  }
  return raw;
}

export function defaultGstPercent(pricePaise: number): number {
  return resolveGstPercentForUnitPrice(pricePaise);
}

export function validateCreateVariant(input: unknown, prefix = ''): CreateVariantDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['size', 'colour', 'sku', 'stock']);
  const p = prefix ? `${prefix}.` : '';
  return {
    size: parseTrimmedString(source.size, `${p}size`, 1, 20),
    colour: parseTrimmedString(source.colour, `${p}colour`, 2, 40),
    sku: parseSku(source.sku, `${p}sku`),
    stock: parseNonNegativeInt(source.stock, `${p}stock`),
  };
}

export function validateUpdateVariant(input: unknown): UpdateVariantDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['size', 'colour', 'sku', 'stock']);
  const result: UpdateVariantDto = {};
  if ('size' in source) {
    result.size = parseTrimmedString(source.size, 'size', 1, 20);
  }
  if ('colour' in source) {
    result.colour = parseTrimmedString(source.colour, 'colour', 2, 40);
  }
  if ('sku' in source) {
    result.sku = parseSku(source.sku, 'sku');
  }
  if ('stock' in source) {
    result.stock = parseNonNegativeInt(source.stock, 'stock');
  }
  if (Object.keys(result).length === 0) {
    throw new ValidationError('Provide at least one field to update');
  }
  return result;
}

export function validateCreateProduct(input: unknown): CreateProductDto {
  const source = assertObject(input);
  assertAllowedKeys(source, [
    'shop_id',
    'category_id',
    'title',
    'description',
    'price_paise',
    'mrp_paise',
    'gst_percent',
    'stitching_available',
    'status',
    'variants',
  ]);

  const pricePaise = parsePositiveInt(source.price_paise, 'price_paise');
  const mrpPaise = parsePositiveInt(source.mrp_paise, 'mrp_paise');
  if (mrpPaise < pricePaise) {
    throw new ValidationError('Invalid request input', [
      { field: 'mrp_paise', message: 'mrp_paise must be greater than or equal to price_paise' },
    ]);
  }

  let variants: CreateVariantDto[] = [];
  if (source.variants !== undefined) {
    if (!Array.isArray(source.variants)) {
      throw new ValidationError('Invalid request input', [
        { field: 'variants', message: 'variants must be an array' },
      ]);
    }
    variants = source.variants.map((item, idx) => validateCreateVariant(item, `variants[${idx}]`));
  }

  return {
    shop_id: parsePositiveInt(source.shop_id, 'shop_id'),
    category_id: parsePositiveInt(source.category_id, 'category_id'),
    title: parseTrimmedString(source.title, 'title', 2, 160),
    description: parseTrimmedString(source.description, 'description', 1, 4000),
    price_paise: pricePaise,
    mrp_paise: mrpPaise,
    ...(source.gst_percent !== undefined
      ? { gst_percent: parseGstPercent(source.gst_percent) }
      : {}),
    stitching_available:
      source.stitching_available === undefined
        ? false
        : parseBoolean(source.stitching_available, 'stitching_available'),
    status: source.status === undefined ? 'active' : parseStatus(source.status),
    variants,
  };
}

export function validateUpdateProduct(input: unknown): UpdateProductDto {
  const source = assertObject(input);
  assertAllowedKeys(source, [
    'category_id',
    'title',
    'description',
    'price_paise',
    'mrp_paise',
    'gst_percent',
    'stitching_available',
    'status',
  ]);

  const result: UpdateProductDto = {};
  if ('category_id' in source) {
    result.category_id = parsePositiveInt(source.category_id, 'category_id');
  }
  if ('title' in source) {
    result.title = parseTrimmedString(source.title, 'title', 2, 160);
  }
  if ('description' in source) {
    result.description = parseTrimmedString(source.description, 'description', 1, 4000);
  }
  if ('price_paise' in source) {
    result.price_paise = parsePositiveInt(source.price_paise, 'price_paise');
  }
  if ('mrp_paise' in source) {
    result.mrp_paise = parsePositiveInt(source.mrp_paise, 'mrp_paise');
  }
  if ('gst_percent' in source) {
    result.gst_percent = parseGstPercent(source.gst_percent);
  }
  if ('stitching_available' in source) {
    result.stitching_available = parseBoolean(source.stitching_available, 'stitching_available');
  }
  if ('status' in source) {
    result.status = parseStatus(source.status);
  }

  if (Object.keys(result).length === 0) {
    throw new ValidationError('Provide at least one field to update');
  }

  return result;
}
