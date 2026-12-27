import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_IMAGE_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type AllowedImageMime = keyof typeof ALLOWED_IMAGE_EXTENSIONS;
export type AllowedImageExtension = (typeof ALLOWED_IMAGE_EXTENSIONS)[AllowedImageMime];
export type ImageFolder = 'products' | 'stitch-designs';
export type ImageStorageDriver = 'local' | 'r2';

export interface SaveImageInput {
  data: Buffer;
  contentType: AllowedImageMime;
  folder: ImageFolder;
}

export interface StoredImage {
  key: string;
  url: string;
  contentType: AllowedImageMime;
  sizeBytes: number;
}

export interface UploadTarget {
  driver: ImageStorageDriver;
  key: string;
  uploadUrl: string;
  publicUrl: string;
  method: 'PUT' | 'POST';
}

export interface LocalImageFile {
  filePath: string;
  contentType: AllowedImageMime;
}

export interface ImageStorageConfig {
  driver: ImageStorageDriver;
  localDir: string;
  publicBaseUrl: string;
  maxBytes: number;
}

/**
 * Storage contract from 02_Technical_Specification.md §§ 1–3.
 * Implemented on local disk for development; swappable for Cloudflare R2 in production.
 */
export interface ImageStorage {
  readonly driver: ImageStorageDriver;
  readonly publicBaseUrl: string;
  readonly maxBytes: number;
  save(input: SaveImageInput): Promise<StoredImage>;
  delete(url: string): Promise<boolean>;
  isOwnedUrl(url: string): boolean;
  createUploadTarget(input: {
    folder: ImageFolder;
    contentType: AllowedImageMime;
  }): Promise<UploadTarget>;
  resolveLocalFile?(filename: string): Promise<LocalImageFile | null>;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SAFE_FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const EXT_TO_MIME: Record<string, AllowedImageMime> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function isAllowedImageMime(value: string): value is AllowedImageMime {
  return value in ALLOWED_IMAGE_EXTENSIONS;
}

/** Inspects file magic bytes so spoofed Content-Type headers are rejected. */
export function detectImageMime(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function isFilenameValid(filename: string): boolean {
  return SAFE_FILENAME_PATTERN.test(filename);
}

/**
 * Checks whether a candidate URL points strictly to a file inside the configured
 * platform storage prefix (supports both relative local paths and absolute CDN URLs).
 */
export function isUrlOwnedByBase(candidate: string, baseUrl: string): boolean {
  const trimmed = candidate.trim();
  const base = normalizeBaseUrl(baseUrl);
  if (!trimmed || !base) {
    return false;
  }
  if (
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.includes('..') ||
    trimmed.includes('\\')
  ) {
    return false;
  }

  if (base.startsWith('/')) {
    const prefix = `${base}/`;
    if (!trimmed.startsWith(prefix)) {
      return false;
    }
    const filename = trimmed.slice(prefix.length);
    return isFilenameValid(filename);
  }

  let parsedBase: URL;
  let parsedCandidate: URL;
  try {
    parsedBase = new URL(base);
    parsedCandidate = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsedCandidate.origin !== parsedBase.origin) {
    return false;
  }
  if (parsedCandidate.protocol !== 'https:' && parsedCandidate.protocol !== parsedBase.protocol) {
    return false;
  }
  const basePath = parsedBase.pathname.replace(/\/+$/, '');
  const prefix = `${basePath}/`;
  if (!parsedCandidate.pathname.startsWith(prefix)) {
    return false;
  }
  const filename = parsedCandidate.pathname.slice(prefix.length);
  return isFilenameValid(filename);
}

export class LocalDiskImageStorage implements ImageStorage {
  public readonly driver: ImageStorageDriver = 'local';
  public readonly publicBaseUrl: string;
  public readonly maxBytes: number;
  private readonly rootDir: string;

  constructor(options: { rootDir: string; publicBaseUrl: string; maxBytes: number }) {
    this.rootDir = path.resolve(options.rootDir);
    this.publicBaseUrl = normalizeBaseUrl(options.publicBaseUrl);
    this.maxBytes = options.maxBytes;
  }

  async save(input: SaveImageInput): Promise<StoredImage> {
    await mkdir(this.rootDir, { recursive: true });
    const ext = ALLOWED_IMAGE_EXTENSIONS[input.contentType];
    const filename = `${randomUUID()}.${ext}`;
    const filePath = path.resolve(this.rootDir, filename);
    if (!filePath.startsWith(this.rootDir + path.sep)) {
      throw new Error('Resolved upload path escapes storage directory');
    }
    await writeFile(filePath, input.data);
    return {
      key: `${input.folder}/${filename}`,
      url: `${this.publicBaseUrl}/${filename}`,
      contentType: input.contentType,
      sizeBytes: input.data.length,
    };
  }

  isOwnedUrl(url: string): boolean {
    return isUrlOwnedByBase(url, this.publicBaseUrl);
  }

  async delete(url: string): Promise<boolean> {
    if (!this.isOwnedUrl(url)) {
      return false;
    }
    const filename = url.trim().slice(this.publicBaseUrl.length + 1);
    const filePath = path.resolve(this.rootDir, filename);
    if (!filePath.startsWith(this.rootDir + path.sep)) {
      return false;
    }
    try {
      await unlink(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async createUploadTarget(input: {
    folder: ImageFolder;
    contentType: AllowedImageMime;
  }): Promise<UploadTarget> {
    const ext = ALLOWED_IMAGE_EXTENSIONS[input.contentType];
    const filename = `${randomUUID()}.${ext}`;
    return {
      driver: 'local',
      key: `${input.folder}/${filename}`,
      uploadUrl: `${this.publicBaseUrl}/${filename}`,
      publicUrl: `${this.publicBaseUrl}/${filename}`,
      method: 'POST',
    };
  }

  async resolveLocalFile(filename: string): Promise<LocalImageFile | null> {
    if (!isFilenameValid(filename)) {
      return null;
    }
    const filePath = path.resolve(this.rootDir, filename);
    if (!filePath.startsWith(this.rootDir + path.sep)) {
      return null;
    }
    const ext = filename.split('.').pop() ?? '';
    const contentType = EXT_TO_MIME[ext];
    if (!contentType) {
      return null;
    }
    try {
      await access(filePath);
      return { filePath, contentType };
    } catch {
      return null;
    }
  }
}

export function createImageStorage(config: ImageStorageConfig): ImageStorage {
  if (config.driver === 'r2') {
    throw new Error(
      'Cloudflare R2 image storage driver is not configured yet. Set IMAGE_STORAGE_DRIVER=local until production R2 credentials are provisioned.',
    );
  }
  return new LocalDiskImageStorage({
    rootDir: config.localDir,
    publicBaseUrl: config.publicBaseUrl,
    maxBytes: config.maxBytes,
  });
}
