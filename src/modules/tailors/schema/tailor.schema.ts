import { ValidationError } from '../../../shared/errors.ts';
import { validateObject, type ValidationSchema } from '../../../shared/validation.ts';

export interface TailorServiceInput {
  garment_type: string;
  base_price_paise: number;
}

export interface UpsertTailorProfileDto {
  turnaround_days: number;
  service_area: string;
  services?: TailorServiceInput[];
}

export interface ReplaceServicesDto {
  services: TailorServiceInput[];
}

export interface TailorDecisionReasonDto {
  reason: string;
}

export const tailorProfileSchema: ValidationSchema = {
  turnaround_days: { type: 'integer', required: true, min: 1, max: 90 },
  service_area: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 120 },
  services: { type: 'array', required: false, minLength: 1, maxLength: 50 },
};

export const replaceServicesSchema: ValidationSchema = {
  services: { type: 'array', required: true, minLength: 1, maxLength: 50 },
};

export const tailorServiceItemSchema: ValidationSchema = {
  garment_type: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 80 },
  base_price_paise: { type: 'integer', required: true, min: 100, max: 50_000_000 },
};

export const tailorDecisionReasonSchema: ValidationSchema = {
  reason: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 300 },
};

export function validateServiceList(rawServices: unknown[]): TailorServiceInput[] {
  if (rawServices.length === 0) {
    throw new ValidationError('Price list cannot be empty', [
      { field: 'services', message: 'Provide at least one garment service' },
    ]);
  }

  const seen = new Set<string>();
  const validated: TailorServiceInput[] = [];

  for (let i = 0; i < rawServices.length; i += 1) {
    const item = validateObject<{ garment_type: string; base_price_paise: number }>(
      rawServices[i],
      tailorServiceItemSchema,
    );
    const key = item.garment_type.toLowerCase();
    if (seen.has(key)) {
      throw new ValidationError('Duplicate garment type in price list', [
        {
          field: `services[${i}].garment_type`,
          message: `Duplicate garment_type "${item.garment_type}"`,
        },
      ]);
    }
    seen.add(key);
    validated.push(item);
  }

  return validated;
}
