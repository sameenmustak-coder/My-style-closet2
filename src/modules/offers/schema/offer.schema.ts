import type { OfferFundingParty, OfferType, Paise, UtcIsoString } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const OFFER_TYPES: readonly OfferType[] = [
  'percent',
  'flat',
  'first_order',
  'free_delivery',
  'seasonal',
  'stitching',
] as const;

export const SELLER_ALLOWED_OFFER_TYPES: readonly OfferType[] = [
  'percent',
  'flat',
  'seasonal',
] as const;

export const VALUE_KINDS = ['percent', 'flat'] as const;
export const FUNDING_PARTIES = ['platform', 'seller'] as const;

export type OfferRejectionReason =
  | 'COUPON_NOT_FOUND'
  | 'COUPON_PAUSED'
  | 'COUPON_NOT_STARTED'
  | 'COUPON_EXPIRED'
  | 'USAGE_LIMIT_REACHED'
  | 'CUSTOMER_USAGE_LIMIT_REACHED'
  | 'MIN_ORDER_NOT_MET'
  | 'NOT_FIRST_ORDER'
  | 'NO_ELIGIBLE_CATEGORY_ITEMS'
  | 'NO_ELIGIBLE_SHOP_ITEMS'
  | 'NO_STITCHING_CHARGE'
  | 'SELLER_MIN_PRICE_FLOOR'
  | 'NOT_APPLICABLE';

export interface CreateAdminOfferDto {
  code: string;
  type: OfferType;
  value: number;
  value_kind?: 'percent' | 'flat';
  max_discount_paise?: Paise;
  min_order_paise?: Paise;
  valid_from: UtcIsoString;
  valid_to: UtcIsoString;
  usage_limit: number;
  per_customer_limit?: number;
  funded_by: OfferFundingParty;
  shop_id?: number;
  category_ids?: number[];
  is_automatic?: boolean;
  active?: boolean;
  min_item_price_paise?: Paise;
  description?: string;
}

export interface UpdateAdminOfferDto {
  value?: number;
  value_kind?: 'percent' | 'flat';
  max_discount_paise?: Paise;
  min_order_paise?: Paise;
  valid_from?: UtcIsoString;
  valid_to?: UtcIsoString;
  usage_limit?: number;
  per_customer_limit?: number;
  category_ids?: number[];
  is_automatic?: boolean;
  active?: boolean;
  min_item_price_paise?: Paise;
  description?: string;
}

export interface CreateSellerOfferDto {
  code: string;
  type: OfferType;
  value: number;
  value_kind?: 'percent' | 'flat';
  max_discount_paise?: Paise;
  min_order_paise?: Paise;
  valid_from: UtcIsoString;
  valid_to: UtcIsoString;
  usage_limit: number;
  per_customer_limit?: number;
  shop_id: number;
  category_ids?: number[];
  is_automatic?: boolean;
  active?: boolean;
  min_item_price_paise?: Paise;
  description?: string;
}

export interface OfferStatusDto {
  active: boolean;
}

export interface EvaluateLineItemInput {
  product_id: number;
  quantity: number;
}

export interface EvaluateOfferRequestDto {
  coupon_code?: string;
  items: EvaluateLineItemInput[];
  delivery_paise?: Paise;
  stitching_paise?: Paise;
}

export interface AppliedOfferView {
  coupon_id: number;
  code: string;
  type: OfferType;
  value: number;
  value_kind: 'percent' | 'flat';
  is_automatic: boolean;
  funded_by: OfferFundingParty;
  funded_shop_id: number | null;
  discount_paise: Paise;
  order_discount_paise: Paise;
  delivery_discount_paise: Paise;
  stitching_discount_paise: Paise;
  description: string | null;
}

export interface RejectedCouponView {
  code: string;
  reason: OfferRejectionReason;
  message: string;
}

export interface OfferEvaluationResult {
  subtotal_paise: Paise;
  delivery_paise: Paise;
  stitching_paise: Paise;
  discount_paise: Paise;
  order_discount_paise: Paise;
  delivery_discount_paise: Paise;
  stitching_discount_paise: Paise;
  final_delivery_paise: Paise;
  final_stitching_paise: Paise;
  final_payable_paise: Paise;
  funded_by: OfferFundingParty | null;
  funded_shop_id: number | null;
  applied_offer: AppliedOfferView | null;
  rejected_coupon: RejectedCouponView | null;
  evaluated_at: UtcIsoString;
}

export interface PublicOfferView {
  id: number;
  code: string;
  type: OfferType;
  value: number;
  value_kind: 'percent' | 'flat';
  max_discount_paise: Paise;
  min_order_paise: Paise;
  valid_from: UtcIsoString;
  valid_to: UtcIsoString;
  funded_by: OfferFundingParty;
  shop_id: number | null;
  category_ids: number[];
  is_automatic: boolean;
  description: string | null;
}

export const COUPON_CODE_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

export const createAdminOfferSchema: ValidationSchema = {
  code: { type: 'string', required: true, trim: true, pattern: COUPON_CODE_PATTERN },
  type: { type: 'string', required: true, enum: OFFER_TYPES },
  value: { type: 'integer', required: true, min: 0 },
  value_kind: { type: 'string', required: false, enum: VALUE_KINDS },
  max_discount_paise: { type: 'integer', required: false, min: 0 },
  min_order_paise: { type: 'integer', required: false, min: 0 },
  valid_from: { type: 'string', required: true, trim: true },
  valid_to: { type: 'string', required: true, trim: true },
  usage_limit: { type: 'integer', required: true, min: 1 },
  per_customer_limit: { type: 'integer', required: false, min: 1 },
  funded_by: { type: 'string', required: true, enum: FUNDING_PARTIES },
  shop_id: { type: 'integer', required: false, min: 1 },
  category_ids: { type: 'array', required: false, maxLength: 50 },
  is_automatic: { type: 'boolean', required: false },
  active: { type: 'boolean', required: false },
  min_item_price_paise: { type: 'integer', required: false, min: 0 },
  description: { type: 'string', required: false, trim: true, maxLength: 200 },
};

export const updateAdminOfferSchema: ValidationSchema = {
  value: { type: 'integer', required: false, min: 0 },
  value_kind: { type: 'string', required: false, enum: VALUE_KINDS },
  max_discount_paise: { type: 'integer', required: false, min: 0 },
  min_order_paise: { type: 'integer', required: false, min: 0 },
  valid_from: { type: 'string', required: false, trim: true },
  valid_to: { type: 'string', required: false, trim: true },
  usage_limit: { type: 'integer', required: false, min: 1 },
  per_customer_limit: { type: 'integer', required: false, min: 1 },
  category_ids: { type: 'array', required: false, maxLength: 50 },
  is_automatic: { type: 'boolean', required: false },
  active: { type: 'boolean', required: false },
  min_item_price_paise: { type: 'integer', required: false, min: 0 },
  description: { type: 'string', required: false, trim: true, maxLength: 200 },
};

export const createSellerOfferSchema: ValidationSchema = {
  code: { type: 'string', required: true, trim: true, pattern: COUPON_CODE_PATTERN },
  type: { type: 'string', required: true, enum: SELLER_ALLOWED_OFFER_TYPES },
  value: { type: 'integer', required: true, min: 0 },
  value_kind: { type: 'string', required: false, enum: VALUE_KINDS },
  max_discount_paise: { type: 'integer', required: false, min: 0 },
  min_order_paise: { type: 'integer', required: false, min: 0 },
  valid_from: { type: 'string', required: true, trim: true },
  valid_to: { type: 'string', required: true, trim: true },
  usage_limit: { type: 'integer', required: true, min: 1 },
  per_customer_limit: { type: 'integer', required: false, min: 1 },
  shop_id: { type: 'integer', required: true, min: 1 },
  category_ids: { type: 'array', required: false, maxLength: 50 },
  is_automatic: { type: 'boolean', required: false },
  active: { type: 'boolean', required: false },
  min_item_price_paise: { type: 'integer', required: false, min: 0 },
  description: { type: 'string', required: false, trim: true, maxLength: 200 },
};

export const offerStatusSchema: ValidationSchema = {
  active: { type: 'boolean', required: true },
};

export const evaluateOfferSchema: ValidationSchema = {
  coupon_code: { type: 'string', required: false, trim: true, maxLength: 64 },
  items: { type: 'array', required: true, minLength: 0, maxLength: 100 },
  delivery_paise: { type: 'integer', required: false, min: 0 },
  stitching_paise: { type: 'integer', required: false, min: 0 },
};
