import { type ErrorDetail, ValidationError } from '../../../shared/errors.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const MEASUREMENT_UNITS = ['inch', 'cm'] as const;
export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number];

export const CM_PER_INCH = 2.54;

export interface MeasurementFieldSpec {
  key: MeasurementFieldKey;
  label: string;
  required: boolean;
  minCm: number;
  maxCm: number;
  minInch: number;
  maxInch: number;
  howToMeasure: string;
}

export const MEASUREMENT_FIELD_KEYS = [
  'bust',
  'waist',
  'hip',
  'length',
  'shoulder',
  'sleeve_length',
  'armhole',
  'neck_depth',
] as const;

export type MeasurementFieldKey = (typeof MEASUREMENT_FIELD_KEYS)[number];

export const MEASUREMENT_GUIDE_FIELDS: readonly MeasurementFieldSpec[] = [
  {
    key: 'bust',
    label: 'Bust / Chest',
    required: true,
    minCm: 55,
    maxCm: 166,
    minInch: 22,
    maxInch: 65,
    howToMeasure:
      'Measure loosely around the fullest part of your bust, keeping the measuring tape parallel to the floor.',
  },
  {
    key: 'waist',
    label: 'Waist',
    required: true,
    minCm: 45,
    maxCm: 155,
    minInch: 18,
    maxInch: 61,
    howToMeasure:
      'Measure around the narrowest part of your natural waistline without pulling the tape too tight.',
  },
  {
    key: 'hip',
    label: 'Hip',
    required: true,
    minCm: 65,
    maxCm: 176,
    minInch: 26,
    maxInch: 69,
    howToMeasure:
      'Stand with your feet together and measure around the fullest circumference of your hips.',
  },
  {
    key: 'length',
    label: 'Garment length',
    required: true,
    minCm: 30,
    maxCm: 180,
    minInch: 12,
    maxInch: 70,
    howToMeasure:
      'Measure straight down from the highest point of your shoulder to where you want the dress, kurti, or blouse hem to fall.',
  },
  {
    key: 'shoulder',
    label: 'Shoulder width',
    required: false,
    minCm: 25,
    maxCm: 66,
    minInch: 10,
    maxInch: 25.5,
    howToMeasure: 'Measure across the top of your back from one shoulder bone edge to the other.',
  },
  {
    key: 'sleeve_length',
    label: 'Sleeve length',
    required: false,
    minCm: 8,
    maxCm: 80,
    minInch: 3,
    maxInch: 31.5,
    howToMeasure:
      'With your arm slightly bent, measure from the outer shoulder edge down to your desired sleeve end.',
  },
  {
    key: 'armhole',
    label: 'Armhole round',
    required: false,
    minCm: 25,
    maxCm: 66,
    minInch: 10,
    maxInch: 25.5,
    howToMeasure:
      'Loop the tape comfortably around the top of your shoulder and underarm to check sleeve ease.',
  },
  {
    key: 'neck_depth',
    label: 'Front neck depth',
    required: false,
    minCm: 5,
    maxCm: 36,
    minInch: 2,
    maxInch: 14,
    howToMeasure:
      'Measure diagonally from the inner shoulder collar point down to the centre front neckline level.',
  },
] as const;

export const MEASUREMENT_SPEC_BY_KEY = new Map<MeasurementFieldKey, MeasurementFieldSpec>(
  MEASUREMENT_GUIDE_FIELDS.map((spec) => [spec.key, spec]),
);

export interface MeasurementGuideView {
  cm_per_inch: number;
  fields: readonly MeasurementFieldSpec[];
  tips: string[];
}

export const MEASUREMENT_GUIDE: MeasurementGuideView = {
  cm_per_inch: CM_PER_INCH,
  fields: MEASUREMENT_GUIDE_FIELDS,
  tips: [
    'Use a flexible soft tailor tape and stand upright in a relaxed posture.',
    'Keep one finger of ease inside the tape on bust, waist, and hip measurements.',
    'Wear similar undergarments to those you plan to pair with your stitched outfit.',
  ],
};

export interface CreateMeasurementProfileDto {
  label: string;
  unit: MeasurementUnit;
  measurements: Record<string, number>;
}

export interface UpdateMeasurementProfileDto {
  label?: string;
  unit?: MeasurementUnit;
  measurements?: Record<string, number>;
  convert_values?: boolean;
}

export interface ConvertMeasurementsDto {
  from_unit: MeasurementUnit;
  to_unit: MeasurementUnit;
  measurements: Record<string, number>;
}

export function roundMeasurement(value: number): number {
  return Math.round(value * 100) / 100;
}

export function convertMeasurementValue(
  value: number,
  fromUnit: MeasurementUnit,
  toUnit: MeasurementUnit,
): number {
  if (!Number.isFinite(value)) {
    throw new ValidationError('Measurement value must be finite');
  }
  if (fromUnit === toUnit) {
    return roundMeasurement(value);
  }
  if (fromUnit === 'inch' && toUnit === 'cm') {
    return roundMeasurement(value * CM_PER_INCH);
  }
  return roundMeasurement(value / CM_PER_INCH);
}

export function convertMeasurementRecord(
  measurements: Record<string, number>,
  fromUnit: MeasurementUnit,
  toUnit: MeasurementUnit,
): Record<string, number> {
  const converted: Record<string, number> = {};
  for (const [key, value] of Object.entries(measurements)) {
    converted[key] = convertMeasurementValue(value, fromUnit, toUnit);
  }
  return converted;
}

export function validateMeasurementsMap(
  raw: unknown,
  unit: MeasurementUnit,
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('Invalid measurements payload', [
      { field: 'measurements', message: 'measurements must be an object of key-value numbers' },
    ]);
  }

  const input = raw as Record<string, unknown>;
  const issues: ErrorDetail[] = [];
  const cleaned: Record<string, number> = {};

  for (const key of Object.keys(input)) {
    if (!MEASUREMENT_SPEC_BY_KEY.has(key as MeasurementFieldKey)) {
      issues.push({
        field: `measurements.${key}`,
        message: `Unknown measurement field "${key}"`,
      });
    }
  }

  for (const spec of MEASUREMENT_GUIDE_FIELDS) {
    const val = input[spec.key];
    if (val === undefined || val === null) {
      if (spec.required) {
        issues.push({
          field: `measurements.${spec.key}`,
          message: `${spec.label} measurement is required`,
        });
      }
      continue;
    }

    if (typeof val !== 'number' || !Number.isFinite(val)) {
      issues.push({
        field: `measurements.${spec.key}`,
        message: `${spec.label} must be a valid number`,
      });
      continue;
    }

    const min = unit === 'inch' ? spec.minInch : spec.minCm;
    const max = unit === 'inch' ? spec.maxInch : spec.maxCm;
    if (val < min || val > max) {
      issues.push({
        field: `measurements.${spec.key}`,
        message: `${spec.label} must be between ${min} and ${max} ${unit}`,
      });
      continue;
    }

    cleaned[spec.key] = roundMeasurement(val);
  }

  if (issues.length > 0) {
    throw new ValidationError('Invalid measurements provided', issues);
  }

  return cleaned;
}

export const createMeasurementSchema: ValidationSchema = {
  label: { type: 'string', required: true, trim: true, minLength: 1, maxLength: 60 },
  unit: { type: 'string', required: true, enum: MEASUREMENT_UNITS },
  measurements: { type: 'object', required: true },
};

export const updateMeasurementSchema: ValidationSchema = {
  label: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 60 },
  unit: { type: 'string', required: false, enum: MEASUREMENT_UNITS },
  measurements: { type: 'object', required: false },
  convert_values: { type: 'boolean', required: false },
};

export const convertMeasurementsSchema: ValidationSchema = {
  from_unit: { type: 'string', required: true, enum: MEASUREMENT_UNITS },
  to_unit: { type: 'string', required: true, enum: MEASUREMENT_UNITS },
  measurements: { type: 'object', required: true },
};
