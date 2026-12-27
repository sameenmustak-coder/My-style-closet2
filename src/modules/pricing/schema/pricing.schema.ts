import type { OfferFundingParty, OfferType, Paise } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';
import type { AppliedOfferView, RejectedCouponView } from '../../offers/schema/offer.schema.ts';

/**
 * Single source of truth for GST, delivery, and order settings (PRD §6.1, DB §1/§7/§9).
 * Runtime overrides live in the `settings` repository keyed by these exact names.
 */
export const PRICING_SETTING_KEYS = {
  gstThresholdPaise: 'tax.gst_threshold_paise',
  gstLowPercent: 'tax.gst_low_percent',
  gstHighPercent: 'tax.gst_high_percent',
  deliveryFeePaise: 'delivery.fee_paise',
  deliveryFreeAbovePaise: 'delivery.free_above_paise',
  codLimitPaise: 'orders.cod_limit_paise',
} as const;

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  gst_threshold_paise: 250_000, // ₹2,500 per piece (PRD §6.1)
  gst_low_percent: 5, // 5% up to ₹2,500 per piece
  gst_high_percent: 18, // 18% above ₹2,500 per piece
  delivery_fee_paise: 4_900, // ₹49.00 standard delivery fee
  delivery_free_above_paise: 99_900, // Free delivery at or above ₹999.00
  cod_limit_paise: 500_000, // ₹5,000.00 max COD limit
};

export interface PricingSettings {
  gst_threshold_paise: Paise;
  gst_low_percent: number;
  gst_high_percent: number;
  delivery_fee_paise: Paise;
  delivery_free_above_paise: Paise;
  cod_limit_paise: Paise;
}

export interface UpdatePricingSettingsDto {
  gst_threshold_paise?: Paise;
  gst_low_percent?: number;
  gst_high_percent?: number;
  delivery_fee_paise?: Paise;
  delivery_free_above_paise?: Paise;
  cod_limit_paise?: Paise;
}

export interface PriceLineInput {
  product_id: number;
  quantity: number;
}

export interface CalculatePriceRequestDto {
  items: PriceLineInput[];
  coupon_code?: string;
  stitching_paise?: Paise;
}

export interface CalculatedLineItem {
  product_id: number;
  shop_id: number;
  category_id: number;
  title: string;
  quantity: number;
  unit_price_paise: Paise;
  line_subtotal_paise: Paise;
  allocated_discount_paise: Paise;
  taxable_paise: Paise;
  gst_percent: number;
  tax_paise: Paise;
  line_total_with_tax_paise: Paise;
}

export interface PriceCalculationResult {
  items: CalculatedLineItem[];
  subtotal_paise: Paise;
  discount_paise: Paise;
  base_delivery_paise: Paise;
  delivery_discount_paise: Paise;
  delivery_paise: Paise;
  stitching_paise: Paise;
  stitching_discount_paise: Paise;
  final_stitching_paise: Paise;
  tax_paise: Paise;
  total_paise: Paise;
  cod_allowed: boolean;
  applied_offer: AppliedOfferView | null;
  rejected_coupon: RejectedCouponView | null;
  funded_by: OfferFundingParty | null;
  funded_shop_id: number | null;
  offer_type: OfferType | null;
  rates: PricingSettings;
}

/**
 * Pure GST slab resolver (PRD §6.1): low rate up to threshold per piece, high rate strictly above.
 */
export function resolveGstPercentForUnitPrice(
  unitPricePaise: Paise,
  settings: Pick<
    PricingSettings,
    'gst_threshold_paise' | 'gst_low_percent' | 'gst_high_percent'
  > = DEFAULT_PRICING_SETTINGS,
): number {
  return unitPricePaise <= settings.gst_threshold_paise
    ? settings.gst_low_percent
    : settings.gst_high_percent;
}

export const calculatePriceSchema: ValidationSchema = {
  items: { type: 'array', required: true, minLength: 0, maxLength: 100 },
  coupon_code: { type: 'string', required: false, trim: true, maxLength: 64 },
  stitching_paise: { type: 'integer', required: false, min: 0 },
};

export const updatePricingSettingsSchema: ValidationSchema = {
  gst_threshold_paise: { type: 'integer', required: false, min: 0 },
  gst_low_percent: { type: 'integer', required: false, min: 0, max: 100 },
  gst_high_percent: { type: 'integer', required: false, min: 0, max: 100 },
  delivery_fee_paise: { type: 'integer', required: false, min: 0 },
  delivery_free_above_paise: { type: 'integer', required: false, min: 0 },
  cod_limit_paise: { type: 'integer', required: false, min: 0 },
};
