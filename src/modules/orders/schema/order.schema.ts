import type { OfferFundingParty, OrderStatus, StitchingStatus } from '../../../shared/constants.ts';
import { type ErrorDetail, ValidationError } from '../../../shared/errors.ts';
import type { Paise } from '../../../shared/types.ts';
import type {
  Address,
  Order,
  OrderItem,
  Refund,
  ReturnRequest,
} from '../../../shared/repository/entities.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';
import type { AppliedOfferView, RejectedCouponView } from '../../offers/schema/offer.schema.ts';
import type { OrderPaymentSummary } from '../../payments/schema/payment.schema.ts';

export interface ExpectedItemPriceDto {
  variant_id: number;
  unit_price_paise: Paise;
}

export interface PreviewOrderDto {
  address_id?: number;
  coupon_code?: string;
  include_cart?: boolean;
  stitch_request_ids?: number[];
}

export interface PlaceOrderDto {
  address_id: number;
  coupon_code?: string;
  include_cart?: boolean;
  stitch_request_ids?: number[];
  idempotency_key?: string;
  expected_total_paise?: Paise;
  expected_item_prices?: ExpectedItemPriceDto[];
}

export interface UpdateOrderStatusDto {
  status: OrderStatus;
  reason?: string;
}

export interface UpdateStitchingProgressDto {
  stitching_status: StitchingStatus;
}

export interface CancelOrderDto {
  reason?: string;
}

export interface RequestReturnDto {
  reason: string;
  photos?: string[];
  is_defective?: boolean;
}

export interface ProcessReturnConditionDto {
  acceptable: boolean;
  dispute_reason?: string;
}

export interface ResolveDisputeDto {
  decision: 'refund' | 'rework' | 'reject';
  notes?: string;
}

export interface RequestReworkDto {
  instructions: string;
  photos?: string[];
}

export interface OrderItemView extends OrderItem {
  product_id?: number | null;
  title?: string;
  size?: string | null;
  colour?: string | null;
  sku?: string | null;
  shop_name?: string | null;
  line_subtotal_paise: Paise;
}

export interface OrderStitchingSummary {
  stitch_request_id: number;
  quotation_id: number | null;
  tailor_id: number;
  tailor_name: string | null;
  fabric_source: 'customer' | 'seller';
  price_paise: Paise;
  advance_paise: Paise;
  balance_paise: Paise;
  promised_date: string | null;
}

export interface OrderDetailView {
  order: Order;
  items: OrderItemView[];
  shop_id: number | null;
  shop_name: string | null;
  address: Address | null;
  stitching: OrderStitchingSummary[];
  total_commission_paise: Paise;
  applied_coupon_id: number | null;
  payment_summary?: OrderPaymentSummary | null;
  return_request?: ReturnRequest | null;
  refunds?: Refund[];
}

export interface OrderSplitPreviewLine {
  variant_id: number;
  product_id: number;
  title: string;
  size: string;
  colour: string;
  sku: string;
  quantity: number;
  unit_price_paise: Paise;
  line_subtotal_paise: Paise;
  commission_paise: Paise;
}

export interface OrderSplitPreview {
  kind: 'ready_made' | 'stitching';
  shop_id: number | null;
  shop_name: string | null;
  tailor_id: number | null;
  tailor_name: string | null;
  subtotal_paise: Paise;
  discount_paise: Paise;
  delivery_paise: Paise;
  tax_paise: Paise;
  total_paise: Paise;
  advance_paise: Paise | null;
  balance_paise: Paise | null;
  commission_paise: Paise;
  funded_by: OfferFundingParty | null;
  items: OrderSplitPreviewLine[];
  stitch_request_id: number | null;
}

export interface OrderPreviewResult {
  splits: OrderSplitPreview[];
  subtotal_paise: Paise;
  discount_paise: Paise;
  delivery_paise: Paise;
  tax_paise: Paise;
  total_paise: Paise;
  cod_allowed: boolean;
  applied_offer: AppliedOfferView | null;
  rejected_coupon: RejectedCouponView | null;
  funded_by: OfferFundingParty | null;
  expected_item_prices: ExpectedItemPriceDto[];
  expected_total_paise: Paise;
}

export interface OrderPlacementResult {
  orders: OrderDetailView[];
  subtotal_paise: Paise;
  discount_paise: Paise;
  delivery_paise: Paise;
  tax_paise: Paise;
  total_paise: Paise;
  applied_offer: AppliedOfferView | null;
  rejected_coupon: RejectedCouponView | null;
  idempotent_replay: boolean;
}

export const previewOrderSchema: ValidationSchema = {
  address_id: { type: 'integer', required: false, min: 1 },
  coupon_code: { type: 'string', required: false, trim: true, maxLength: 64 },
  include_cart: { type: 'boolean', required: false },
  stitch_request_ids: { type: 'array', required: false, minLength: 0, maxLength: 20 },
};

export const placeOrderSchema: ValidationSchema = {
  address_id: { type: 'integer', required: true, min: 1 },
  coupon_code: { type: 'string', required: false, trim: true, maxLength: 64 },
  include_cart: { type: 'boolean', required: false },
  stitch_request_ids: { type: 'array', required: false, minLength: 0, maxLength: 20 },
  idempotency_key: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 128 },
  expected_total_paise: { type: 'integer', required: false, min: 0 },
  expected_item_prices: { type: 'array', required: false, minLength: 0, maxLength: 100 },
};

export const updateOrderStatusSchema: ValidationSchema = {
  status: { type: 'string', required: true, trim: true },
  reason: { type: 'string', required: false, trim: true, maxLength: 256 },
};

export const updateStitchingProgressSchema: ValidationSchema = {
  stitching_status: { type: 'string', required: true, trim: true },
};

export const cancelOrderSchema: ValidationSchema = {
  reason: { type: 'string', required: false, trim: true, maxLength: 256 },
};

export const requestReturnSchema: ValidationSchema = {
  reason: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 256 },
  photos: { type: 'array', required: false, maxLength: 10 },
  is_defective: { type: 'boolean', required: false },
};

export const processReturnConditionSchema: ValidationSchema = {
  acceptable: { type: 'boolean', required: true },
  dispute_reason: { type: 'string', required: false, trim: true, maxLength: 256 },
};

export const resolveDisputeSchema: ValidationSchema = {
  decision: { type: 'string', required: true, trim: true },
  notes: { type: 'string', required: false, trim: true, maxLength: 256 },
};

export const requestReworkSchema: ValidationSchema = {
  instructions: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 500 },
  photos: { type: 'array', required: false, maxLength: 10 },
};

export function validateStitchRequestIds(raw?: unknown[]): number[] {
  if (!raw || raw.length === 0) {
    return [];
  }
  const issues: ErrorDetail[] = [];
  const seen = new Set<number>();
  const cleaned: number[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const val = raw[i];
    if (typeof val !== 'number' || !Number.isInteger(val) || val <= 0) {
      issues.push({
        field: `stitch_request_ids[${i}]`,
        message: 'stitch_request_ids must contain positive integers',
      });
      continue;
    }
    if (seen.has(val)) {
      issues.push({
        field: `stitch_request_ids[${i}]`,
        message: `Duplicate stitching request ID ${val}`,
      });
      continue;
    }
    seen.add(val);
    cleaned.push(val);
  }

  if (issues.length > 0) {
    throw new ValidationError('Invalid stitching request IDs', issues);
  }

  return cleaned;
}

export function validateExpectedItemPrices(raw?: unknown[]): ExpectedItemPriceDto[] | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const issues: ErrorDetail[] = [];
  const cleaned: ExpectedItemPriceDto[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push({
        field: `expected_item_prices[${i}]`,
        message: 'Each entry must be an object with variant_id and unit_price_paise',
      });
      continue;
    }
    const obj = entry as Record<string, unknown>;
    if (
      typeof obj.variant_id !== 'number' ||
      !Number.isInteger(obj.variant_id) ||
      obj.variant_id <= 0
    ) {
      issues.push({
        field: `expected_item_prices[${i}].variant_id`,
        message: 'variant_id must be a positive integer',
      });
      continue;
    }
    if (
      typeof obj.unit_price_paise !== 'number' ||
      !Number.isInteger(obj.unit_price_paise) ||
      obj.unit_price_paise < 0
    ) {
      issues.push({
        field: `expected_item_prices[${i}].unit_price_paise`,
        message: 'unit_price_paise must be a non-negative integer',
      });
      continue;
    }
    cleaned.push({
      variant_id: obj.variant_id,
      unit_price_paise: obj.unit_price_paise,
    });
  }

  if (issues.length > 0) {
    throw new ValidationError('Invalid expected_item_prices', issues);
  }

  return cleaned;
}
