import type { QuotationStatus, StitchingStatus } from '../../../shared/constants.ts';
import { ConflictError, type ErrorDetail, ValidationError } from '../../../shared/errors.ts';
import type { ImageStorage } from '../../../shared/storage/imageStorage.ts';
import type {
  MeasurementProfile,
  Quotation,
  StitchDesignImage,
  StitchRequest,
} from '../../../shared/repository/entities.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const FABRIC_SOURCES = ['customer', 'seller'] as const;
export type FabricSource = (typeof FABRIC_SOURCES)[number];

export const MAX_DESIGN_IMAGES_PER_REQUEST = 8;

export const STITCH_PROGRESS_STAGES = ['CUTTING', 'STITCHING', 'QUALITY_CHECK', 'READY'] as const;
export type StitchProgressStage = (typeof STITCH_PROGRESS_STAGES)[number];

export const REWORK_ACTIONS = ['rework_in_progress', 'rework_completed'] as const;
export type ReworkActionStatus = (typeof REWORK_ACTIONS)[number];

export const ALLOWED_STITCH_QUOTE_TRANSITIONS: Record<StitchingStatus, readonly StitchingStatus[]> =
  {
    QUOTE_REQUESTED: ['QUOTED'],
    QUOTED: ['ACCEPTED'],
    ACCEPTED: ['CUTTING'],
    CUTTING: ['STITCHING'],
    STITCHING: ['QUALITY_CHECK'],
    QUALITY_CHECK: ['READY'],
    READY: [],
  };

export function assertStitchQuoteTransition(from: StitchingStatus, to: StitchingStatus): void {
  if (!ALLOWED_STITCH_QUOTE_TRANSITIONS[from].includes(to)) {
    throw new ConflictError(`Cannot transition stitching request status from ${from} to ${to}`);
  }
}

export const ALLOWED_QUOTATION_TRANSITIONS: Record<QuotationStatus, readonly QuotationStatus[]> = {
  sent: ['accepted', 'declined', 'expired'],
  accepted: [],
  declined: [],
  expired: [],
};

export function assertQuotationTransition(from: QuotationStatus, to: QuotationStatus): void {
  if (!ALLOWED_QUOTATION_TRANSITIONS[from].includes(to)) {
    throw new ConflictError(`Cannot transition quotation status from ${from} to ${to}`);
  }
}

export function calculateAdvancePaise(pricePaise: number): number {
  return Math.round(pricePaise * 0.5);
}

export interface CreateStitchRequestDto {
  tailor_id: number;
  measurement_id: number;
  fabric_source: FabricSource;
  design_image_urls: string[];
}

export interface CreateQuotationDto {
  price_paise: number;
  promised_date: string;
  expires_at: string;
}

export interface UpdateStitchProgressStageDto {
  stage: StitchProgressStage;
}

export interface HandleReworkDto {
  status: ReworkActionStatus;
  note?: string;
}

export interface ExpireQuotationsResult {
  expired_count: number;
  expired_quotation_ids: number[];
}

export interface StitchRequestTailorSummary {
  id: number;
  name: string;
  service_area: string;
  turnaround_days: number;
}

export interface StitchRequestMeasurementSummary {
  id: number;
  label: string;
  unit: MeasurementProfile['unit'];
  measurements: Record<string, number>;
}

export interface StitchRequestView {
  stitch_request: StitchRequest;
  design_images: StitchDesignImage[];
  measurement_profile: StitchRequestMeasurementSummary | null;
  tailor: StitchRequestTailorSummary | null;
  customer_name?: string | null;
  quotations?: Quotation[];
  latest_quotation?: Quotation | null;
}

export interface UploadedDesignImageResult {
  url: string;
  contentType: string;
  sizeBytes: number;
}

export const createStitchRequestSchema: ValidationSchema = {
  tailor_id: { type: 'integer', required: true, min: 1 },
  measurement_id: { type: 'integer', required: true, min: 1 },
  fabric_source: { type: 'string', required: true, enum: FABRIC_SOURCES },
  design_image_urls: {
    type: 'array',
    required: true,
    minLength: 1,
    maxLength: MAX_DESIGN_IMAGES_PER_REQUEST,
  },
};

export const createQuotationSchema: ValidationSchema = {
  price_paise: { type: 'integer', required: true, min: 100, max: 100_000_000 },
  promised_date: { type: 'string', required: true, trim: true, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  expires_at: { type: 'string', required: true, trim: true, minLength: 10, maxLength: 64 },
};

export const updateStitchProgressStageSchema: ValidationSchema = {
  stage: { type: 'string', required: true, enum: STITCH_PROGRESS_STAGES },
};

export const handleReworkSchema: ValidationSchema = {
  status: { type: 'string', required: true, enum: REWORK_ACTIONS },
  note: { type: 'string', required: false, trim: true, maxLength: 500 },
};

export function validateQuotationDates(
  promisedDate: string,
  expiresAt: string,
  now: Date,
): { promised_date: string; expires_at: string } {
  const issues: ErrorDetail[] = [];

  const parsedPromised = new Date(`${promisedDate}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedPromised.getTime()) ||
    parsedPromised.toISOString().slice(0, 10) !== promisedDate
  ) {
    issues.push({
      field: 'promised_date',
      message: 'promised_date must be a valid YYYY-MM-DD calendar date',
    });
  } else {
    const todayIso = now.toISOString().slice(0, 10);
    if (promisedDate < todayIso) {
      issues.push({
        field: 'promised_date',
        message: 'promised_date cannot be in the past',
      });
    }
  }

  const parsedExpiryMs = Date.parse(expiresAt);
  if (Number.isNaN(parsedExpiryMs)) {
    issues.push({
      field: 'expires_at',
      message: 'expires_at must be a valid UTC ISO timestamp',
    });
  } else if (parsedExpiryMs <= now.getTime()) {
    issues.push({
      field: 'expires_at',
      message: 'expires_at must be in the future',
    });
  }

  if (issues.length > 0) {
    throw new ValidationError('Invalid quotation dates', issues);
  }

  return {
    promised_date: promisedDate,
    expires_at: new Date(parsedExpiryMs).toISOString(),
  };
}

export function validateDesignImageUrls(rawUrls: unknown[], storage: ImageStorage): string[] {
  if (!Array.isArray(rawUrls) || rawUrls.length === 0) {
    throw new ValidationError('At least one design image is required', [
      { field: 'design_image_urls', message: 'Upload at least one design image' },
    ]);
  }
  if (rawUrls.length > MAX_DESIGN_IMAGES_PER_REQUEST) {
    throw new ValidationError(
      `At most ${MAX_DESIGN_IMAGES_PER_REQUEST} design images are allowed`,
      [
        {
          field: 'design_image_urls',
          message: `design_image_urls must contain at most ${MAX_DESIGN_IMAGES_PER_REQUEST} items`,
        },
      ],
    );
  }

  const issues: ErrorDetail[] = [];
  const cleaned: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawUrls.length; i += 1) {
    const raw = rawUrls[i];
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      issues.push({
        field: `design_image_urls[${i}]`,
        message: 'Design image URL must be a non-empty string',
      });
      continue;
    }
    const url = raw.trim();
    if (!storage.isOwnedUrl(url)) {
      issues.push({
        field: `design_image_urls[${i}]`,
        message: `Design image URL must belong to platform storage (${storage.publicBaseUrl})`,
      });
      continue;
    }
    if (seen.has(url)) {
      issues.push({
        field: `design_image_urls[${i}]`,
        message: 'Duplicate design image URL is not allowed',
      });
      continue;
    }
    seen.add(url);
    cleaned.push(url);
  }

  if (issues.length > 0) {
    throw new ValidationError('Invalid design image URLs', issues);
  }

  return cleaned;
}
