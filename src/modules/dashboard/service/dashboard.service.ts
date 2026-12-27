import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type OrderStatus,
  type Paise,
} from '../../../shared/index.ts';
import type {
  Order,
  Payout,
  Product,
  ProductVariant,
  Quotation,
  Seller,
} from '../../../shared/repository/entities.ts';
import type { DashboardRepositories } from '../repository/dashboard.repository.ts';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  type PackingSlipView,
  type SellerDashboardOrderItem,
  type SellerDashboardOrderView,
  type SellerDashboardView,
  type StockAlertItem,
  type TailorDashboardRequestItem,
  type TailorDashboardView,
  TDS_RATE_PERCENT,
  TDS_SECTION,
} from '../schema/dashboard.schema.ts';

const EXCLUDED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
]);

/**
 * 0.1% TDS under Section 194-O of the Income Tax Act (01_PRD.md §6.1).
 */
export function calculateTdsPaise(grossPaise: Paise): Paise {
  if (grossPaise <= 0) {
    return 0;
  }
  return Math.round((grossPaise * TDS_RATE_PERCENT) / 100);
}

export class DashboardService {
  private readonly repos: DashboardRepositories;

  constructor(repos: DashboardRepositories) {
    this.repos = repos;
  }

  private async getSellerByUserId(userId: number): Promise<Seller> {
    const sellers = await this.repos.sellers.findWhere((s) => s.user_id === userId);
    const seller = sellers[0];
    if (!seller) {
      throw new NotFoundError('Seller profile not found');
    }
    return seller;
  }

  async getSellerDashboard(
    userId: number,
    options?: { lowStockThreshold?: number },
  ): Promise<SellerDashboardView> {
    const seller = await this.getSellerByUserId(userId);
    return this.buildSellerDashboard(seller, options?.lowStockThreshold);
  }

  async getSellerDashboardBySellerId(
    sellerId: number,
    options?: { lowStockThreshold?: number },
  ): Promise<SellerDashboardView> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    return this.buildSellerDashboard(seller, options?.lowStockThreshold);
  }

  private async buildSellerDashboard(
    seller: Seller,
    thresholdInput?: number,
  ): Promise<SellerDashboardView> {
    const lowStockThreshold =
      thresholdInput !== undefined && thresholdInput >= 0
        ? thresholdInput
        : DEFAULT_LOW_STOCK_THRESHOLD;

    const [shops, bankAccounts, payoutsRaw] = await Promise.all([
      this.repos.shops.findWhere((s) => s.seller_id === seller.id),
      this.repos.bank_accounts.findWhere((b) => b.seller_id === seller.id),
      this.repos.payouts.findWhere((p) => p.seller_id === seller.id),
    ]);
    const shopIds = new Set(shops.map((s) => s.id));
    const shopById = new Map(shops.map((s) => [s.id, s]));

    const bankAccountMasked = bankAccounts[0]
      ? {
          account_ref_masked: `****${bankAccounts[0].account_ref.slice(-4)}`,
          upi_id: bankAccounts[0].upi_id,
        }
      : null;

    // Fetch seller products, order items, coupons, and variant inventory concurrently
    const [allProducts, sellerItems, shopOffersRaw, allVariants] = await Promise.all([
      this.repos.products.findWhere((p) => shopIds.has(p.shop_id)),
      this.repos.order_items.findWhere((item) => shopIds.has(item.shop_id)),
      this.repos.coupons.findWhere(
        (c) => c.funded_by === 'seller' && c.shop_id !== null && shopIds.has(c.shop_id!),
      ),
      this.repos.product_variants.findAll(),
    ]);
    const productById = new Map(allProducts.map((p) => [p.id, p]));
    const stockAlerts: StockAlertItem[] = [];

    const variantsByProduct = new Map<number, ProductVariant[]>();
    for (const variant of allVariants) {
      if (!productById.has(variant.product_id)) continue;
      const list = variantsByProduct.get(variant.product_id);
      if (list) {
        list.push(variant);
      } else {
        variantsByProduct.set(variant.product_id, [variant]);
      }
    }

    const variantMap = new Map<
      number,
      {
        id: number;
        product_id: number;
        size: string;
        colour: string;
        sku: string;
        stock: number;
      }
    >();

    for (const product of allProducts) {
      const variants = variantsByProduct.get(product.id) ?? [];
      const shop = shopById.get(product.shop_id);
      for (const variant of variants) {
        variantMap.set(variant.id, variant);
        if (variant.stock <= lowStockThreshold) {
          stockAlerts.push({
            variant_id: variant.id,
            product_id: product.id,
            product_title: product.title,
            shop_id: product.shop_id,
            shop_name: shop?.name ?? 'Shop',
            size: variant.size,
            colour: variant.colour,
            sku: variant.sku,
            stock: variant.stock,
            severity: variant.stock <= 0 ? 'out_of_stock' : 'low_stock',
          });
        }
      }
    }

    stockAlerts.sort((a, b) => a.stock - b.stock || a.product_title.localeCompare(b.product_title));

    // Aggregate order items belonging to this seller's shops
    const itemsByOrderId = new Map<number, typeof sellerItems>();
    for (const item of sellerItems) {
      const list = itemsByOrderId.get(item.order_id) ?? [];
      list.push(item);
      itemsByOrderId.set(item.order_id, list);
    }

    const orderEntries = Array.from(itemsByOrderId.entries());
    const allOrders = orderEntries.length > 0 ? await this.repos.orders.findAll() : [];
    const orderById = new Map<number, Order>(allOrders.map((o) => [o.id, o]));
    const fetchedOrders = orderEntries.map(([orderId]) => orderById.get(orderId) ?? null);
    const uniqueCustomerIds = Array.from(
      new Set(fetchedOrders.flatMap((ord) => (ord ? [ord.user_id] : []))),
    );
    const fetchedCustomers = await Promise.all(
      uniqueCustomerIds.map((custId) => this.repos.users.findById(custId).catch(() => null)),
    );
    const customerById = new Map<number, string>();
    for (const cust of fetchedCustomers) {
      if (cust) {
        customerById.set(cust.id, cust.name);
      }
    }

    const orderViews: SellerDashboardOrderView[] = [];
    let eligibleOrdersCount = 0;
    let deliveredOrdersCount = 0;
    let cancelledOrdersCount = 0;
    let returnedOrRefundedCount = 0;
    let grossSalesPaise = 0;
    let totalCommissionPaise = 0;
    let totalSellerDiscountPaise = 0;

    for (let idx = 0; idx < orderEntries.length; idx += 1) {
      const [, rawItems] = orderEntries[idx]!;
      const order = fetchedOrders[idx];
      if (!order) {
        continue;
      }

      const customerName = customerById.get(order.user_id) ?? 'Customer';
      const firstShopId = rawItems[0]?.shop_id ?? 0;
      const shop = shopById.get(firstShopId);

      const items: SellerDashboardOrderItem[] = rawItems.map((item) => {
        const variant = variantMap.get(item.variant_id);
        const product = variant ? productById.get(variant.product_id) : undefined;
        const lineTotal = item.quantity * item.unit_price_paise;
        return {
          id: item.id,
          variant_id: item.variant_id,
          product_id: variant?.product_id ?? null,
          title: product?.title ?? `Item #${item.variant_id}`,
          size: variant?.size ?? null,
          colour: variant?.colour ?? null,
          sku: variant?.sku ?? null,
          quantity: item.quantity,
          unit_price_paise: item.unit_price_paise,
          line_total_paise: lineTotal,
          commission_paise: item.commission_paise,
        };
      });

      const orderGross = items.reduce((sum, item) => sum + item.line_total_paise, 0);
      const orderCommission = items.reduce((sum, item) => sum + item.commission_paise, 0);
      const orderSellerDiscount = order.funded_by === 'seller' ? order.discount_paise : 0;
      const orderTds = EXCLUDED_ORDER_STATUSES.has(order.status)
        ? 0
        : calculateTdsPaise(orderGross);
      const orderNet = EXCLUDED_ORDER_STATUSES.has(order.status)
        ? 0
        : Math.max(0, orderGross - orderCommission - orderSellerDiscount - orderTds);

      if (order.status === 'CANCELLED') {
        cancelledOrdersCount += 1;
      } else if (order.status === 'RETURNED' || order.status === 'REFUNDED') {
        returnedOrRefundedCount += 1;
      } else {
        eligibleOrdersCount += 1;
        grossSalesPaise += orderGross;
        totalCommissionPaise += orderCommission;
        totalSellerDiscountPaise += orderSellerDiscount;
        if (order.status === 'DELIVERED') {
          deliveredOrdersCount += 1;
        }
      }

      orderViews.push({
        order_id: order.id,
        status: order.status,
        order_type: order.order_type ?? 'ready_made',
        shop_id: firstShopId,
        shop_name: shop?.name ?? 'Shop',
        customer_name: customerName,
        created_at: order.created_at,
        gross_paise: orderGross,
        commission_paise: orderCommission,
        seller_discount_paise: orderSellerDiscount,
        tds_paise: orderTds,
        net_paise: orderNet,
        funded_by: order.funded_by ?? null,
        items,
      });
    }

    orderViews.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const tdsDeductedPaise = calculateTdsPaise(grossSalesPaise);
    const netEarningsPaise =
      grossSalesPaise - totalCommissionPaise - totalSellerDiscountPaise - tdsDeductedPaise;

    const payouts = [...payoutsRaw].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const shopOffers = [...shopOffersRaw].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    return {
      seller: {
        id: seller.id,
        legal_name: seller.legal_name,
        gstin: seller.gstin,
        status: seller.status,
        commission_percent: seller.commission_percent,
      },
      shops,
      bank_account_masked: bankAccountMasked,
      earnings: {
        total_orders: orderViews.length,
        eligible_orders_count: eligibleOrdersCount,
        delivered_orders_count: deliveredOrdersCount,
        cancelled_orders_count: cancelledOrdersCount,
        returned_or_refunded_orders_count: returnedOrRefundedCount,
        gross_sales_paise: grossSalesPaise,
        commission_percent: seller.commission_percent,
        commission_paise: totalCommissionPaise,
        seller_discount_paise: totalSellerDiscountPaise,
        tds_rate_percent: TDS_RATE_PERCENT,
        tds_section: TDS_SECTION,
        tds_deducted_paise: tdsDeductedPaise,
        net_earnings_paise: netEarningsPaise,
      },
      orders: orderViews,
      stock_alerts: stockAlerts,
      low_stock_threshold: lowStockThreshold,
      payouts,
      shop_offers: shopOffers,
    };
  }

  async getSellerPackingSlip(userId: number, orderId: number): Promise<PackingSlipView> {
    const seller = await this.getSellerByUserId(userId);
    const shops = await this.repos.shops.findWhere((s) => s.seller_id === seller.id);
    const shopIds = new Set(shops.map((s) => s.id));
    const shopById = new Map(shops.map((s) => [s.id, s]));

    const order = await this.repos.orders.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    const orderItems = (await this.repos.order_items.findByOrderId(orderId)).filter((item) =>
      shopIds.has(item.shop_id),
    );
    if (orderItems.length === 0) {
      throw new ForbiddenError('This order does not belong to your shop');
    }

    const shop = shopById.get(orderItems[0]!.shop_id)!;
    const uniqueVariantIds = Array.from(new Set(orderItems.map((i) => i.variant_id)));
    const [customer, address, variants] = await Promise.all([
      this.repos.users.findById(order.user_id).catch(() => null),
      this.repos.addresses.findById(order.address_id).catch(() => null),
      Promise.all(uniqueVariantIds.map((vid) => this.repos.product_variants.findById(vid))),
    ]);

    const variantById = new Map<number, ProductVariant>();
    for (const v of variants) {
      if (v) variantById.set(v.id, v);
    }
    const uniqueProductIds = Array.from(
      new Set(variants.flatMap((v) => (v ? [v.product_id] : []))),
    );
    const products = await Promise.all(
      uniqueProductIds.map((pid) => this.repos.products.findById(pid)),
    );
    const productById = new Map<number, Product>();
    for (const p of products) {
      if (p) productById.set(p.id, p);
    }

    const items: PackingSlipView['items'] = orderItems.map((item) => {
      const variant = variantById.get(item.variant_id);
      const product = variant ? productById.get(variant.product_id) : undefined;
      return {
        title: product?.title ?? `Item #${item.variant_id}`,
        sku: variant?.sku ?? null,
        size: variant?.size ?? null,
        colour: variant?.colour ?? null,
        quantity: item.quantity,
        unit_price_paise: item.unit_price_paise,
        line_total_paise: item.quantity * item.unit_price_paise,
      };
    });

    const totalItemsQty = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalPaise = items.reduce((sum, item) => sum + item.line_total_paise, 0);

    return {
      order_id: order.id,
      order_status: order.status,
      generated_at: new Date().toISOString(),
      shop_name: shop.name,
      shop_address: shop.address,
      shop_city: shop.city,
      seller_legal_name: seller.legal_name,
      seller_gstin: seller.gstin,
      customer_name: customer?.name ?? 'Customer',
      shipping_address: address,
      items,
      total_items_qty: totalItemsQty,
      subtotal_paise: subtotalPaise,
    };
  }

  /**
   * Generates a payout statement for a seller based strictly on eligible DELIVERED order items.
   * Formula per 01_PRD.md §6.1 & 04_Database_Design.md §5:
   *   gross_paise = sum of delivered order items
   *   commission_paise = sum of item commission_paise
   *   tax_deducted_paise = TDS 0.1% (194-O) + seller_funded_discount
   *   net_paise = gross_paise - commission_paise - tax_deducted_paise
   */
  async generateSellerPayout(
    sellerId: number,
    actorUserId: number,
    options?: { includeAllEligibleStatuses?: boolean },
  ): Promise<Payout> {
    const seller = await this.requireSeller(sellerId);
    const dashboard = await this.buildSellerDashboard(seller);
    const ordersToSettle = dashboard.orders.filter((o) =>
      options?.includeAllEligibleStatuses
        ? !EXCLUDED_ORDER_STATUSES.has(o.status)
        : o.status === 'DELIVERED',
    );

    if (ordersToSettle.length === 0) {
      throw new ConflictError('No eligible delivered orders available for payout statement');
    }

    const grossPaise = ordersToSettle.reduce((sum, o) => sum + o.gross_paise, 0);
    const commissionPaise = ordersToSettle.reduce((sum, o) => sum + o.commission_paise, 0);
    const sellerDiscountPaise = ordersToSettle.reduce((sum, o) => sum + o.seller_discount_paise, 0);
    const tdsPaise = calculateTdsPaise(grossPaise);
    const taxAndDeductionsPaise = tdsPaise + sellerDiscountPaise;
    const netPaise = grossPaise - commissionPaise - taxAndDeductionsPaise;

    const payout = await this.repos.payouts.create({
      seller_id: sellerId,
      gross_paise: grossPaise,
      commission_paise: commissionPaise,
      tax_deducted_paise: taxAndDeductionsPaise,
      net_paise: netPaise,
      status: 'pending',
    });

    await this.repos.audit_logs.create({
      user_id: actorUserId,
      action: 'PAYOUT_STATEMENT_GENERATED',
      entity: 'payouts',
      entity_id: payout.id,
    });

    return payout;
  }

  async markPayoutPaid(payoutId: number, adminUserId: number): Promise<Payout> {
    const payout = await this.repos.payouts.findById(payoutId);
    if (!payout) {
      throw new NotFoundError('Payout statement not found');
    }
    if (payout.status === 'paid') {
      throw new ConflictError('Payout statement is already marked as paid');
    }

    const updated = await this.repos.payouts.update(payoutId, { status: 'paid' });
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'PAYOUT_MARKED_PAID',
      entity: 'payouts',
      entity_id: payoutId,
    });
    return updated!;
  }

  async getTailorDashboard(userId: number): Promise<TailorDashboardView> {
    const tailors = await this.repos.tailors.findWhere((t) => t.user_id === userId);
    const tailor = tailors[0];
    if (!tailor) {
      throw new NotFoundError('Tailor profile not found');
    }

    const [user, services, rawStitchRequests] = await Promise.all([
      this.repos.users.findById(userId),
      this.repos.tailor_services.findWhere((s) => s.tailor_id === tailor.id),
      this.repos.stitch_requests.findByTailorId(tailor.id),
    ]);
    const stitchRequests = [...rawStitchRequests].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const uniqueCustomerIds = Array.from(new Set(stitchRequests.map((r) => r.user_id)));
    const [customers, allQuotations] =
      stitchRequests.length > 0
        ? await Promise.all([
            Promise.all(
              uniqueCustomerIds.map((cid) => this.repos.users.findById(cid).catch(() => null)),
            ),
            this.repos.quotations.findAll(),
          ])
        : [[], []];
    const customerNameById = new Map<number, string>();
    for (const c of customers) {
      if (c) {
        customerNameById.set(c.id, c.name);
      }
    }
    const quotesByRequestId = new Map<number, Quotation[]>();
    for (const q of allQuotations) {
      const list = quotesByRequestId.get(q.stitch_request_id);
      if (list) {
        list.push(q);
      } else {
        quotesByRequestId.set(q.stitch_request_id, [q]);
      }
    }

    const statusCounts: Record<string, number> = {};
    const requestItems: TailorDashboardRequestItem[] = [];
    let pendingQuotesCount = 0;
    let activeJobsCount = 0;
    let completedJobsCount = 0;
    let grossEarningsPaise = 0;

    for (const req of stitchRequests) {
      statusCounts[req.status] = (statusCounts[req.status] ?? 0) + 1;
      const customerName = customerNameById.get(req.user_id) ?? 'Customer';
      const quotes = [...(quotesByRequestId.get(req.id) ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      const acceptedQuote = quotes.find((q) => q.status === 'accepted') ?? null;
      const latestQuote = acceptedQuote ?? quotes[0] ?? null;

      if (req.status === 'QUOTE_REQUESTED') {
        pendingQuotesCount += 1;
      } else if (req.status === 'READY') {
        completedJobsCount += 1;
      } else if (
        req.status === 'ACCEPTED' ||
        req.status === 'CUTTING' ||
        req.status === 'STITCHING' ||
        req.status === 'QUALITY_CHECK'
      ) {
        activeJobsCount += 1;
      }

      if (acceptedQuote) {
        grossEarningsPaise += acceptedQuote.price_paise;
      }

      const latestAdvancePaise = latestQuote ? Math.round(latestQuote.price_paise * 0.5) : null;
      const latestBalancePaise =
        latestQuote && latestAdvancePaise !== null
          ? latestQuote.price_paise - latestAdvancePaise
          : null;

      requestItems.push({
        stitch_request_id: req.id,
        customer_name: customerName,
        fabric_source: req.fabric_source,
        status: req.status,
        latest_quotation_id: latestQuote?.id ?? null,
        latest_quotation_status: latestQuote?.status ?? null,
        quoted_price_paise: latestQuote?.price_paise ?? null,
        advance_paise: latestAdvancePaise,
        balance_paise: latestBalancePaise,
        promised_date: latestQuote?.promised_date ?? null,
        created_at: req.created_at,
      });
    }

    const commissionPercent = 10;
    const commissionPaise = Math.round((grossEarningsPaise * commissionPercent) / 100);
    const tdsDeductedPaise = calculateTdsPaise(grossEarningsPaise);
    const netEarningsPaise = grossEarningsPaise - commissionPaise - tdsDeductedPaise;

    return {
      tailor,
      name: user?.name ?? 'Tailor',
      services: services.sort((a, b) => a.id - b.id),
      earnings: {
        total_requests: stitchRequests.length,
        pending_quotes_count: pendingQuotesCount,
        active_jobs_count: activeJobsCount,
        completed_jobs_count: completedJobsCount,
        gross_earnings_paise: grossEarningsPaise,
        commission_percent: commissionPercent,
        commission_paise: commissionPaise,
        tds_rate_percent: TDS_RATE_PERCENT,
        tds_section: TDS_SECTION,
        tds_deducted_paise: tdsDeductedPaise,
        net_earnings_paise: netEarningsPaise,
      },
      requests: requestItems,
      status_counts: statusCounts,
    };
  }

  async createSellerPromotion(
    sellerUserId: number,
    input: { title: string; image_url: string; target_url?: string | null },
  ) {
    if (!this.repos.banners) {
      throw new NotFoundError('Promotion banner repository is not configured');
    }
    const [seller] = await this.repos.sellers.findWhere((s) => s.user_id === sellerUserId);
    if (!seller || seller.status !== 'approved') {
      throw new ForbiddenError('Only approved sellers can purchase promotion slots');
    }
    const banner = await this.repos.banners.create({
      title: input.title.trim(),
      image_url: input.image_url.trim(),
      target_url: input.target_url?.trim() || null,
      is_paid: true,
      active: true,
    });
    await this.repos.audit_logs.create({
      user_id: sellerUserId,
      action: 'seller_promotion_purchased',
      entity: 'banners',
      entity_id: banner.id,
    });
    return banner;
  }

  private async requireSeller(sellerId: number): Promise<Seller> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    return seller;
  }
}
