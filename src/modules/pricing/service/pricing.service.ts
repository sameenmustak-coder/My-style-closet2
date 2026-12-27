import { NotFoundError, ValidationError } from '../../../shared/index.ts';
import type { OfferService } from '../../offers/service/offer.service.ts';
import type { PricingRepositories } from '../repository/pricing.repository.ts';
import {
  type CalculatedLineItem,
  type CalculatePriceRequestDto,
  DEFAULT_PRICING_SETTINGS,
  PRICING_SETTING_KEYS,
  type PriceCalculationResult,
  type PriceLineInput,
  type PricingSettings,
  resolveGstPercentForUnitPrice,
  type UpdatePricingSettingsDto,
} from '../schema/pricing.schema.ts';

function parseNonNegativeIntSetting(raw: string | undefined, fallback: number): number {
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

function parsePercentSetting(raw: string | undefined, fallback: number): number {
  const value = parseNonNegativeIntSetting(raw, fallback);
  return value <= 100 ? value : fallback;
}

/**
 * Distributes an integer total discount across line items proportionally without
 * losing or inventing any paise (sum of allocations === totalDiscountPaise).
 */
function allocateDiscountAcrossLines(
  lineSubtotals: number[],
  totalDiscountPaise: number,
): number[] {
  const count = lineSubtotals.length;
  const allocated = new Array<number>(count).fill(0);
  if (count === 0 || totalDiscountPaise <= 0) {
    return allocated;
  }

  const grandSubtotal = lineSubtotals.reduce((sum, val) => sum + val, 0);
  if (grandSubtotal <= 0) {
    return allocated;
  }

  const cappedTotal = Math.min(totalDiscountPaise, grandSubtotal);
  let assigned = 0;
  const remainders: Array<{ index: number; remainder: number }> = [];

  for (let i = 0; i < count; i++) {
    const subtotal = lineSubtotals[i] ?? 0;
    const exactNumerator = cappedTotal * subtotal;
    const share = Math.min(subtotal, Math.floor(exactNumerator / grandSubtotal));
    allocated[i] = share;
    assigned += share;
    remainders.push({ index: i, remainder: exactNumerator % grandSubtotal });
  }

  let left = cappedTotal - assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const entry of remainders) {
    if (left <= 0) {
      break;
    }
    const maxExtra = (lineSubtotals[entry.index] ?? 0) - (allocated[entry.index] ?? 0);
    if (maxExtra > 0) {
      const add = Math.min(left, maxExtra);
      allocated[entry.index] = (allocated[entry.index] ?? 0) + add;
      left -= add;
    }
  }

  return allocated;
}

export interface PricingServiceOptions {
  repos: PricingRepositories;
  offerService: OfferService;
}

export class PricingService {
  private readonly repos: PricingRepositories;
  private readonly offerService: OfferService;

  constructor(options: PricingServiceOptions) {
    this.repos = options.repos;
    this.offerService = options.offerService;
  }

  async getSettings(): Promise<PricingSettings> {
    const [gstThreshold, gstLow, gstHigh, deliveryFee, deliveryFreeAbove, codLimit] =
      await Promise.all([
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.gstThresholdPaise),
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.gstLowPercent),
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.gstHighPercent),
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.deliveryFeePaise),
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.deliveryFreeAbovePaise),
        this.repos.settings.findByKey(PRICING_SETTING_KEYS.codLimitPaise),
      ]);

    return {
      gst_threshold_paise: parseNonNegativeIntSetting(
        gstThreshold?.value,
        DEFAULT_PRICING_SETTINGS.gst_threshold_paise,
      ),
      gst_low_percent: parsePercentSetting(gstLow?.value, DEFAULT_PRICING_SETTINGS.gst_low_percent),
      gst_high_percent: parsePercentSetting(
        gstHigh?.value,
        DEFAULT_PRICING_SETTINGS.gst_high_percent,
      ),
      delivery_fee_paise: parseNonNegativeIntSetting(
        deliveryFee?.value,
        DEFAULT_PRICING_SETTINGS.delivery_fee_paise,
      ),
      delivery_free_above_paise: parseNonNegativeIntSetting(
        deliveryFreeAbove?.value,
        DEFAULT_PRICING_SETTINGS.delivery_free_above_paise,
      ),
      cod_limit_paise: parseNonNegativeIntSetting(
        codLimit?.value,
        DEFAULT_PRICING_SETTINGS.cod_limit_paise,
      ),
    };
  }

  async getDefaultCommissionPercent(): Promise<number> {
    const setting = await this.repos.settings.findByKey('default_commission_percent');
    if (!setting) {
      return 0;
    }
    const parsed = Number(setting.value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      return 0;
    }
    return parsed;
  }

  private async upsertSetting(key: string, value: number, adminUserId: number): Promise<void> {
    const serialized = String(value);
    const existing = await this.repos.settings.findByKey(key);
    const saved = existing
      ? await this.repos.settings.update(existing.id, { value: serialized })
      : await this.repos.settings.create({ key, value: serialized });

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'pricing_setting_updated',
      entity: 'settings',
      entity_id: saved?.id ?? 0,
    });
  }

  async updateSettings(
    adminUserId: number,
    dto: UpdatePricingSettingsDto,
  ): Promise<PricingSettings> {
    const updates: Array<[string, number]> = [];
    if (dto.gst_threshold_paise !== undefined) {
      updates.push([PRICING_SETTING_KEYS.gstThresholdPaise, dto.gst_threshold_paise]);
    }
    if (dto.gst_low_percent !== undefined) {
      updates.push([PRICING_SETTING_KEYS.gstLowPercent, dto.gst_low_percent]);
    }
    if (dto.gst_high_percent !== undefined) {
      updates.push([PRICING_SETTING_KEYS.gstHighPercent, dto.gst_high_percent]);
    }
    if (dto.delivery_fee_paise !== undefined) {
      updates.push([PRICING_SETTING_KEYS.deliveryFeePaise, dto.delivery_fee_paise]);
    }
    if (dto.delivery_free_above_paise !== undefined) {
      updates.push([PRICING_SETTING_KEYS.deliveryFreeAbovePaise, dto.delivery_free_above_paise]);
    }
    if (dto.cod_limit_paise !== undefined) {
      updates.push([PRICING_SETTING_KEYS.codLimitPaise, dto.cod_limit_paise]);
    }

    if (updates.length === 0) {
      throw new ValidationError('At least one pricing setting field is required');
    }

    for (const [key, val] of updates) {
      await this.upsertSetting(key, val, adminUserId);
    }

    return this.getSettings();
  }

  private async resolveLines(rawItems: PriceLineInput[]) {
    const resolved: Array<{
      product_id: number;
      shop_id: number;
      category_id: number;
      title: string;
      quantity: number;
      unit_price_paise: number;
      line_subtotal_paise: number;
    }> = [];

    for (const item of rawItems) {
      if (
        !item ||
        typeof item !== 'object' ||
        !Number.isInteger(item.product_id) ||
        item.product_id <= 0 ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        throw new ValidationError('Invalid line item', [
          {
            field: 'items',
            message: 'Each item requires positive integer product_id and quantity',
          },
        ]);
      }

      const product = await this.repos.products.findById(item.product_id);
      if (!product || product.status !== 'active') {
        throw new NotFoundError(`Product ${item.product_id} not found`);
      }

      resolved.push({
        product_id: product.id,
        shop_id: product.shop_id,
        category_id: product.category_id,
        title: product.title,
        quantity: item.quantity,
        unit_price_paise: product.price_paise,
        line_subtotal_paise: product.price_paise * item.quantity,
      });
    }

    return resolved;
  }

  async calculate(
    userId: number,
    input: CalculatePriceRequestDto,
  ): Promise<PriceCalculationResult> {
    const rates = await this.getSettings();
    const lines = await this.resolveLines(input.items);
    const subtotalPaise = lines.reduce((sum, l) => sum + l.line_subtotal_paise, 0);
    const stitchingPaise = input.stitching_paise ?? 0;

    let baseDeliveryPaise = 0;
    if (subtotalPaise > 0) {
      baseDeliveryPaise =
        rates.delivery_free_above_paise > 0 && subtotalPaise >= rates.delivery_free_above_paise
          ? 0
          : rates.delivery_fee_paise;
    }

    const offerEval = await this.offerService.evaluateOffer(userId, {
      ...(input.coupon_code !== undefined ? { coupon_code: input.coupon_code } : {}),
      items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
      delivery_paise: baseDeliveryPaise,
      stitching_paise: stitchingPaise,
    });

    const discountPaise = offerEval.order_discount_paise;
    const deliveryDiscountPaise = offerEval.delivery_discount_paise;
    const deliveryPaise = Math.max(0, baseDeliveryPaise - deliveryDiscountPaise);
    const stitchingDiscountPaise = offerEval.stitching_discount_paise;
    const finalStitchingPaise = Math.max(0, stitchingPaise - stitchingDiscountPaise);

    const discountEligibleSubtotals =
      offerEval.funded_by === 'seller' && offerEval.funded_shop_id != null
        ? lines.map((l) => (l.shop_id === offerEval.funded_shop_id ? l.line_subtotal_paise : 0))
        : lines.map((l) => l.line_subtotal_paise);

    const allocations = allocateDiscountAcrossLines(discountEligibleSubtotals, discountPaise);

    const calculatedItems: CalculatedLineItem[] = lines.map((line, index) => {
      const allocatedDiscount = allocations[index] ?? 0;
      const taxablePaise = Math.max(0, line.line_subtotal_paise - allocatedDiscount);
      const gstPercent = resolveGstPercentForUnitPrice(line.unit_price_paise, rates);
      const taxPaise = Math.round((taxablePaise * gstPercent) / 100);
      return {
        product_id: line.product_id,
        shop_id: line.shop_id,
        category_id: line.category_id,
        title: line.title,
        quantity: line.quantity,
        unit_price_paise: line.unit_price_paise,
        line_subtotal_paise: line.line_subtotal_paise,
        allocated_discount_paise: allocatedDiscount,
        taxable_paise: taxablePaise,
        gst_percent: gstPercent,
        tax_paise: taxPaise,
        line_total_with_tax_paise: taxablePaise + taxPaise,
      };
    });

    const taxPaise = calculatedItems.reduce((sum, item) => sum + item.tax_paise, 0);
    // DB §10 business rule 5: item sums minus discount plus delivery plus tax (+ net stitching if any).
    const totalPaise =
      subtotalPaise - discountPaise + deliveryPaise + taxPaise + finalStitchingPaise;

    return {
      items: calculatedItems,
      subtotal_paise: subtotalPaise,
      discount_paise: discountPaise,
      base_delivery_paise: baseDeliveryPaise,
      delivery_discount_paise: deliveryDiscountPaise,
      delivery_paise: deliveryPaise,
      stitching_paise: stitchingPaise,
      stitching_discount_paise: stitchingDiscountPaise,
      final_stitching_paise: finalStitchingPaise,
      tax_paise: taxPaise,
      total_paise: totalPaise,
      cod_allowed: totalPaise <= rates.cod_limit_paise,
      applied_offer: offerEval.applied_offer,
      rejected_coupon: offerEval.rejected_coupon,
      funded_by: offerEval.funded_by,
      funded_shop_id: offerEval.funded_shop_id,
      offer_type: offerEval.applied_offer?.type ?? null,
      rates,
    };
  }
}
