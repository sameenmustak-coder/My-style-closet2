import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type OfferType,
  ValidationError,
} from '../../../shared/index.ts';
import type { Coupon, CouponRedemption } from '../../../shared/repository/entities.ts';
import type { OfferRepositories } from '../repository/offer.repository.ts';
import {
  type AppliedOfferView,
  type CreateAdminOfferDto,
  type CreateSellerOfferDto,
  type EvaluateLineItemInput,
  type EvaluateOfferRequestDto,
  type OfferEvaluationResult,
  type OfferRejectionReason,
  type PublicOfferView,
  SELLER_ALLOWED_OFFER_TYPES,
  type UpdateAdminOfferDto,
} from '../schema/offer.schema.ts';

interface ResolvedLineItem {
  product_id: number;
  shop_id: number;
  category_id: number;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
}

function resolveValueKind(coupon: Pick<Coupon, 'type' | 'value_kind'>): 'percent' | 'flat' {
  if (coupon.value_kind) {
    return coupon.value_kind;
  }
  if (coupon.type === 'flat') {
    return 'flat';
  }
  return 'percent';
}

function assertValidUtcDate(raw: string, field: string): Date {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`Invalid ${field}`, [
      { field, message: `${field} must be a valid UTC ISO date string` },
    ]);
  }
  return parsed;
}

function validateCategoryIds(raw?: number[]): number[] | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const seen = new Set<number>();
  for (const id of raw) {
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError('Invalid category_ids', [
        { field: 'category_ids', message: 'Every category ID must be a positive integer' },
      ]);
    }
    seen.add(id);
  }
  return Array.from(seen);
}

function assertValidValue(type: OfferType, valueKind: 'percent' | 'flat', value: number): void {
  if (type === 'free_delivery') {
    if (value < 0) {
      throw new ValidationError('Invalid discount value', [
        { field: 'value', message: 'value must be 0 or greater for free delivery offers' },
      ]);
    }
    return;
  }
  if (value <= 0) {
    throw new ValidationError('Invalid discount value', [
      { field: 'value', message: 'value must be a positive integer' },
    ]);
  }
  if (valueKind === 'percent' && value > 100) {
    throw new ValidationError('Invalid percentage discount', [
      { field: 'value', message: 'Percentage discount cannot exceed 100%' },
    ]);
  }
}

function toPublicView(coupon: Coupon): PublicOfferView {
  return {
    id: coupon.id,
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    value_kind: resolveValueKind(coupon),
    max_discount_paise: coupon.max_discount_paise,
    min_order_paise: coupon.min_order_paise,
    valid_from: coupon.valid_from,
    valid_to: coupon.valid_to,
    funded_by: coupon.funded_by,
    shop_id: coupon.shop_id ?? null,
    category_ids: coupon.category_ids ?? [],
    is_automatic: coupon.is_automatic ?? false,
    description: coupon.description ?? null,
  };
}

function rejectResult(
  reason: OfferRejectionReason,
  message: string,
): { ok: false; reason: OfferRejectionReason; message: string } {
  return { ok: false, reason, message };
}

export interface OfferServiceOptions {
  repos: OfferRepositories;
  now?: () => Date;
}

export class OfferService {
  private readonly repos: OfferRepositories;
  private readonly now: () => Date;

  constructor(options: OfferServiceOptions) {
    this.repos = options.repos;
    this.now = options.now ?? (() => new Date());
  }

  private async validateShopExists(shopId: number): Promise<void> {
    const shop = await this.repos.shops.findById(shopId);
    if (!shop) {
      throw new NotFoundError('Shop not found');
    }
  }

  private async validateCategoriesExist(categoryIds?: number[]): Promise<void> {
    if (!categoryIds || categoryIds.length === 0) {
      return;
    }
    for (const catId of categoryIds) {
      const cat = await this.repos.categories.findById(catId);
      if (!cat) {
        throw new NotFoundError(`Category ${catId} not found`);
      }
    }
  }

  async createAdminOffer(adminUserId: number, dto: CreateAdminOfferDto): Promise<Coupon> {
    const fromDate = assertValidUtcDate(dto.valid_from, 'valid_from');
    const toDate = assertValidUtcDate(dto.valid_to, 'valid_to');
    if (toDate.getTime() <= fromDate.getTime()) {
      throw new ValidationError('Invalid validity dates', [
        { field: 'valid_to', message: 'valid_to must be after valid_from' },
      ]);
    }

    const valueKind = dto.value_kind ?? (dto.type === 'flat' ? 'flat' : 'percent');
    assertValidValue(dto.type, valueKind, dto.value);

    const categoryIds = validateCategoryIds(dto.category_ids);
    await this.validateCategoriesExist(categoryIds);

    if (dto.funded_by === 'seller' && !dto.shop_id) {
      throw new ValidationError('shop_id is required for seller-funded offers', [
        { field: 'shop_id', message: 'Specify the shop funding this offer' },
      ]);
    }
    if (dto.shop_id !== undefined) {
      await this.validateShopExists(dto.shop_id);
    }

    const created = await this.repos.coupons.create({
      code: dto.code.trim().toUpperCase(),
      type: dto.type,
      value: dto.value,
      value_kind: valueKind,
      max_discount_paise: dto.max_discount_paise ?? 0,
      min_order_paise: dto.min_order_paise ?? 0,
      valid_from: fromDate.toISOString(),
      valid_to: toDate.toISOString(),
      usage_limit: dto.usage_limit,
      per_customer_limit: dto.per_customer_limit ?? (dto.type === 'first_order' ? 1 : null),
      funded_by: dto.funded_by,
      shop_id: dto.shop_id ?? null,
      category_ids: categoryIds ?? [],
      is_automatic: dto.is_automatic ?? false,
      active: dto.active ?? true,
      min_item_price_paise: dto.min_item_price_paise ?? null,
      description: dto.description,
    });

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'coupon_created',
      entity: 'coupons',
      entity_id: created.id,
    });

    return created;
  }

  async updateAdminOffer(
    adminUserId: number,
    id: number,
    dto: UpdateAdminOfferDto,
  ): Promise<Coupon> {
    const existing = await this.repos.coupons.findById(id);
    if (!existing) {
      throw new NotFoundError('Coupon not found');
    }

    const nextFrom = dto.valid_from
      ? assertValidUtcDate(dto.valid_from, 'valid_from')
      : new Date(existing.valid_from);
    const nextTo = dto.valid_to
      ? assertValidUtcDate(dto.valid_to, 'valid_to')
      : new Date(existing.valid_to);
    if (nextTo.getTime() <= nextFrom.getTime()) {
      throw new ValidationError('Invalid validity dates', [
        { field: 'valid_to', message: 'valid_to must be after valid_from' },
      ]);
    }

    const nextValueKind = dto.value_kind ?? resolveValueKind(existing);
    const nextValue = dto.value ?? existing.value;
    assertValidValue(existing.type, nextValueKind, nextValue);

    const categoryIds = validateCategoryIds(dto.category_ids);
    await this.validateCategoriesExist(categoryIds);

    const updated = await this.repos.coupons.update(id, {
      ...(dto.value !== undefined ? { value: dto.value } : {}),
      ...(dto.value_kind !== undefined ? { value_kind: dto.value_kind } : {}),
      ...(dto.max_discount_paise !== undefined
        ? { max_discount_paise: dto.max_discount_paise }
        : {}),
      ...(dto.min_order_paise !== undefined ? { min_order_paise: dto.min_order_paise } : {}),
      ...(dto.valid_from !== undefined ? { valid_from: nextFrom.toISOString() } : {}),
      ...(dto.valid_to !== undefined ? { valid_to: nextTo.toISOString() } : {}),
      ...(dto.usage_limit !== undefined ? { usage_limit: dto.usage_limit } : {}),
      ...(dto.per_customer_limit !== undefined
        ? { per_customer_limit: dto.per_customer_limit }
        : {}),
      ...(categoryIds !== undefined ? { category_ids: categoryIds } : {}),
      ...(dto.is_automatic !== undefined ? { is_automatic: dto.is_automatic } : {}),
      ...(dto.active !== undefined ? { active: dto.active } : {}),
      ...(dto.min_item_price_paise !== undefined
        ? { min_item_price_paise: dto.min_item_price_paise }
        : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
    });

    if (!updated) {
      throw new NotFoundError('Coupon not found');
    }

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'coupon_updated',
      entity: 'coupons',
      entity_id: updated.id,
    });

    return updated;
  }

  async setAdminOfferActive(adminUserId: number, id: number, active: boolean): Promise<Coupon> {
    const updated = await this.repos.coupons.update(id, { active });
    if (!updated) {
      throw new NotFoundError('Coupon not found');
    }
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: active ? 'coupon_activated' : 'coupon_paused',
      entity: 'coupons',
      entity_id: updated.id,
    });
    return updated;
  }

  async listAdminOffers(): Promise<Coupon[]> {
    const all = await this.repos.coupons.findAll();
    return [...all].sort((a, b) => b.id - a.id);
  }

  private async getApprovedSellerShopIds(userId: number): Promise<number[]> {
    const sellers = await this.repos.sellers.findWhere((s) => s.user_id === userId);
    const seller = sellers[0];
    if (!seller || seller.status !== 'approved') {
      throw new ForbiddenError('Approved seller account required to manage shop offers');
    }
    const shops = await this.repos.shops.findWhere((sh) => sh.seller_id === seller.id);
    return shops.map((sh) => sh.id);
  }

  async createSellerOffer(userId: number, dto: CreateSellerOfferDto): Promise<Coupon> {
    if (!SELLER_ALLOWED_OFFER_TYPES.includes(dto.type)) {
      throw new ForbiddenError('Sellers can create percent, flat, or seasonal shop offers only');
    }
    const ownedShopIds = await this.getApprovedSellerShopIds(userId);
    if (!ownedShopIds.includes(dto.shop_id)) {
      throw new NotFoundError('Shop not found');
    }

    const fromDate = assertValidUtcDate(dto.valid_from, 'valid_from');
    const toDate = assertValidUtcDate(dto.valid_to, 'valid_to');
    if (toDate.getTime() <= fromDate.getTime()) {
      throw new ValidationError('Invalid validity dates', [
        { field: 'valid_to', message: 'valid_to must be after valid_from' },
      ]);
    }

    const valueKind = dto.value_kind ?? (dto.type === 'flat' ? 'flat' : 'percent');
    assertValidValue(dto.type, valueKind, dto.value);

    const categoryIds = validateCategoryIds(dto.category_ids);
    await this.validateCategoriesExist(categoryIds);

    return this.repos.coupons.create({
      code: dto.code.trim().toUpperCase(),
      type: dto.type,
      value: dto.value,
      value_kind: valueKind,
      max_discount_paise: dto.max_discount_paise ?? 0,
      min_order_paise: dto.min_order_paise ?? 0,
      valid_from: fromDate.toISOString(),
      valid_to: toDate.toISOString(),
      usage_limit: dto.usage_limit,
      per_customer_limit: dto.per_customer_limit ?? null,
      funded_by: 'seller',
      shop_id: dto.shop_id,
      category_ids: categoryIds ?? [],
      is_automatic: dto.is_automatic ?? false,
      active: dto.active ?? true,
      min_item_price_paise: dto.min_item_price_paise ?? null,
      description: dto.description,
    });
  }

  async listSellerOffers(userId: number): Promise<Coupon[]> {
    const ownedShopIds = await this.getApprovedSellerShopIds(userId);
    const matches = await this.repos.coupons.findWhere(
      (c) => c.funded_by === 'seller' && c.shop_id != null && ownedShopIds.includes(c.shop_id),
    );
    return matches.sort((a, b) => b.id - a.id);
  }

  async setSellerOfferActive(userId: number, id: number, active: boolean): Promise<Coupon> {
    const ownedShopIds = await this.getApprovedSellerShopIds(userId);
    const coupon = await this.repos.coupons.findById(id);
    if (
      !coupon ||
      coupon.funded_by !== 'seller' ||
      coupon.shop_id == null ||
      !ownedShopIds.includes(coupon.shop_id)
    ) {
      throw new NotFoundError('Offer not found');
    }
    const updated = await this.repos.coupons.update(id, { active });
    if (!updated) {
      throw new NotFoundError('Offer not found');
    }
    return updated;
  }

  async listActivePublicOffers(): Promise<PublicOfferView[]> {
    const nowMs = this.now().getTime();
    const all = await this.repos.coupons.findAll();
    return all
      .filter((c) => {
        if (c.active === false) return false;
        const from = new Date(c.valid_from).getTime();
        const to = new Date(c.valid_to).getTime();
        return nowMs >= from && nowMs <= to;
      })
      .sort((a, b) => a.id - b.id)
      .map(toPublicView);
  }

  private async resolveLineItems(rawItems: EvaluateLineItemInput[]): Promise<ResolvedLineItem[]> {
    const resolved: ResolvedLineItem[] = [];
    for (const raw of rawItems) {
      if (
        !raw ||
        typeof raw !== 'object' ||
        !Number.isInteger(raw.product_id) ||
        raw.product_id <= 0 ||
        !Number.isInteger(raw.quantity) ||
        raw.quantity <= 0
      ) {
        throw new ValidationError('Invalid line item', [
          {
            field: 'items',
            message: 'Each item requires positive integer product_id and quantity',
          },
        ]);
      }
      const product = await this.repos.products.findById(raw.product_id);
      if (!product || product.status !== 'active') {
        throw new NotFoundError(`Product ${raw.product_id} not found`);
      }
      resolved.push({
        product_id: product.id,
        shop_id: product.shop_id,
        category_id: product.category_id,
        quantity: raw.quantity,
        unit_price_paise: product.price_paise,
        line_total_paise: product.price_paise * raw.quantity,
      });
    }
    return resolved;
  }

  private async checkSingleCoupon(options: {
    coupon: Coupon;
    userId: number;
    items: ResolvedLineItem[];
    subtotalPaise: number;
    deliveryPaise: number;
    stitchingPaise: number;
    nowMs: number;
  }): Promise<
    | { ok: true; applied: AppliedOfferView }
    | { ok: false; reason: OfferRejectionReason; message: string }
  > {
    const { coupon, userId, items, subtotalPaise, deliveryPaise, stitchingPaise, nowMs } = options;

    if (coupon.active === false) {
      return rejectResult('COUPON_PAUSED', 'This offer is currently paused.');
    }

    const validFromMs = new Date(coupon.valid_from).getTime();
    const validToMs = new Date(coupon.valid_to).getTime();
    if (nowMs < validFromMs) {
      return rejectResult('COUPON_NOT_STARTED', 'This offer is not active yet.');
    }
    if (nowMs > validToMs) {
      return rejectResult('COUPON_EXPIRED', 'This offer has expired.');
    }

    const [globalRedemptions, customerRedemptions] = await Promise.all([
      this.repos.coupon_redemptions.findByCouponId(coupon.id),
      this.repos.coupon_redemptions.findByCouponAndUser(coupon.id, userId),
    ]);

    if (globalRedemptions.length >= coupon.usage_limit) {
      return rejectResult('USAGE_LIMIT_REACHED', 'This offer has reached its usage limit.');
    }

    const perCustomerLimit =
      coupon.per_customer_limit ?? (coupon.type === 'first_order' ? 1 : null);
    if (perCustomerLimit !== null && customerRedemptions.length >= perCustomerLimit) {
      return rejectResult(
        'CUSTOMER_USAGE_LIMIT_REACHED',
        'You have already used this offer the maximum number of times.',
      );
    }

    if (coupon.type === 'first_order') {
      const priorOrders = await this.repos.orders.findWhere(
        (o) => o.user_id === userId && o.status !== 'CANCELLED',
      );
      if (priorOrders.length > 0) {
        return rejectResult('NOT_FIRST_ORDER', 'This offer is valid on your first order only.');
      }
    }

    const totalForMinOrder = subtotalPaise + stitchingPaise;
    if (coupon.min_order_paise > 0 && totalForMinOrder < coupon.min_order_paise) {
      return rejectResult(
        'MIN_ORDER_NOT_MET',
        `Minimum order value of ₹${(coupon.min_order_paise / 100).toFixed(2)} not met.`,
      );
    }

    const valueKind = resolveValueKind(coupon);

    if (coupon.type === 'free_delivery') {
      if (deliveryPaise <= 0) {
        return rejectResult('NOT_APPLICABLE', 'No delivery fee applies to this order.');
      }
      const deliveryDiscount =
        coupon.max_discount_paise > 0
          ? Math.min(deliveryPaise, coupon.max_discount_paise)
          : deliveryPaise;
      return {
        ok: true,
        applied: {
          coupon_id: coupon.id,
          code: coupon.code,
          type: coupon.type,
          value: coupon.value,
          value_kind: valueKind,
          is_automatic: coupon.is_automatic ?? false,
          funded_by: coupon.funded_by,
          funded_shop_id: coupon.shop_id ?? null,
          discount_paise: deliveryDiscount,
          order_discount_paise: 0,
          delivery_discount_paise: deliveryDiscount,
          stitching_discount_paise: 0,
          description: coupon.description ?? null,
        },
      };
    }

    if (coupon.type === 'stitching') {
      if (stitchingPaise <= 0) {
        return rejectResult(
          'NO_STITCHING_CHARGE',
          'Add a custom stitching service to apply this offer.',
        );
      }
      let rawDiscount =
        valueKind === 'percent' ? Math.floor((stitchingPaise * coupon.value) / 100) : coupon.value;
      if (coupon.max_discount_paise > 0) {
        rawDiscount = Math.min(rawDiscount, coupon.max_discount_paise);
      }
      rawDiscount = Math.min(rawDiscount, stitchingPaise);
      if (rawDiscount <= 0) {
        return rejectResult('NOT_APPLICABLE', 'No discount applies to this stitching charge.');
      }
      return {
        ok: true,
        applied: {
          coupon_id: coupon.id,
          code: coupon.code,
          type: coupon.type,
          value: coupon.value,
          value_kind: valueKind,
          is_automatic: coupon.is_automatic ?? false,
          funded_by: coupon.funded_by,
          funded_shop_id: coupon.shop_id ?? null,
          discount_paise: rawDiscount,
          order_discount_paise: 0,
          delivery_discount_paise: 0,
          stitching_discount_paise: rawDiscount,
          description: coupon.description ?? null,
        },
      };
    }

    // Order-level item discount (percent, flat, first_order, seasonal)
    let eligibleItems = items;

    if (coupon.funded_by === 'seller' && coupon.shop_id != null) {
      eligibleItems = eligibleItems.filter((item) => item.shop_id === coupon.shop_id);
      if (eligibleItems.length === 0) {
        return rejectResult(
          'NO_ELIGIBLE_SHOP_ITEMS',
          'This offer applies only to items from the funding shop.',
        );
      }
    }

    if (coupon.category_ids && coupon.category_ids.length > 0) {
      const catSet = new Set(coupon.category_ids);
      eligibleItems = eligibleItems.filter((item) => catSet.has(item.category_id));
      if (eligibleItems.length === 0) {
        return rejectResult(
          'NO_ELIGIBLE_CATEGORY_ITEMS',
          'None of the items in your bag are eligible for this seasonal offer.',
        );
      }
    }

    const eligibleSubtotal = eligibleItems.reduce((sum, item) => sum + item.line_total_paise, 0);
    if (eligibleSubtotal <= 0) {
      return rejectResult('NOT_APPLICABLE', 'No eligible items found for this offer.');
    }

    let orderDiscount =
      valueKind === 'percent' ? Math.floor((eligibleSubtotal * coupon.value) / 100) : coupon.value;

    if (coupon.max_discount_paise > 0) {
      orderDiscount = Math.min(orderDiscount, coupon.max_discount_paise);
    }

    orderDiscount = Math.min(orderDiscount, eligibleSubtotal);

    // PRD §6.3: discounts never reduce price below seller's minimum price.
    if (coupon.min_item_price_paise != null && coupon.min_item_price_paise > 0) {
      const floorTotal = eligibleItems.reduce(
        (sum, item) => sum + coupon.min_item_price_paise! * item.quantity,
        0,
      );
      const maxAllowed = Math.max(0, eligibleSubtotal - floorTotal);
      if (maxAllowed <= 0) {
        return rejectResult(
          'SELLER_MIN_PRICE_FLOOR',
          'Discount cannot reduce eligible item prices below the minimum price.',
        );
      }
      orderDiscount = Math.min(orderDiscount, maxAllowed);
    }

    if (orderDiscount <= 0) {
      return rejectResult(
        'NOT_APPLICABLE',
        'This offer does not produce a discount on this order.',
      );
    }

    return {
      ok: true,
      applied: {
        coupon_id: coupon.id,
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        value_kind: valueKind,
        is_automatic: coupon.is_automatic ?? false,
        funded_by: coupon.funded_by,
        funded_shop_id: coupon.shop_id ?? null,
        discount_paise: orderDiscount,
        order_discount_paise: orderDiscount,
        delivery_discount_paise: 0,
        stitching_discount_paise: 0,
        description: coupon.description ?? null,
      },
    };
  }

  /**
   * Evaluates offers following PRD Diagram 6.2 strictly with exact integer paise math.
   */
  async evaluateOffer(
    userId: number,
    input: EvaluateOfferRequestDto,
  ): Promise<OfferEvaluationResult> {
    const nowDate = this.now();
    const nowMs = nowDate.getTime();
    const items = await this.resolveLineItems(input.items);
    const subtotalPaise = items.reduce((sum, item) => sum + item.line_total_paise, 0);
    const deliveryPaise = input.delivery_paise ?? 0;
    const stitchingPaise = input.stitching_paise ?? 0;
    const trimmedCode = input.coupon_code?.trim().toUpperCase() ?? '';

    let appliedOffer: AppliedOfferView | null = null;
    let rejectedCoupon: OfferEvaluationResult['rejected_coupon'] = null;

    if (trimmedCode.length > 0) {
      const coupon = await this.repos.coupons.findByCode(trimmedCode);
      if (!coupon) {
        rejectedCoupon = {
          code: trimmedCode,
          reason: 'COUPON_NOT_FOUND',
          message: 'Coupon code not found.',
        };
      } else {
        const result = await this.checkSingleCoupon({
          coupon,
          userId,
          items,
          subtotalPaise,
          deliveryPaise,
          stitchingPaise,
          nowMs,
        });
        if (result.ok) {
          appliedOffer = result.applied;
        } else {
          rejectedCoupon = {
            code: trimmedCode,
            reason: result.reason,
            message: result.message,
          };
        }
      }
    } else {
      // No coupon entered -> evaluate automatic offers (PRD Diagram 6.2).
      const candidates = await this.repos.coupons.findWhere(
        (c) => c.is_automatic === true && c.active !== false,
      );
      candidates.sort((a, b) => a.id - b.id);

      let best: AppliedOfferView | null = null;
      for (const candidate of candidates) {
        const check = await this.checkSingleCoupon({
          coupon: candidate,
          userId,
          items,
          subtotalPaise,
          deliveryPaise,
          stitchingPaise,
          nowMs,
        });
        if (check.ok && (!best || check.applied.discount_paise > best.discount_paise)) {
          best = check.applied;
        }
      }
      appliedOffer = best;
    }

    const orderDiscount = appliedOffer?.order_discount_paise ?? 0;
    const deliveryDiscount = appliedOffer?.delivery_discount_paise ?? 0;
    const stitchingDiscount = appliedOffer?.stitching_discount_paise ?? 0;
    const totalDiscount = appliedOffer?.discount_paise ?? 0;
    const finalDelivery = Math.max(0, deliveryPaise - deliveryDiscount);
    const finalStitching = Math.max(0, stitchingPaise - stitchingDiscount);
    const finalPayable =
      Math.max(0, subtotalPaise - orderDiscount) + finalDelivery + finalStitching;

    return {
      subtotal_paise: subtotalPaise,
      delivery_paise: deliveryPaise,
      stitching_paise: stitchingPaise,
      discount_paise: totalDiscount,
      order_discount_paise: orderDiscount,
      delivery_discount_paise: deliveryDiscount,
      stitching_discount_paise: stitchingDiscount,
      final_delivery_paise: finalDelivery,
      final_stitching_paise: finalStitching,
      final_payable_paise: finalPayable,
      funded_by: appliedOffer?.funded_by ?? null,
      funded_shop_id: appliedOffer?.funded_shop_id ?? null,
      applied_offer: appliedOffer,
      rejected_coupon: rejectedCoupon,
      evaluated_at: nowDate.toISOString(),
    };
  }

  /**
   * Records a single coupon redemption against an order, enforcing one coupon per order
   * and global / per-customer limits. Used by checkout in Stage 20+.
   */
  async redeemOfferForOrder(options: {
    couponId: number;
    userId: number;
    orderId: number;
  }): Promise<CouponRedemption> {
    const coupon = await this.repos.coupons.findById(options.couponId);
    if (!coupon) {
      throw new NotFoundError('Coupon not found');
    }
    const existingForOrder = await this.repos.coupon_redemptions.findByOrderId(options.orderId);
    if (existingForOrder) {
      throw new ConflictError('Only one coupon can be applied per order');
    }
    const [globalRedemptions, customerRedemptions] = await Promise.all([
      this.repos.coupon_redemptions.findByCouponId(coupon.id),
      this.repos.coupon_redemptions.findByCouponAndUser(coupon.id, options.userId),
    ]);
    if (globalRedemptions.length >= coupon.usage_limit) {
      throw new ConflictError('Coupon usage limit reached');
    }
    const perCustomerLimit =
      coupon.per_customer_limit ?? (coupon.type === 'first_order' ? 1 : null);
    if (perCustomerLimit !== null && customerRedemptions.length >= perCustomerLimit) {
      throw new ConflictError('Per-customer coupon usage limit reached');
    }
    return this.repos.coupon_redemptions.create({
      coupon_id: coupon.id,
      user_id: options.userId,
      order_id: options.orderId,
    });
  }

  async getRedemptionByOrderId(orderId: number): Promise<CouponRedemption | null> {
    return this.repos.coupon_redemptions.findByOrderId(orderId);
  }
}
