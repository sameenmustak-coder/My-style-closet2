import path from 'node:path';
import {
  type AllowedImageMime,
  ALLOWED_IMAGE_EXTENSIONS,
  detectImageMime,
  type ImageStorageConfig,
  type ImageStorageDriver,
  isAllowedImageMime,
  isSafeWebUrl,
  PayloadTooLargeError,
  ValidationError,
} from '../../../shared/index.ts';

export const MAX_IMAGES_PER_PRODUCT = 8;
export const DEFAULT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface AttachImageUrlDto {
  url: string;
  position?: number;
}

export interface ReorderImagesDto {
  image_ids: number[];
}

export function loadImageStorageConfig(
  env: NodeJS.ProcessEnv = process.env,
  apiPrefix = '/api/v1',
): ImageStorageConfig {
  const rawDriver = (env.IMAGE_STORAGE_DRIVER?.trim() || 'local') as ImageStorageDriver;
  if (rawDriver !== 'local' && rawDriver !== 'r2') {
    throw new Error(`Invalid configuration for IMAGE_STORAGE_DRIVER: "${rawDriver}"`);
  }

  let maxBytes = DEFAULT_MAX_IMAGE_BYTES;
  const rawMax = env.IMAGE_MAX_BYTES?.trim();
  if (rawMax) {
    const parsed = Number(rawMax);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error('Invalid configuration for IMAGE_MAX_BYTES: expected a positive integer');
    }
    maxBytes = parsed;
  }

  return {
    driver: rawDriver,
    localDir: path.resolve(env.IMAGE_STORAGE_DIR?.trim() || './uploads'),
    publicBaseUrl: env.IMAGE_PUBLIC_BASE_URL?.trim() || `${apiPrefix}/media`,
    maxBytes,
  };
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

export function validateAttachImageUrl(input: unknown): AttachImageUrlDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['url', 'position']);

  if (typeof source.url !== 'string' || source.url.trim().length === 0) {
    throw new ValidationError('Invalid request input', [
      { field: 'url', message: 'url must be a non-empty string' },
    ]);
  }

  const trimmedUrl = source.url.trim();
  if (!isSafeWebUrl(trimmedUrl, { allowRelative: true })) {
    throw new ValidationError('Image URL must belong to platform storage and use a valid URL', [
      { field: 'url', message: 'url must be a valid platform storage HTTP or relative URL' },
    ]);
  }
  const result: AttachImageUrlDto = { url: trimmedUrl };
  if (source.position !== undefined) {
    if (
      typeof source.position !== 'number' ||
      !Number.isInteger(source.position) ||
      source.position < 1 ||
      source.position > MAX_IMAGES_PER_PRODUCT
    ) {
      throw new ValidationError('Invalid request input', [
        {
          field: 'position',
          message: `position must be an integer between 1 and ${MAX_IMAGES_PER_PRODUCT}`,
        },
      ]);
    }
    result.position = source.position;
  }
  return result;
}

export function validateReorderImages(input: unknown): ReorderImagesDto {
  const source = assertObject(input);
  assertAllowedKeys(source, ['image_ids']);

  if (!Array.isArray(source.image_ids) || source.image_ids.length === 0) {
    throw new ValidationError('Invalid request input', [
      { field: 'image_ids', message: 'image_ids must be a non-empty array' },
    ]);
  }

  const seen = new Set<number>();
  const cleaned: number[] = [];
  for (let i = 0; i < source.image_ids.length; i += 1) {
    const raw = source.image_ids[i];
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
      throw new ValidationError('Invalid request input', [
        { field: `image_ids[${i}]`, message: 'Each image ID must be a positive integer' },
      ]);
    }
    if (seen.has(raw)) {
      throw new ValidationError('Invalid request input', [
        { field: `image_ids[${i}]`, message: `Duplicate image ID ${raw}` },
      ]);
    }
    seen.add(raw);
    cleaned.push(raw);
  }
  return { image_ids: cleaned };
}

export function validateImageUploadBuffer(
  buffer: Buffer,
  declaredContentTypeHeader: string | undefined,
  maxBytes: number,
): AllowedImageMime {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ValidationError('Image file body is empty', [
      { field: 'file', message: 'Provide a non-empty JPEG, PNG, or WebP image' },
    ]);
  }

  if (buffer.length > maxBytes) {
    throw new PayloadTooLargeError(`Image exceeds maximum allowed size of ${maxBytes} bytes`);
  }

  const rawDeclared = (declaredContentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
  const declared = rawDeclared === 'image/jpg' ? 'image/jpeg' : rawDeclared;
  if (!isAllowedImageMime(declared)) {
    throw new ValidationError('Unsupported image type', [
      {
        field: 'content-type',
        message: `Only ${Object.keys(ALLOWED_IMAGE_EXTENSIONS).join(', ')} images are allowed`,
      },
    ]);
  }

  const detected = detectImageMime(buffer);
  if (!detected) {
    throw new ValidationError('Invalid image file content', [
      { field: 'file', message: 'File content is not a valid JPEG, PNG, or WebP image' },
    ]);
  }

  if (detected !== declared) {
    throw new ValidationError('Image content does not match Content-Type header', [
      {
        field: 'content-type',
        message: `Declared ${declared} but file bytes match ${detected}`,
      },
    ]);
  }

  return detected;
}
