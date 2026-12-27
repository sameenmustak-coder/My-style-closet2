import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictError,
  type ErrorDetail,
  ForbiddenError,
  NotFoundError,
  type OfferFundingParty,
  type OrderStatus,
  type PaymentMethod,
  type StitchingStatus,
  isTransactional,
  runWithTransaction,
  ValidationError,
} from '../../../shared/index.ts';
import type {
  Address,
  Order,
  OrderItem,
  PaymentPhase,
  Refund,
  ReturnRequest,
} from '../../../shared/repository/entities.ts';
import type { CartService } from '../../cart/service/cart.service.ts';
import type {
  ProductService,
  PurchasableVariantSnapshot,
} from '../../catalogue/service/product.service.ts';
import type { CustomerService } from '../../customer/service/customer.service.ts';
import type { AppliedOfferView, RejectedCouponView } from '../../offers/schema/offer.schema.ts';
import type { OfferService } from '../../offers/service/offer.service.ts';
import type { OrderPaymentSummary } from '../../payments/schema/payment.schema.ts';
import type { CalculatedLineItem } from '../../pricing/schema/pricing.schema.ts';
import type { PricingService } from '../../pricing/service/pricing.service.ts';
import type { SellerService, ShopSellerInfo } from '../../sellers/service/seller.service.ts';
import type {
  AcceptedQuotationForOrder,
  StitchingService,
} from '../../stitching/service/stitching.service.ts';
import type { OrderRepositories } from '../repository/order.repository.ts';
import {
  type CancelOrderDto,
  type ExpectedItemPriceDto,
  type OrderDetailView,
  type OrderItemView,
  type OrderPlacementResult,
  type OrderPreviewResult,
  type OrderSplitPreview,
  type OrderSplitPreviewLine,
  type OrderStitchingSummary,
  type PlaceOrderDto,
  type PreviewOrderDto,
  type ProcessReturnConditionDto,
  type RequestReturnDto,
  type RequestReworkDto,
  type ResolveDisputeDto,
  type UpdateOrderStatusDto,
  validateExpectedItemPrices,
  validateStitchRequestIds,
} from '../schema/order.schema.ts';

function allocateProportionally(weights: number[], totalAmount: number): number[] {
  const count = weights.length;
  const allocated = new Array<number>(count).fill(0);
  if (count === 0 || totalAmount <= 0) {
    return allocated;
  }

  const grandWeight = weights.reduce((sum, w) => sum + w, 0);
  if (grandWeight <= 0) {
    allocated[0] = totalAmount;
    return allocated;
  }

  let assigned = 0;
  const remainders: Array<{ index: number; remainder: number }> = [];

  for (let i = 0; i < count; i += 1) {
    const w = weights[i] ?? 0;
    const numerator = totalAmount * w;
    const share = Math.floor(numerator / grandWeight);
    allocated[i] = share;
    assigned += share;
    remainders.push({ index: i, remainder: numerator % grandWeight });
  }

  let left = totalAmount - assigned;
  remainders.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const entry of remainders) {
    if (left <= 0) {
      break;
    }
    allocated[entry.index] = (allocated[entry.index] ?? 0) + 1;
    left -= 1;
  }

  return allocated;
}

function buildPayloadHash(input: {
  address_id?: number;
  coupon_code?: string;
  include_cart: boolean;
  stitch_request_ids: number[];
  expected_total_paise?: number;
  expected_item_prices?: ExpectedItemPriceDto[];
}): string {
  const normalized = {
    address_id: input.address_id ?? null,
    coupon_code: input.coupon_code?.trim().toUpperCase() ?? '',
    include_cart: input.include_cart,
    stitch_request_ids: [...input.stitch_request_ids].sort((a, b) => a - b),
    expected_total_paise: input.expected_total_paise ?? null,
    expected_item_prices: input.expected_item_prices
      ? [...input.expected_item_prices].sort((a, b) => a.variant_id - b.variant_id)
      : null,
  };
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

interface ReadyMadeShopPlan {
  kind: 'ready_made';
  shopInfo: ShopSellerInfo;
  effectiveCommissionPercent: number;
  subtotalPaise: number;
  discountPaise: number;
  deliveryPaise: number;
  taxPaise: number;
  totalPaise: number;
  fundedBy: OfferFundingParty | null;
  items: Array<{
    snapshot: PurchasableVariantSnapshot;
    quantity: number;
    lineSubtotalPaise: number;
    allocatedDiscountPaise: number;
    taxPaise: number;
    commissionPaise: number;
  }>;
}

interface StitchingOrderPlan {
  kind: 'stitching';
  accepted: AcceptedQuotationForOrder;
  subtotalPaise: number;
  discountPaise: number;
  deliveryPaise: number;
  taxPaise: number;
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  commissionPaise: number;
  fundedBy: OfferFundingParty | null;
}

interface CheckoutPlan {
  readyMadeGroups: ReadyMadeShopPlan[];
  stitchingPlans: StitchingOrderPlan[];
  appliedOffer: AppliedOfferView | null;
  rejectedCoupon: RejectedCouponView | null;
  redeemableCouponId: number | null;
  redeemTargetSplitIndex: number | null;
  subtotalPaise: number;
  discountPaise: number;
  deliveryPaise: number;
  taxPaise: number;
  totalPaise: number;
  codAllowed: boolean;
  fundedBy: OfferFundingParty | null;
  expectedItemPrices: ExpectedItemPriceDto[];
}

export interface OrderPaymentReader {
  getPaymentSummaryForOrder(orderId: number): Promise<OrderPaymentSummary | null>;
}

export interface OrderServiceOptions {
  repos: OrderRepositories;
  customerService: CustomerService;
  cartService: CartService;
  productService: ProductService;
  sellerService: SellerService;
  pricingService: PricingService;
  offerService: OfferService;
  stitchingService: StitchingService;
}

export class OrderService {
  private readonly repos: OrderRepositories;
  private readonly customerService: CustomerService;
  private readonly cartService: CartService;
  private readonly productService: ProductService;
  private readonly sellerService: SellerService;
  private readonly pricingService: PricingService;
  private readonly offerService: OfferService;
  private readonly stitchingService: StitchingService;
  private paymentReader?: OrderPaymentReader;
  private readonly inFlightByIdempotencyKey = new Map<
    string,
    { payloadHash: string; promise: Promise<OrderPlacementResult> }
  >();
  private readonly idempotentResultCache = new Map<string, OrderPlacementResult>();

  constructor(options: OrderServiceOptions) {
    this.repos = options.repos;
    this.customerService = options.customerService;
    this.cartService = options.cartService;
    this.productService = options.productService;
    this.sellerService = options.sellerService;
    this.pricingService = options.pricingService;
    this.offerService = options.offerService;
    this.stitchingService = options.stitchingService;
  }

  setPaymentReader(reader: OrderPaymentReader): void {
    this.paymentReader = reader;
  }

  private async buildCheckoutPlan(
    userId: number,
    input: {
      coupon_code?: string;
      include_cart: boolean;
      stitch_request_ids: number[];
      expected_total_paise?: number;
      expected_item_prices?: ExpectedItemPriceDto[];
      enforcePriceChecks: boolean;
    },
  ): Promise<CheckoutPlan> {
    const defaultCommissionPercent = await this.pricingService.getDefaultCommissionPercent();
    const cartItemsToOrder: Array<{ snapshot: PurchasableVariantSnapshot; quantity: number }> = [];

    if (input.include_cart) {
      const cart = await this.cartService.getCart(userId);
      if (cart.has_issues) {
        throw new ConflictError(
          'Some items in your cart are unavailable or exceed available stock. Please update your cart before placing the order.',
        );
      }

      for (const item of cart.items) {
        const snapshot = await this.productService.getPurchasableVariantSnapshot(item.variant_id);
        if (snapshot.stock < item.quantity) {
          throw new ConflictError(
            `Only ${snapshot.stock} unit(s) available for ${snapshot.title} (${snapshot.size}, ${snapshot.colour})`,
          );
        }
        cartItemsToOrder.push({ snapshot, quantity: item.quantity });
      }
    }

    const acceptedQuotes: AcceptedQuotationForOrder[] = [];
    for (const stitchRequestId of input.stitch_request_ids) {
      acceptedQuotes.push(
        await this.stitchingService.getAcceptedQuotationForOrder(userId, stitchRequestId),
      );
    }

    if (cartItemsToOrder.length === 0 && acceptedQuotes.length === 0) {
      throw new ValidationError('Nothing to checkout', [
        {
          field: 'cart',
          message:
            'Add items to your cart or select an accepted stitching quotation to place an order',
        },
      ]);
    }

    if (input.enforcePriceChecks && input.expected_item_prices !== undefined) {
      const snapshotByVariant = new Map(
        cartItemsToOrder.map((entry) => [entry.snapshot.variant_id, entry.snapshot]),
      );
      const priceMismatches: ErrorDetail[] = [];

      for (const expected of input.expected_item_prices) {
        const current = snapshotByVariant.get(expected.variant_id);
        if (!current) {
          priceMismatches.push({
            field: 'expected_item_prices',
            message: `Cart item variant #${expected.variant_id} changed or is no longer in your cart`,
          });
          continue;
        }
        if (current.price_paise !== expected.unit_price_paise) {
          priceMismatches.push({
            field: 'expected_item_prices',
            message: `${current.title} price changed from ₹${(expected.unit_price_paise / 100).toFixed(2)} to ₹${(current.price_paise / 100).toFixed(2)}`,
          });
        }
      }

      if (priceMismatches.length > 0) {
        const detailText = priceMismatches.map((d) => d.message).join('; ');
        throw new ConflictError(
          `Product prices changed mid-checkout (${detailText}). Please review the updated prices before confirming your order.`,
        );
      }
    }

    // Group ready-made cart items by shop_id (per-seller split).
    const itemsByShop = new Map<
      number,
      Array<{ snapshot: PurchasableVariantSnapshot; quantity: number }>
    >();
    for (const entry of cartItemsToOrder) {
      const list = itemsByShop.get(entry.snapshot.shop_id) ?? [];
      list.push(entry);
      itemsByShop.set(entry.snapshot.shop_id, list);
    }

    const sortedShopIds = Array.from(itemsByShop.keys()).sort((a, b) => a - b);
    const shopInfoMap = new Map<number, ShopSellerInfo>();
    for (const shopId of sortedShopIds) {
      shopInfoMap.set(shopId, await this.sellerService.getShopSellerInfo(shopId));
    }

    let appliedOffer: AppliedOfferView | null = null;
    let rejectedCoupon: RejectedCouponView | null = null;
    let redeemableCouponId: number | null = null;
    let redeemTargetSplitIndex: number | null = null;
    let readyDeliveryTotal = 0;
    let readyCodAllowed = true;

    const readyMadeGroups: ReadyMadeShopPlan[] = [];

    if (cartItemsToOrder.length > 0) {
      const readyCalc = await this.pricingService.calculate(userId, {
        ...(input.coupon_code ? { coupon_code: input.coupon_code } : {}),
        items: cartItemsToOrder.map((entry) => ({
          product_id: entry.snapshot.product_id,
          quantity: entry.quantity,
        })),
      });

      appliedOffer = readyCalc.applied_offer;
      rejectedCoupon = readyCalc.rejected_coupon;
      readyDeliveryTotal = readyCalc.delivery_paise;
      readyCodAllowed = readyCalc.cod_allowed;

      if (appliedOffer && appliedOffer.discount_paise > 0) {
        redeemableCouponId = appliedOffer.coupon_id;
      }

      // Map PricingService calculated line items sequentially to cart items (same order).
      const calcByEntryIndex: CalculatedLineItem[] = readyCalc.items;
      let cursor = 0;
      const calcPerCartEntry = cartItemsToOrder.map(() => {
        const calcLine = calcByEntryIndex[cursor]!;
        cursor += 1;
        return calcLine;
      });

      // Build per-shop groups cleanly while keeping exact line mapping.
      const shopSubtotals = sortedShopIds.map((shopId) => {
        const shopEntries = itemsByShop.get(shopId)!;
        return shopEntries.reduce(
          (sum, entry) => sum + entry.snapshot.price_paise * entry.quantity,
          0,
        );
      });
      const deliveryAllocations = allocateProportionally(shopSubtotals, readyDeliveryTotal);

      for (let groupIdx = 0; groupIdx < sortedShopIds.length; groupIdx += 1) {
        const shopId = sortedShopIds[groupIdx]!;
        const shopInfo = shopInfoMap.get(shopId)!;
        const isPlatformOwned = Boolean(shopInfo.is_platform_owned);
        const effectiveCommissionPercent = isPlatformOwned
          ? 0
          : shopInfo.commission_percent > 0
            ? shopInfo.commission_percent
            : defaultCommissionPercent;

        const groupItems: ReadyMadeShopPlan['items'] = [];
        for (let i = 0; i < cartItemsToOrder.length; i += 1) {
          const cartEntry = cartItemsToOrder[i]!;
          if (cartEntry.snapshot.shop_id !== shopId) {
            continue;
          }
          const calcLine = calcPerCartEntry[i]!;
          const commissionBase =
            readyCalc.funded_by === 'seller' && readyCalc.funded_shop_id === shopId
              ? Math.max(0, calcLine.line_subtotal_paise - calcLine.allocated_discount_paise)
              : calcLine.line_subtotal_paise;
          const commissionPaise = isPlatformOwned
            ? 0
            : Math.round((commissionBase * effectiveCommissionPercent) / 100);

          groupItems.push({
            snapshot: cartEntry.snapshot,
            quantity: cartEntry.quantity,
            lineSubtotalPaise: calcLine.line_subtotal_paise,
            allocatedDiscountPaise: calcLine.allocated_discount_paise,
            taxPaise: calcLine.tax_paise,
            commissionPaise,
          });
        }

        const subtotalPaise = groupItems.reduce((sum, item) => sum + item.lineSubtotalPaise, 0);
        const discountPaise = groupItems.reduce(
          (sum, item) => sum + item.allocatedDiscountPaise,
          0,
        );
        const taxPaise = groupItems.reduce((sum, item) => sum + item.taxPaise, 0);
        const deliveryPaise = deliveryAllocations[groupIdx] ?? 0;
        const totalPaise = subtotalPaise - discountPaise + deliveryPaise + taxPaise;

        let groupFundedBy: OfferFundingParty | null = null;
        if (readyCalc.applied_offer) {
          if (readyCalc.funded_by === 'seller') {
            groupFundedBy = readyCalc.funded_shop_id === shopId ? 'seller' : null;
          } else if (
            discountPaise > 0 ||
            (readyCalc.delivery_discount_paise > 0 && groupIdx === 0)
          ) {
            groupFundedBy = readyCalc.funded_by;
          }
        }

        if (
          redeemableCouponId !== null &&
          redeemTargetSplitIndex === null &&
          (discountPaise > 0 || readyCalc.funded_shop_id === shopId || groupIdx === 0)
        ) {
          if (readyCalc.funded_shop_id == null || readyCalc.funded_shop_id === shopId) {
            redeemTargetSplitIndex = readyMadeGroups.length;
          }
        }

        readyMadeGroups.push({
          kind: 'ready_made',
          shopInfo,
          effectiveCommissionPercent,
          subtotalPaise,
          discountPaise,
          deliveryPaise,
          taxPaise,
          totalPaise,
          fundedBy: groupFundedBy,
          items: groupItems,
        });
      }

      if (
        redeemableCouponId !== null &&
        redeemTargetSplitIndex === null &&
        readyMadeGroups.length > 0
      ) {
        redeemTargetSplitIndex = 0;
      }
    }

    const stitchingPlans: StitchingOrderPlan[] = [];
    for (let idx = 0; idx < acceptedQuotes.length; idx += 1) {
      const accepted = acceptedQuotes[idx]!;
      // Evaluate stitching offer only if no coupon was already applied to ready-made cart items.
      let discountPaise = 0;
      let fundedBy: OfferFundingParty | null = null;
      if (redeemableCouponId === null && idx === 0) {
        const stitchCalc = await this.pricingService.calculate(userId, {
          ...(input.coupon_code ? { coupon_code: input.coupon_code } : {}),
          items: [],
          stitching_paise: accepted.price_paise,
        });
        if (stitchCalc.applied_offer && stitchCalc.stitching_discount_paise > 0) {
          appliedOffer = stitchCalc.applied_offer;
          discountPaise = stitchCalc.stitching_discount_paise;
          fundedBy = stitchCalc.funded_by;
          redeemableCouponId = stitchCalc.applied_offer.coupon_id;
          redeemTargetSplitIndex = readyMadeGroups.length + stitchingPlans.length;
        } else if (!appliedOffer && stitchCalc.rejected_coupon && cartItemsToOrder.length === 0) {
          rejectedCoupon = stitchCalc.rejected_coupon;
        }
      }

      const subtotalPaise = accepted.price_paise;
      const totalPaise = Math.max(0, subtotalPaise - discountPaise);
      const advancePaise = Math.min(accepted.advance_paise, totalPaise);
      const balancePaise = Math.max(0, totalPaise - advancePaise);
      const commissionPaise = Math.round((totalPaise * defaultCommissionPercent) / 100);

      stitchingPlans.push({
        kind: 'stitching',
        accepted,
        subtotalPaise,
        discountPaise,
        deliveryPaise: 0,
        taxPaise: 0,
        totalPaise,
        advancePaise,
        balancePaise,
        commissionPaise,
        fundedBy,
      });
    }

    const allSubtotal =
      readyMadeGroups.reduce((sum, g) => sum + g.subtotalPaise, 0) +
      stitchingPlans.reduce((sum, s) => sum + s.subtotalPaise, 0);
    const allDiscount =
      readyMadeGroups.reduce((sum, g) => sum + g.discountPaise, 0) +
      stitchingPlans.reduce((sum, s) => sum + s.discountPaise, 0);
    const allDelivery = readyMadeGroups.reduce((sum, g) => sum + g.deliveryPaise, 0);
    const allTax = readyMadeGroups.reduce((sum, g) => sum + g.taxPaise, 0);
    const allTotal = allSubtotal - allDiscount + allDelivery + allTax;

    const settings = await this.pricingService.getSettings();
    const codAllowed =
      stitchingPlans.length === 0 && readyCodAllowed && allTotal <= settings.cod_limit_paise;

    if (
      input.enforcePriceChecks &&
      input.expected_total_paise !== undefined &&
      allTotal !== input.expected_total_paise
    ) {
      throw new ConflictError(
        `Order total changed mid-checkout from ₹${(input.expected_total_paise / 100).toFixed(2)} to ₹${(allTotal / 100).toFixed(2)}. Please review the updated total and try again.`,
      );
    }

    return {
      readyMadeGroups,
      stitchingPlans,
      appliedOffer,
      rejectedCoupon,
      redeemableCouponId,
      redeemTargetSplitIndex,
      subtotalPaise: allSubtotal,
      discountPaise: allDiscount,
      deliveryPaise: allDelivery,
      taxPaise: allTax,
      totalPaise: allTotal,
      codAllowed,
      fundedBy: appliedOffer?.funded_by ?? null,
      expectedItemPrices: cartItemsToOrder.map((entry) => ({
        variant_id: entry.snapshot.variant_id,
        unit_price_paise: entry.snapshot.price_paise,
      })),
    };
  }

  private async hydrateOrder(order: Order): Promise<OrderDetailView> {
    const [rawItems, address, stitchRequests, couponRedemption, returnRequests, payments] =
      await Promise.all([
        this.repos.order_items.findByOrderId(order.id),
        this.customerService.getAddress(order.user_id, order.address_id).catch(() => null),
        this.stitchingService.listRequestsByOrderId(order.id),
        this.offerService.getRedemptionByOrderId(order.id),
        this.repos.return_requests.findWhere((r) => r.order_id === order.id),
        this.repos.payments.findByOrderId(order.id),
      ]);

    let orderRefunds: Refund[] = [];
    if (payments.length > 0) {
      const paymentIds = new Set(payments.map((p) => p.id));
      orderRefunds = await this.repos.refunds.findWhere((r) => paymentIds.has(r.payment_id));
    }

    const sortedItems = [...rawItems].sort((a, b) => a.id - b.id);
    const [variantMap, shopMap] = await Promise.all([
      this.productService.getVariantDisplayMap(sortedItems.map((i) => i.variant_id)),
      this.sellerService.getShopSummariesByIds(sortedItems.map((i) => i.shop_id)),
    ]);

    const items: OrderItemView[] = sortedItems.map((item) => {
      const variantInfo = variantMap.get(item.variant_id);
      const shopInfo = shopMap.get(item.shop_id);
      return {
        ...item,
        product_id: variantInfo?.product_id ?? null,
        title: variantInfo?.title ?? `Variant #${item.variant_id}`,
        size: variantInfo?.size ?? null,
        colour: variantInfo?.colour ?? null,
        sku: variantInfo?.sku ?? null,
        shop_name: shopInfo?.shop_name ?? `Shop #${item.shop_id}`,
        line_subtotal_paise: item.unit_price_paise * item.quantity,
      };
    });

    const stitching: OrderStitchingSummary[] = stitchRequests.map((view) => {
      const acceptedQuotation =
        view.quotations?.find((q) => q.status === 'accepted') ?? view.latest_quotation ?? null;
      const pricePaise = acceptedQuotation?.price_paise ?? order.subtotal_paise;
      const advancePaise = order.advance_paise ?? Math.round(pricePaise * 0.5);
      const balancePaise = order.balance_paise ?? Math.max(0, pricePaise - advancePaise);
      return {
        stitch_request_id: view.stitch_request.id,
        quotation_id: acceptedQuotation?.id ?? null,
        tailor_id: view.stitch_request.tailor_id,
        tailor_name: view.tailor?.name ?? null,
        fabric_source: view.stitch_request.fabric_source,
        price_paise: pricePaise,
        advance_paise: advancePaise,
        balance_paise: balancePaise,
        promised_date: acceptedQuotation?.promised_date ?? null,
      };
    });

    const primaryShopId = items[0]?.shop_id ?? null;
    const primaryShopName =
      primaryShopId !== null ? (shopMap.get(primaryShopId)?.shop_name ?? null) : null;
    const totalCommissionPaise = items.reduce((sum, item) => sum + item.commission_paise, 0);
    const paymentSummary = this.paymentReader
      ? await this.paymentReader.getPaymentSummaryForOrder(order.id)
      : null;

    return {
      order,
      items,
      shop_id: primaryShopId,
      shop_name: primaryShopName,
      address,
      stitching,
      total_commission_paise: totalCommissionPaise,
      applied_coupon_id: couponRedemption?.coupon_id ?? null,
      return_request: returnRequests[0] ?? null,
      refunds: orderRefunds,
      ...(paymentSummary ? { payment_summary: paymentSummary } : {}),
    };
  }

  async previewCheckout(userId: number, dto: PreviewOrderDto): Promise<OrderPreviewResult> {
    if (dto.address_id !== undefined) {
      await this.customerService.getAddress(userId, dto.address_id);
    }
    const stitchRequestIds = validateStitchRequestIds(dto.stitch_request_ids);
    const plan = await this.buildCheckoutPlan(userId, {
      coupon_code: dto.coupon_code,
      include_cart: dto.include_cart ?? true,
      stitch_request_ids: stitchRequestIds,
      enforcePriceChecks: false,
    });

    const splits: OrderSplitPreview[] = [
      ...plan.readyMadeGroups.map((group) => ({
        kind: 'ready_made' as const,
        shop_id: group.shopInfo.shop_id,
        shop_name: group.shopInfo.shop_name,
        tailor_id: null,
        tailor_name: null,
        subtotal_paise: group.subtotalPaise,
        discount_paise: group.discountPaise,
        delivery_paise: group.deliveryPaise,
        tax_paise: group.taxPaise,
        total_paise: group.totalPaise,
        advance_paise: null,
        balance_paise: null,
        commission_paise: group.items.reduce((sum, i) => sum + i.commissionPaise, 0),
        funded_by: group.fundedBy,
        items: group.items.map((item): OrderSplitPreviewLine => ({
          variant_id: item.snapshot.variant_id,
          product_id: item.snapshot.product_id,
          title: item.snapshot.title,
          size: item.snapshot.size,
          colour: item.snapshot.colour,
          sku: item.snapshot.sku,
          quantity: item.quantity,
          unit_price_paise: item.snapshot.price_paise,
          line_subtotal_paise: item.lineSubtotalPaise,
          commission_paise: item.commissionPaise,
        })),
        stitch_request_id: null,
      })),
      ...plan.stitchingPlans.map((st) => ({
        kind: 'stitching' as const,
        shop_id: null,
        shop_name: null,
        tailor_id: st.accepted.tailor_id,
        tailor_name: st.accepted.tailor_name,
        subtotal_paise: st.subtotalPaise,
        discount_paise: st.discountPaise,
        delivery_paise: st.deliveryPaise,
        tax_paise: st.taxPaise,
        total_paise: st.totalPaise,
        advance_paise: st.advancePaise,
        balance_paise: st.balancePaise,
        commission_paise: st.commissionPaise,
        funded_by: st.fundedBy,
        items: [],
        stitch_request_id: st.accepted.stitch_request_id,
      })),
    ];

    return {
      splits,
      subtotal_paise: plan.subtotalPaise,
      discount_paise: plan.discountPaise,
      delivery_paise: plan.deliveryPaise,
      tax_paise: plan.taxPaise,
      total_paise: plan.totalPaise,
      cod_allowed: plan.codAllowed,
      applied_offer: plan.appliedOffer,
      rejected_coupon: plan.rejectedCoupon,
      funded_by: plan.fundedBy,
      expected_item_prices: plan.expectedItemPrices,
      expected_total_paise: plan.totalPaise,
    };
  }

  private async executePlacement(
    userId: number,
    dto: PlaceOrderDto,
    options: {
      idempotencyKey: string | null;
      payloadHash: string;
      includeCart: boolean;
      stitchRequestIds: number[];
      expectedItemPrices?: ExpectedItemPriceDto[];
    },
  ): Promise<OrderPlacementResult> {
    // 1. Verify delivery address belongs to customer.
    await this.customerService.getAddress(userId, dto.address_id);

    // 2. Build live verified checkout plan & enforce mid-checkout price checks before mutating stock.
    const plan = await this.buildCheckoutPlan(userId, {
      coupon_code: dto.coupon_code,
      include_cart: options.includeCart,
      stitch_request_ids: options.stitchRequestIds,
      expected_total_paise: dto.expected_total_paise,
      expected_item_prices: options.expectedItemPrices,
      enforcePriceChecks: true,
    });

    const checkoutGroupId = randomUUID();
    const transactional = isTransactional(this.repos.orders);
    const { createdOrders, decremented } = await runWithTransaction(this.repos.orders, async () => {
      // 3. Atomically decrement stock for every cart item, rolling back cleanly on any failure.
      const localDecremented: Array<{ variant_id: number; quantity: number }> = [];
      for (const group of plan.readyMadeGroups) {
        for (const item of group.items) {
          const updated = await this.productService.decrementVariantStockAtomic(
            item.snapshot.variant_id,
            item.quantity,
          );
          if (!updated) {
            if (!transactional) {
              for (const done of localDecremented) {
                await this.productService.restoreVariantStock(done.variant_id, done.quantity);
              }
            }
            throw new ConflictError(
              `${item.snapshot.title} (${item.snapshot.size}, ${item.snapshot.colour}) is out of stock or has insufficient stock`,
            );
          }
          localDecremented.push({ variant_id: item.snapshot.variant_id, quantity: item.quantity });
        }
      }

      const localCreatedOrders: Order[] = [];
      const attachedStitchIds: number[] = [];

      try {
        // 4. Create per-seller ready-made orders with status PLACED & snapshot prices/commissions.
        for (const group of plan.readyMadeGroups) {
          const order = await this.repos.orders.create({
            user_id: userId,
            address_id: dto.address_id,
            status: 'PLACED',
            subtotal_paise: group.subtotalPaise,
            discount_paise: group.discountPaise,
            delivery_paise: group.deliveryPaise,
            tax_paise: group.taxPaise,
            total_paise: group.totalPaise,
            funded_by: group.fundedBy,
            order_type: 'ready_made',
            advance_paise: null,
            balance_paise: null,
            idempotency_key: options.idempotencyKey,
            idempotency_payload_hash: options.idempotencyKey ? options.payloadHash : null,
            checkout_group_id: checkoutGroupId,
          });
          localCreatedOrders.push(order);

          for (const item of group.items) {
            await this.repos.order_items.create({
              order_id: order.id,
              variant_id: item.snapshot.variant_id,
              shop_id: group.shopInfo.shop_id,
              quantity: item.quantity,
              unit_price_paise: item.snapshot.price_paise,
              commission_paise: item.commissionPaise,
            });
          }
        }

        // 5. Create dedicated orders for accepted custom stitching quotes (50% advance tracked).
        for (const st of plan.stitchingPlans) {
          const order = await this.repos.orders.create({
            user_id: userId,
            address_id: dto.address_id,
            status: 'PLACED',
            subtotal_paise: st.subtotalPaise,
            discount_paise: st.discountPaise,
            delivery_paise: st.deliveryPaise,
            tax_paise: st.taxPaise,
            total_paise: st.totalPaise,
            funded_by: st.fundedBy,
            order_type: 'stitching',
            advance_paise: st.advancePaise,
            balance_paise: st.balancePaise,
            idempotency_key: options.idempotencyKey,
            idempotency_payload_hash: options.idempotencyKey ? options.payloadHash : null,
            checkout_group_id: checkoutGroupId,
          });
          localCreatedOrders.push(order);

          await this.stitchingService.attachOrderToStitchRequest(
            st.accepted.stitch_request_id,
            order.id,
          );
          attachedStitchIds.push(st.accepted.stitch_request_id);
        }

        // 6. Record a single coupon redemption across the checkout (enforces 1 redemption / checkout).
        if (plan.redeemableCouponId !== null && plan.redeemTargetSplitIndex !== null) {
          const targetOrder =
            localCreatedOrders[plan.redeemTargetSplitIndex] ?? localCreatedOrders[0];
          if (targetOrder) {
            await this.offerService.redeemOfferForOrder({
              couponId: plan.redeemableCouponId,
              userId,
              orderId: targetOrder.id,
            });
          }
        }

        // 7. Clear purchased cart items after orders succeed.
        if (options.includeCart && localDecremented.length > 0) {
          await this.cartService.clearCart(userId);
        }

        return {
          createdOrders: localCreatedOrders,
          decremented: localDecremented,
        };
      } catch (err) {
        // For in-memory repos without ACID SQL rollback, manually compensate stock, stitch links, and orders.
        if (!transactional) {
          for (const done of localDecremented) {
            await this.productService.restoreVariantStock(done.variant_id, done.quantity);
          }
          for (const reqId of attachedStitchIds) {
            await this.stitchingService.clearOrderFromStitchRequest(reqId);
          }
          for (const order of localCreatedOrders) {
            await this.repos.orders.update(order.id, {
              status: 'CANCELLED',
              idempotency_key: null,
              idempotency_payload_hash: null,
            });
          }
        }
        throw err;
      }
    });

    // 8. Notify customer and each seller / tailor (WF 2.1, WF 4.1).
    for (let i = 0; i < plan.readyMadeGroups.length; i += 1) {
      const group = plan.readyMadeGroups[i]!;
      const order = createdOrders[i]!;
      await this.repos.notifications.create({
        user_id: userId,
        channel: 'sms',
        message: `Order #${order.id} from ${group.shopInfo.shop_name} placed (₹${(
          order.total_paise / 100
        ).toFixed(2)}). Status: PLACED.`,
        delivery_status: 'sent',
      });
      await this.repos.notifications.create({
        user_id: group.shopInfo.seller_user_id,
        channel: 'sms',
        message: `New order #${order.id} received for ${group.shopInfo.shop_name} (₹${(
          order.total_paise / 100
        ).toFixed(2)}). Status: PLACED.`,
        delivery_status: 'sent',
      });
    }

    for (let i = 0; i < plan.stitchingPlans.length; i += 1) {
      const st = plan.stitchingPlans[i]!;
      const order = createdOrders[plan.readyMadeGroups.length + i]!;
      await this.repos.notifications.create({
        user_id: userId,
        channel: 'sms',
        message: `Custom stitching order #${order.id} placed with ${st.accepted.tailor_name} (50% advance ₹${(
          st.advancePaise / 100
        ).toFixed(2)}). Status: PLACED.`,
        delivery_status: 'sent',
      });
      await this.repos.notifications.create({
        user_id: st.accepted.tailor_user_id,
        channel: 'sms',
        message: `Custom stitching order #${order.id} placed for request #${st.accepted.stitch_request_id}. Status: PLACED.`,
        delivery_status: 'sent',
      });
    }

    const detailedOrders: OrderDetailView[] = [];
    for (const order of createdOrders) {
      detailedOrders.push(await this.hydrateOrder(order));
    }

    const result: OrderPlacementResult = {
      orders: detailedOrders,
      subtotal_paise: plan.subtotalPaise,
      discount_paise: plan.discountPaise,
      delivery_paise: plan.deliveryPaise,
      tax_paise: plan.taxPaise,
      total_paise: plan.totalPaise,
      applied_offer: plan.appliedOffer,
      rejected_coupon: plan.rejectedCoupon,
      idempotent_replay: false,
    };

    if (options.idempotencyKey) {
      this.idempotentResultCache.set(`${userId}::${options.idempotencyKey}`, result);
    }

    return result;
  }

  async placeOrder(
    userId: number,
    dto: PlaceOrderDto,
    headerIdempotencyKey?: string,
  ): Promise<OrderPlacementResult> {
    const rawIdemKey = dto.idempotency_key?.trim() || headerIdempotencyKey?.trim() || null;
    const includeCart = dto.include_cart ?? true;
    const stitchRequestIds = validateStitchRequestIds(dto.stitch_request_ids);
    const expectedItemPrices = validateExpectedItemPrices(dto.expected_item_prices);

    const payloadHash = buildPayloadHash({
      address_id: dto.address_id,
      coupon_code: dto.coupon_code,
      include_cart: includeCart,
      stitch_request_ids: stitchRequestIds,
      expected_total_paise: dto.expected_total_paise,
      expected_item_prices: expectedItemPrices,
    });

    if (!rawIdemKey) {
      return this.executePlacement(userId, dto, {
        idempotencyKey: null,
        payloadHash,
        includeCart,
        stitchRequestIds,
        expectedItemPrices,
      });
    }

    const cacheKey = `${userId}::${rawIdemKey}`;

    const inFlight = this.inFlightByIdempotencyKey.get(cacheKey);
    if (inFlight) {
      if (inFlight.payloadHash !== payloadHash) {
        throw new ConflictError(
          'Idempotency key was already used with a different checkout payload',
        );
      }
      const settled = await inFlight.promise;
      return { ...settled, idempotent_replay: true };
    }

    const existingOrders = await this.repos.orders.findByIdempotencyKey(userId, rawIdemKey);
    if (existingOrders.length > 0) {
      const storedHash = existingOrders[0]?.idempotency_payload_hash;
      if (storedHash && storedHash !== payloadHash) {
        throw new ConflictError(
          'Idempotency key was already used with a different checkout payload',
        );
      }

      const cached = this.idempotentResultCache.get(cacheKey);
      if (cached) {
        return { ...cached, idempotent_replay: true };
      }

      const sortedExisting = [...existingOrders].sort((a, b) => a.id - b.id);
      const hydrated: OrderDetailView[] = [];
      for (const ord of sortedExisting) {
        hydrated.push(await this.hydrateOrder(ord));
      }

      return {
        orders: hydrated,
        subtotal_paise: sortedExisting.reduce((sum, o) => sum + o.subtotal_paise, 0),
        discount_paise: sortedExisting.reduce((sum, o) => sum + o.discount_paise, 0),
        delivery_paise: sortedExisting.reduce((sum, o) => sum + o.delivery_paise, 0),
        tax_paise: sortedExisting.reduce((sum, o) => sum + o.tax_paise, 0),
        total_paise: sortedExisting.reduce((sum, o) => sum + o.total_paise, 0),
        applied_offer: null,
        rejected_coupon: null,
        idempotent_replay: true,
      };
    }

    const execution = this.executePlacement(userId, dto, {
      idempotencyKey: rawIdemKey,
      payloadHash,
      includeCart,
      stitchRequestIds,
      expectedItemPrices,
    });

    this.inFlightByIdempotencyKey.set(cacheKey, { payloadHash, promise: execution });
    try {
      return await execution;
    } finally {
      this.inFlightByIdempotencyKey.delete(cacheKey);
    }
  }

  async listCustomerOrders(userId: number): Promise<OrderDetailView[]> {
    const orders = await this.repos.orders.findByUserId(userId);
    const sorted = [...orders].sort((a, b) => b.id - a.id);
    const views: OrderDetailView[] = [];
    for (const order of sorted) {
      views.push(await this.hydrateOrder(order));
    }
    return views;
  }

  async getCustomerOrder(userId: number, orderId: number): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order || order.user_id !== userId) {
      throw new NotFoundError('Order not found');
    }
    return this.hydrateOrder(order);
  }

  async getOrdersForPayment(userId: number, orderIds: number[]): Promise<Order[]> {
    const orders: Order[] = [];
    for (const orderId of orderIds) {
      const order = await this.repos.orders.findById(orderId);
      if (!order || order.user_id !== userId) {
        throw new NotFoundError(`Order #${orderId} not found`);
      }
      orders.push(order);
    }
    return orders;
  }

  async getOrderRecordById(orderId: number): Promise<Order | null> {
    return this.repos.orders.findById(orderId);
  }

  async confirmOrderAfterPayment(
    orderId: number,
    info: { phase: PaymentPhase; method: PaymentMethod; amountPaise: number },
  ): Promise<{ order: Order; conflictReason: 'cancelled_or_refunded' | 'already_settled' | null }> {
    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (
      order.status === 'CANCELLED' ||
      order.status === 'RETURNED' ||
      order.status === 'REFUNDED'
    ) {
      return { order, conflictReason: 'cancelled_or_refunded' };
    }

    if (info.phase === 'balance') {
      if (order.order_type !== 'stitching' || order.status === 'PLACED') {
        return { order, conflictReason: 'already_settled' };
      }
      const totalBalance = order.balance_paise ?? 0;
      const alreadyPaidBalance = order.balance_paid_paise ?? 0;
      const remaining = Math.max(0, totalBalance - alreadyPaidBalance);
      if (remaining <= 0) {
        return { order, conflictReason: 'already_settled' };
      }

      const nextBalancePaid = alreadyPaidBalance + Math.min(remaining, info.amountPaise);
      const updated = (await this.repos.orders.update(order.id, {
        balance_paid_paise: nextBalancePaid,
      })) ?? { ...order, balance_paid_paise: nextBalancePaid };

      await this.repos.notifications.create({
        user_id: order.user_id,
        channel: 'sms',
        message: `Stitching balance ₹${(info.amountPaise / 100).toFixed(2)} received for order #${order.id}. Ready for final delivery.`,
        delivery_status: 'sent',
      });

      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId) {
        await this.repos.notifications.create({
          user_id: tailorUserId,
          channel: 'sms',
          message: `Customer settled remaining stitching balance for order #${order.id}.`,
          delivery_status: 'sent',
        });
      }

      return { order: updated, conflictReason: null };
    }

    if (order.status !== 'PLACED') {
      return { order, conflictReason: 'already_settled' };
    }

    const updated = (await this.repos.orders.update(order.id, {
      status: 'CONFIRMED',
    })) ?? { ...order, status: 'CONFIRMED' as const };

    const methodLabel =
      info.method === 'cod'
        ? 'Cash on Delivery confirmed'
        : `${info.phase === 'advance' ? '50% advance' : 'Payment'} received via ${info.method.toUpperCase()}`;

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `${methodLabel} for order #${order.id} (₹${(info.amountPaise / 100).toFixed(2)}). Status: CONFIRMED.`,
      delivery_status: 'sent',
    });

    if (order.order_type === 'stitching') {
      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId) {
        await this.repos.notifications.create({
          user_id: tailorUserId,
          channel: 'sms',
          message: `Stitching order #${order.id} advance paid; status is now CONFIRMED.`,
          delivery_status: 'sent',
        });
      }
    } else {
      const items = await this.repos.order_items.findByOrderId(order.id);
      const shopIds = Array.from(new Set(items.map((item) => item.shop_id)));
      for (const shopId of shopIds) {
        const shopInfo = await this.sellerService.getShopSellerInfo(shopId).catch(() => null);
        if (shopInfo) {
          await this.repos.notifications.create({
            user_id: shopInfo.seller_user_id,
            channel: 'sms',
            message: `Order #${order.id} for ${shopInfo.shop_name} is CONFIRMED (${methodLabel}).`,
            delivery_status: 'sent',
          });
        }
      }
    }

    return { order: updated, conflictReason: null };
  }

  async cancelOrder(
    userId: number,
    userRole: string,
    orderId: number,
    dto: CancelOrderDto = {},
  ): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (userRole === 'customer') {
      if (order.user_id !== userId) {
        throw new NotFoundError('Order not found');
      }
    } else if (userRole === 'seller') {
      const items = await this.repos.order_items.findByOrderId(order.id);
      let authorized = false;
      for (const item of items) {
        const shopInfo = await this.sellerService.getShopSellerInfo(item.shop_id).catch(() => null);
        if (shopInfo && shopInfo.seller_user_id === userId) {
          authorized = true;
          break;
        }
      }
      if (!authorized) {
        throw new ForbiddenError('You do not own a shop in this order');
      }
    } else if (userRole === 'tailor') {
      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId !== userId) {
        throw new ForbiddenError('Tailor not assigned to this order');
      }
    } else if (userRole !== 'admin') {
      throw new ForbiddenError('Access denied');
    }

    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
      throw new ConflictError('Order is already cancelled or refunded');
    }

    if (
      [
        'PACKED',
        'SHIPPED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'RETURN_REQUESTED',
        'RETURNED',
      ].includes(order.status)
    ) {
      throw new ValidationError('Order cannot be cancelled once it is packed or dispatched');
    }

    // 1. Restore stock for ready-made order items
    const items = await this.repos.order_items.findByOrderId(order.id);
    for (const item of items) {
      await this.productService.restoreVariantStock(item.variant_id, item.quantity);
    }

    // 2. Stitching order handling
    if (order.order_type === 'stitching') {
      const stitchRequests = await this.stitchingService.listRequestsByOrderId(order.id);
      for (const req of stitchRequests) {
        await this.stitchingService.clearOrderFromStitchRequest(req.stitch_request.id);
      }
    }

    // 3. Automatic refund if already paid
    const payments = await this.repos.payments.findByOrderId(order.id);
    const paidPayments = payments.filter((p) => p.status === 'paid');
    let nextStatus: OrderStatus = 'CANCELLED';

    if (paidPayments.length > 0) {
      for (const payment of paidPayments) {
        const existingRefunds = await this.repos.refunds.findWhere(
          (r) => r.payment_id === payment.id,
        );
        if (existingRefunds.length === 0) {
          await this.repos.refunds.create({
            payment_id: payment.id,
            amount_paise: payment.amount_paise,
            reason: dto.reason || 'Order cancelled before dispatch',
            status: 'completed',
          });
          await this.repos.payments.update(payment.id, {
            status: 'refunded',
            failure_reason: dto.reason || 'Order cancelled before dispatch',
          });
          await this.repos.notifications.create({
            user_id: order.user_id,
            channel: 'sms',
            message: `Refund of ₹${(payment.amount_paise / 100).toFixed(2)} issued to your original payment method (${payment.method.toUpperCase()}) for cancelled order #${order.id}.`,
            delivery_status: 'sent',
          });
        }
      }
      // Per PRD Diagram 6.1: CANCELLED --> REFUNDED: if already paid
      nextStatus = 'REFUNDED';
    }

    const updated = (await this.repos.orders.update(order.id, {
      status: nextStatus,
    })) ?? { ...order, status: nextStatus };

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `Order #${order.id} cancelled successfully.${dto.reason ? ` Reason: ${dto.reason}` : ''}`,
      delivery_status: 'sent',
    });

    return this.hydrateOrder(updated);
  }

  async requestReturn(
    userId: number,
    orderId: number,
    dto: RequestReturnDto,
  ): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order || order.user_id !== userId) {
      throw new NotFoundError('Order not found');
    }

    if (order.status !== 'DELIVERED') {
      throw new ValidationError('Return can only be requested after order is delivered');
    }

    if (order.order_type === 'stitching' && !dto.is_defective) {
      throw new ValidationError(
        'Custom-stitched items are eligible only for rework unless defective',
      );
    }

    // Return window boundaries check (PRD Diagram 6.1, WF 2.3)
    const windowSetting = await this.repos.settings.findByKey('orders.return_window_days');
    const returnWindowDays = windowSetting ? Number(windowSetting.value) || 7 : 7;

    const shipments = (await this.repos.shipments.findWhere((s) => s.order_id === order.id)) ?? [];
    const shipmentIds = new Set(shipments.map((s) => s.id));
    const deliveredEvents = await this.repos.shipment_events.findWhere(
      (e) => shipmentIds.has(e.shipment_id) && e.status === 'DELIVERED',
    );

    let deliveredAtMs = new Date(order.updated_at).getTime();
    if (deliveredEvents.length > 0) {
      deliveredAtMs = new Date(deliveredEvents[deliveredEvents.length - 1]!.at).getTime();
    }

    const windowEndMs = deliveredAtMs + returnWindowDays * 24 * 60 * 60 * 1000;
    if (Date.now() > windowEndMs) {
      throw new ValidationError(
        `Return window has expired (allowed within ${returnWindowDays} days of delivery)`,
      );
    }

    const existingReturns = await this.repos.return_requests.findWhere(
      (r) => r.order_id === order.id,
    );
    if (existingReturns.some((r) => r.status !== 'rejected')) {
      throw new ConflictError('A return request already exists for this order');
    }

    await this.repos.return_requests.create({
      order_id: order.id,
      user_id: userId,
      reason: dto.reason,
      photos: dto.photos || [],
      status: 'requested',
      refund_id: null,
    });

    const updated = (await this.repos.orders.update(order.id, {
      status: 'RETURN_REQUESTED',
    })) ?? { ...order, status: 'RETURN_REQUESTED' as const };

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `Return request submitted for order #${order.id}. Pickup will be arranged.`,
      delivery_status: 'sent',
    });

    return this.hydrateOrder(updated);
  }

  async processReturnCondition(
    userId: number,
    userRole: string,
    orderId: number,
    dto: ProcessReturnConditionDto,
  ): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (userRole === 'seller') {
      const items = await this.repos.order_items.findByOrderId(order.id);
      let authorized = false;
      for (const item of items) {
        const shopInfo = await this.sellerService.getShopSellerInfo(item.shop_id).catch(() => null);
        if (shopInfo && shopInfo.seller_user_id === userId) {
          authorized = true;
          break;
        }
      }
      if (!authorized) {
        throw new ForbiddenError('You do not own a shop in this order');
      }
    } else if (userRole !== 'admin') {
      throw new ForbiddenError('Access denied');
    }

    if (order.status !== 'RETURN_REQUESTED') {
      throw new ValidationError('Order must be in RETURN_REQUESTED status to verify condition');
    }

    const returnRequests = await this.repos.return_requests.findWhere(
      (r) => r.order_id === order.id,
    );
    const returnReq = returnRequests[0];
    if (!returnReq) {
      throw new NotFoundError('Return request not found');
    }

    if (dto.acceptable) {
      const payments = await this.repos.payments.findByOrderId(order.id);
      const existingOrderRefunds = await this.repos.refunds.findWhere((r) =>
        payments.some((p) => p.id === r.payment_id),
      );
      if (existingOrderRefunds.length > 0) {
        throw new ConflictError('Refund has already been issued for this payment');
      }
      const paidPayments = payments.filter((p) => p.status === 'paid');
      let createdRefundId: number | null = null;

      for (const payment of paidPayments) {
        const refund = await this.repos.refunds.create({
          payment_id: payment.id,
          amount_paise: payment.amount_paise,
          reason: 'Returned item received in acceptable condition',
          status: 'completed',
        });
        createdRefundId = refund.id;

        await this.repos.payments.update(payment.id, {
          status: 'refunded',
          failure_reason: 'Returned item accepted',
        });

        await this.repos.notifications.create({
          user_id: order.user_id,
          channel: 'sms',
          message: `Refund of ₹${(payment.amount_paise / 100).toFixed(2)} issued to your original payment method (${payment.method.toUpperCase()}) for returned order #${order.id}.`,
          delivery_status: 'sent',
        });
      }

      await this.repos.return_requests.update(returnReq.id, {
        status: 'approved',
        refund_id: createdRefundId,
      });

      const updated = (await this.repos.orders.update(order.id, {
        status: 'REFUNDED',
      })) ?? { ...order, status: 'REFUNDED' as const };

      return this.hydrateOrder(updated);
    } else {
      await this.repos.return_requests.update(returnReq.id, {
        status: 'dispute',
      });

      await this.repos.notifications.create({
        user_id: order.user_id,
        channel: 'sms',
        message: `Returned item condition issue raised for order #${order.id}: ${dto.dispute_reason || 'Condition unacceptable'}. Under admin review.`,
        delivery_status: 'sent',
      });

      return this.hydrateOrder(order);
    }
  }

  async resolveDispute(
    adminUserId: number,
    userRole: string,
    orderId: number,
    dto: ResolveDisputeDto,
  ): Promise<OrderDetailView> {
    if (userRole !== 'admin') {
      throw new ForbiddenError('Only platform admin can resolve return disputes');
    }

    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    const returnRequests = await this.repos.return_requests.findWhere(
      (r) => r.order_id === order.id,
    );
    const returnReq = returnRequests[0];
    if (!returnReq) {
      throw new NotFoundError('Return request not found');
    }

    if (dto.decision === 'refund') {
      const payments = await this.repos.payments.findByOrderId(order.id);
      const existingOrderRefunds = await this.repos.refunds.findWhere((r) =>
        payments.some((p) => p.id === r.payment_id),
      );
      if (existingOrderRefunds.length > 0) {
        throw new ConflictError('Refund has already been issued for this payment');
      }
      const paidPayments = payments.filter((p) => p.status === 'paid');
      let createdRefundId: number | null = null;

      for (const payment of paidPayments) {
        const refund = await this.repos.refunds.create({
          payment_id: payment.id,
          amount_paise: payment.amount_paise,
          reason: dto.notes || 'Admin resolved dispute with refund',
          status: 'completed',
        });
        createdRefundId = refund.id;

        await this.repos.payments.update(payment.id, {
          status: 'refunded',
          failure_reason: dto.notes || 'Admin dispute refund',
        });

        await this.repos.notifications.create({
          user_id: order.user_id,
          channel: 'sms',
          message: `Admin resolved dispute in your favor: Refund of ₹${(payment.amount_paise / 100).toFixed(2)} issued to your original payment method (${payment.method.toUpperCase()}).`,
          delivery_status: 'sent',
        });
      }

      await this.repos.return_requests.update(returnReq.id, {
        status: 'refunded',
        refund_id: createdRefundId,
      });

      const updated = (await this.repos.orders.update(order.id, {
        status: 'REFUNDED',
      })) ?? { ...order, status: 'REFUNDED' as const };

      return this.hydrateOrder(updated);
    } else if (dto.decision === 'rework') {
      await this.repos.return_requests.update(returnReq.id, {
        status: 'rework',
      });

      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId) {
        await this.repos.notifications.create({
          user_id: tailorUserId,
          channel: 'sms',
          message: `Admin approved rework for custom stitching order #${order.id}. Please contact customer.`,
          delivery_status: 'sent',
        });
      }

      await this.repos.notifications.create({
        user_id: order.user_id,
        channel: 'sms',
        message: `Admin resolved dispute with rework approval for order #${order.id}. Tailor will perform rework.`,
        delivery_status: 'sent',
      });

      return this.hydrateOrder(order);
    } else if (dto.decision === 'reject') {
      await this.repos.return_requests.update(returnReq.id, {
        status: 'rejected',
      });

      // Diagram 6.1: RETURN_REQUESTED --> DELIVERED: rejected
      const updated = (await this.repos.orders.update(order.id, {
        status: 'DELIVERED',
      })) ?? { ...order, status: 'DELIVERED' as const };

      await this.repos.notifications.create({
        user_id: order.user_id,
        channel: 'sms',
        message: `Admin rejected return dispute for order #${order.id}: ${dto.notes || 'Condition not eligible'}. Item status remains DELIVERED.`,
        delivery_status: 'sent',
      });

      return this.hydrateOrder(updated);
    } else {
      throw new ValidationError('Invalid decision. Must be refund, rework, or reject');
    }
  }

  async requestRework(
    userId: number,
    orderId: number,
    dto: RequestReworkDto,
  ): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order || order.user_id !== userId) {
      throw new NotFoundError('Order not found');
    }

    if (order.order_type !== 'stitching') {
      throw new ValidationError('Rework is only available for custom stitching orders');
    }

    if (order.status !== 'DELIVERED') {
      throw new ValidationError('Rework can only be requested after item is delivered');
    }

    const existingReturns = await this.repos.return_requests.findWhere(
      (r) => r.order_id === order.id,
    );
    if (existingReturns.length === 0) {
      await this.repos.return_requests.create({
        order_id: order.id,
        user_id: userId,
        reason: dto.instructions,
        photos: [],
        status: 'rework_requested',
        refund_id: null,
      });
    }

    const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
    if (tailorUserId) {
      await this.repos.notifications.create({
        user_id: tailorUserId,
        channel: 'sms',
        message: `Customer requested rework for order #${order.id}: ${dto.instructions}`,
        delivery_status: 'sent',
      });
    }

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `Rework request submitted for custom stitching order #${order.id}. Tailor has been notified.`,
      delivery_status: 'sent',
    });

    return this.hydrateOrder(order);
  }

  async updateOrderStatus(
    userId: number,
    userRole: string,
    orderId: number,
    dto: UpdateOrderStatusDto,
  ): Promise<OrderDetailView> {
    if (dto.status === 'CANCELLED') {
      return this.cancelOrder(userId, userRole, orderId, { reason: dto.reason });
    }

    if (dto.status === 'RETURN_REQUESTED') {
      return this.requestReturn(userId, orderId, {
        reason: dto.reason || 'Customer requested return',
      });
    }

    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (userRole === 'customer') {
      if (order.user_id !== userId) {
        throw new NotFoundError('Order not found');
      }
      const forbiddenStatuses: OrderStatus[] = [
        'CONFIRMED',
        'PACKED',
        'SHIPPED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
      ];
      if (forbiddenStatuses.includes(dto.status)) {
        throw new ForbiddenError(
          'Customers cannot update fulfillment status or mark orders as delivered',
        );
      }
    } else if (userRole === 'seller') {
      const items = await this.repos.order_items.findByOrderId(order.id);
      let authorized = false;
      for (const item of items) {
        const shopInfo = await this.sellerService.getShopSellerInfo(item.shop_id).catch(() => null);
        if (shopInfo && shopInfo.seller_user_id === userId) {
          authorized = true;
          break;
        }
      }
      if (!authorized) {
        throw new ForbiddenError('You do not own a shop in this order');
      }
    } else if (userRole === 'tailor') {
      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId !== userId) {
        throw new ForbiddenError('Tailor not assigned to this order');
      }
    } else if (userRole !== 'admin') {
      throw new ForbiddenError('Access denied');
    }

    const validTransitions: Record<OrderStatus, OrderStatus[]> = {
      PLACED: ['CONFIRMED', 'CANCELLED'],
      CONFIRMED: ['PACKED', 'CANCELLED'],
      PACKED: ['SHIPPED'],
      SHIPPED: ['OUT_FOR_DELIVERY'],
      OUT_FOR_DELIVERY: ['DELIVERED', 'SHIPPED'],
      DELIVERED: ['RETURN_REQUESTED'],
      RETURN_REQUESTED: ['RETURNED', 'DELIVERED'],
      RETURNED: ['REFUNDED'],
      CANCELLED: ['REFUNDED'],
      REFUNDED: [],
    };

    const allowedNext = validTransitions[order.status] ?? [];
    if (!allowedNext.includes(dto.status)) {
      throw new ValidationError(`Invalid status transition from ${order.status} to ${dto.status}`);
    }

    const updated = (await this.repos.orders.update(order.id, { status: dto.status })) ?? {
      ...order,
      status: dto.status,
    };

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `Order #${order.id} status updated to ${dto.status}${dto.reason ? ` (${dto.reason})` : ''}.`,
      delivery_status: 'sent',
    });

    return this.hydrateOrder(updated);
  }

  async updateStitchingProgress(
    userId: number,
    userRole: string,
    orderId: number,
    stitchingStatus: StitchingStatus,
  ): Promise<OrderDetailView> {
    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (order.order_type !== 'stitching') {
      throw new ValidationError('Order is not a custom stitching order');
    }

    if (userRole === 'tailor') {
      const tailorUserId = await this.stitchingService.getTailorUserIdForOrder(order.id);
      if (tailorUserId !== userId) {
        throw new ForbiddenError('Tailor not assigned to this order');
      }
    } else if (userRole !== 'admin') {
      throw new ForbiddenError('Access denied');
    }

    await this.repos.notifications.create({
      user_id: order.user_id,
      channel: 'sms',
      message: `Custom stitching order #${order.id} progress updated: ${stitchingStatus}.`,
      delivery_status: 'sent',
    });

    return this.hydrateOrder(order);
  }

  async getOrderInvoice(userId: number, orderId: number) {
    const detail = await this.getCustomerOrder(userId, orderId);
    const issuedAt = detail.order.created_at;
    return {
      invoice_number: `MSC-INV-${String(detail.order.id).padStart(6, '0')}`,
      issued_at: issuedAt,
      order_id: detail.order.id,
      status: detail.order.status,
      seller_name: detail.shop_name ?? 'My Style Closet',
      delivery_address: detail.address,
      currency: 'INR',
      line_items: detail.items.map((item) => ({
        title: item.title ?? `Item #${item.id}`,
        size: item.size ?? null,
        colour: item.colour ?? null,
        sku: item.sku ?? null,
        quantity: item.quantity,
        unit_price_paise: item.unit_price_paise,
        line_total_paise: item.line_subtotal_paise,
      })),
      subtotal_paise: detail.order.subtotal_paise,
      discount_paise: detail.order.discount_paise,
      delivery_paise: detail.order.delivery_paise,
      tax_paise: detail.order.tax_paise,
      total_paise: detail.order.total_paise,
    };
  }
}
