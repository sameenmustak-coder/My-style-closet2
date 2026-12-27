import {
  ConflictError,
  NotFoundError,
  type OrderStatus,
  type PaymentStatus,
} from '../../../shared/index.ts';
import type {
  Coupon,
  Product,
  Review,
  Seller,
  Tailor,
} from '../../../shared/repository/entities.ts';
import type { AdminRepositories } from '../repository/admin.repository.ts';
import type {
  AdminCustomerRow,
  AdminOverviewPayload,
  AdminProductRow,
  AdminReportsView,
  AuditLogEntryView,
  CommissionSettingsView,
  DisputeItemView,
  OperationsMonitorView,
  PendingApprovalsView,
} from '../schema/admin.schema.ts';

const EXCLUDED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
]);

const DEFAULT_COMMISSION_KEY = 'default_commission_percent';
const CATEGORY_COMMISSION_PREFIX = 'category_commission_';
const PLATFORM_SELLER_LEGAL_NAME = 'My Style Closet Platform';
const PLATFORM_SHOP_NAME = 'My Style Closet Official';

export class AdminService {
  private readonly repos: AdminRepositories;

  constructor(repos: AdminRepositories) {
    this.repos = repos;
  }

  private async logAction(
    adminUserId: number,
    action: string,
    entity: string,
    entityId: number,
  ): Promise<void> {
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action,
      entity,
      entity_id: entityId,
    });
  }

  private async upsertSetting(key: string, value: string): Promise<number> {
    const existing = await this.repos.settings.findByKey(key);
    if (existing) {
      await this.repos.settings.update(existing.id, { value });
      return existing.id;
    }
    const created = await this.repos.settings.create({ key, value });
    return created.id;
  }

  // ADM-01: Approvals overview (sellers & tailors)
  async listPendingApprovals(): Promise<PendingApprovalsView> {
    const sellers = await this.repos.sellers.findWhere((s) => s.status === 'pending');
    const tailors = await this.repos.tailors.findWhere((t) => t.status === 'pending');
    return { sellers, tailors };
  }

  async approveSeller(adminUserId: number, sellerId: number): Promise<Seller> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    const updated = (await this.repos.sellers.update(sellerId, { status: 'approved' }))!;
    await this.logAction(adminUserId, 'ADMIN_APPROVE_SELLER', 'sellers', sellerId);
    return updated;
  }

  async rejectSeller(adminUserId: number, sellerId: number, reason?: string): Promise<Seller> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    const updated = (await this.repos.sellers.update(sellerId, { status: 'rejected' }))!;
    await this.logAction(
      adminUserId,
      reason ? `ADMIN_REJECT_SELLER:${reason.slice(0, 60)}` : 'ADMIN_REJECT_SELLER',
      'sellers',
      sellerId,
    );
    return updated;
  }

  async suspendSeller(adminUserId: number, sellerId: number, reason?: string): Promise<Seller> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    const updated = (await this.repos.sellers.update(sellerId, { status: 'suspended' }))!;
    await this.logAction(
      adminUserId,
      reason ? `ADMIN_SUSPEND_SELLER:${reason.slice(0, 60)}` : 'ADMIN_SUSPEND_SELLER',
      'sellers',
      sellerId,
    );
    return updated;
  }

  async approveTailor(adminUserId: number, tailorId: number): Promise<Tailor> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor) {
      throw new NotFoundError('Tailor not found');
    }
    const updated = (await this.repos.tailors.update(tailorId, { status: 'approved' }))!;
    await this.logAction(adminUserId, 'ADMIN_APPROVE_TAILOR', 'tailors', tailorId);
    return updated;
  }

  async rejectTailor(adminUserId: number, tailorId: number, reason?: string): Promise<Tailor> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor) {
      throw new NotFoundError('Tailor not found');
    }
    const updated = (await this.repos.tailors.update(tailorId, { status: 'rejected' }))!;
    await this.logAction(
      adminUserId,
      reason ? `ADMIN_REJECT_TAILOR:${reason.slice(0, 60)}` : 'ADMIN_REJECT_TAILOR',
      'tailors',
      tailorId,
    );
    return updated;
  }

  async suspendTailor(adminUserId: number, tailorId: number, reason?: string): Promise<Tailor> {
    const tailor = await this.repos.tailors.findById(tailorId);
    if (!tailor) {
      throw new NotFoundError('Tailor not found');
    }
    const updated = (await this.repos.tailors.update(tailorId, { status: 'suspended' }))!;
    await this.logAction(
      adminUserId,
      reason ? `ADMIN_SUSPEND_TAILOR:${reason.slice(0, 60)}` : 'ADMIN_SUSPEND_TAILOR',
      'tailors',
      tailorId,
    );
    return updated;
  }

  // ADM-03: Commission settings (global, per category, per seller)
  async getCommissionSettings(): Promise<CommissionSettingsView> {
    const [allSettings, categories, sellers] = await Promise.all([
      this.repos.settings.findAll(),
      this.repos.categories.findAll(),
      this.repos.sellers.findAll(),
    ]);

    const settingsByKey = new Map(allSettings.map((s) => [s.key, s.value]));
    const defaultRaw = settingsByKey.get(DEFAULT_COMMISSION_KEY);
    const defaultCommissionPercent = defaultRaw !== undefined ? Number(defaultRaw) : 10;

    const categoryCommissions: CommissionSettingsView['category_commissions'] = [];
    for (const cat of categories) {
      const val = settingsByKey.get(`${CATEGORY_COMMISSION_PREFIX}${cat.id}`);
      if (val !== undefined) {
        categoryCommissions.push({
          category_id: cat.id,
          category_name: cat.name,
          commission_percent: Number(val),
        });
      }
    }

    const sellerCommissions = sellers.map((s) => ({
      seller_id: s.id,
      legal_name: s.legal_name,
      status: s.status,
      commission_percent: s.commission_percent,
    }));

    return {
      default_commission_percent: Number.isFinite(defaultCommissionPercent)
        ? defaultCommissionPercent
        : 10,
      category_commissions: categoryCommissions,
      seller_commissions: sellerCommissions,
    };
  }

  async setDefaultCommission(adminUserId: number, percent: number) {
    const id = await this.upsertSetting(DEFAULT_COMMISSION_KEY, String(percent));
    await this.logAction(adminUserId, 'ADMIN_SET_DEFAULT_COMMISSION', 'settings', id);
    return { key: DEFAULT_COMMISSION_KEY, commission_percent: percent };
  }

  async setCategoryCommission(adminUserId: number, categoryId: number, percent: number) {
    const category = await this.repos.categories.findById(categoryId);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    const key = `${CATEGORY_COMMISSION_PREFIX}${categoryId}`;
    const id = await this.upsertSetting(key, String(percent));
    await this.logAction(adminUserId, 'ADMIN_SET_CATEGORY_COMMISSION', 'categories', categoryId);
    return { setting_id: id, category_id: categoryId, commission_percent: percent };
  }

  async setSellerCommission(adminUserId: number, sellerId: number, percent: number) {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    const updated = (await this.repos.sellers.update(sellerId, {
      commission_percent: percent,
    }))!;
    await this.logAction(adminUserId, 'ADMIN_SET_SELLER_COMMISSION', 'sellers', sellerId);
    return updated;
  }

  // ADM-04: Offers overview
  async listOffers(): Promise<Coupon[]> {
    const coupons = await this.repos.coupons.findAll();
    return coupons.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  // ADM-05: Orders, payments, refunds and shipments monitor
  async getOperationsMonitor(): Promise<OperationsMonitorView> {
    const [orders, payments, refunds, shipments] = await Promise.all([
      this.repos.orders.findAll(),
      this.repos.payments.findAll(),
      this.repos.refunds.findAll(),
      this.repos.shipments.findAll(),
    ]);

    const orderStatusCounts: Partial<Record<OrderStatus, number>> = {};
    for (const o of orders) {
      orderStatusCounts[o.status] = (orderStatusCounts[o.status] ?? 0) + 1;
    }

    const paymentStatusCounts: Partial<Record<PaymentStatus, number>> = {};
    let paidPayments = 0;
    let failedPayments = 0;
    for (const p of payments) {
      paymentStatusCounts[p.status] = (paymentStatusCounts[p.status] ?? 0) + 1;
      if (p.status === 'paid') paidPayments += 1;
      if (p.status === 'failed') failedPayments += 1;
    }

    const sortDesc = <T extends { created_at: string }>(arr: T[]) =>
      [...arr].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return {
      summary: {
        total_orders: orders.length,
        total_payments: payments.length,
        paid_payments: paidPayments,
        failed_payments: failedPayments,
        total_refunds: refunds.length,
        total_shipments: shipments.length,
        order_status_counts: orderStatusCounts,
        payment_status_counts: paymentStatusCounts,
      },
      orders: sortDesc(orders),
      payments: sortDesc(payments),
      refunds: sortDesc(refunds),
      shipments: sortDesc(shipments),
    };
  }

  // ADM-06: Disputes, returns & rework resolution
  async listDisputes(): Promise<DisputeItemView[]> {
    const requests = await this.repos.return_requests.findAll();
    if (requests.length === 0) {
      return [];
    }

    const uniqueOrderIds = Array.from(new Set(requests.map((r) => r.order_id)));
    const uniqueUserIds = Array.from(new Set(requests.map((r) => r.user_id)));

    const [orders, users] = await Promise.all([
      Promise.all(uniqueOrderIds.map((oid) => this.repos.orders.findById(oid))),
      Promise.all(uniqueUserIds.map((uid) => this.repos.users.findById(uid).catch(() => null))),
    ]);

    const orderById = new Map<number, (typeof orders)[number]>();
    for (const o of orders) {
      if (o) orderById.set(o.id, o);
    }
    const userById = new Map<number, (typeof users)[number]>();
    for (const u of users) {
      if (u) userById.set(u.id, u);
    }

    const results: DisputeItemView[] = requests.map((req) => {
      const order = orderById.get(req.order_id);
      const user = userById.get(req.user_id);
      return {
        ...req,
        order_status: order?.status ?? null,
        order_total_paise: order?.total_paise ?? null,
        customer_name: user?.name ?? 'Customer',
      };
    });

    return results.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  async resolveDispute(
    adminUserId: number,
    returnRequestId: number,
    input: {
      decision: 'refund' | 'rework' | 'reject';
      reason?: string;
      refund_amount_paise?: number;
    },
  ): Promise<DisputeItemView> {
    const request = await this.repos.return_requests.findById(returnRequestId);
    if (!request) {
      throw new NotFoundError('Return or dispute request not found');
    }
    if (
      request.status === 'resolved_refund' ||
      request.status === 'resolved_rework' ||
      request.status === 'rejected'
    ) {
      throw new ConflictError('Dispute request has already been resolved');
    }

    const order = await this.repos.orders.findById(request.order_id);
    let refundId = request.refund_id;
    let nextStatus = 'rejected';

    if (input.decision === 'refund') {
      nextStatus = 'resolved_refund';
      const payments = await this.repos.payments.findByOrderId(request.order_id);
      const paidPayment = payments.find((p) => p.status === 'paid') ?? payments[0];
      if (paidPayment) {
        const amountPaise =
          input.refund_amount_paise ?? order?.total_paise ?? paidPayment.amount_paise;
        const refund = await this.repos.refunds.create({
          payment_id: paidPayment.id,
          amount_paise: amountPaise,
          reason: input.reason ?? `Admin dispute refund for order #${request.order_id}`,
          status: 'processed',
        });
        refundId = refund.id;
        await this.repos.payments.update(paidPayment.id, { status: 'refunded' });
      }
      if (order) {
        await this.repos.orders.update(order.id, { status: 'REFUNDED' });
      }
    } else if (input.decision === 'rework') {
      nextStatus = 'resolved_rework';
      if (order) {
        await this.repos.orders.update(order.id, { status: 'CONFIRMED' });
      }
    } else if (order && order.status === 'RETURN_REQUESTED') {
      await this.repos.orders.update(order.id, { status: 'DELIVERED' });
    }

    const updated = (await this.repos.return_requests.update(returnRequestId, {
      status: nextStatus,
      refund_id: refundId,
    }))!;

    await this.logAction(
      adminUserId,
      `ADMIN_RESOLVE_DISPUTE:${input.decision}`,
      'return_requests',
      returnRequestId,
    );

    const updatedOrder = await this.repos.orders.findById(request.order_id);
    const user = await this.repos.users.findById(request.user_id).catch(() => null);
    return {
      ...updated,
      order_status: updatedOrder?.status ?? null,
      order_total_paise: updatedOrder?.total_paise ?? null,
      customer_name: user?.name ?? 'Customer',
    };
  }

  // ADM-07: Product & review moderation
  async listFlaggedReviews(): Promise<Review[]> {
    return this.repos.reviews.findWhere((r) => Boolean(r.abuse_reported));
  }

  async moderateProduct(
    adminUserId: number,
    productId: number,
    status: 'active' | 'hidden' | 'draft',
  ): Promise<Product> {
    const product = await this.repos.products.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    const updated = (await this.repos.products.update(productId, { status }))!;
    await this.logAction(adminUserId, `ADMIN_MODERATE_PRODUCT:${status}`, 'products', productId);
    return updated;
  }

  async moderateReview(
    adminUserId: number,
    reviewId: number,
    action: 'approve' | 'remove',
  ): Promise<{ id: number; action: 'approve' | 'remove'; removed: boolean }> {
    const review = await this.repos.reviews.findById(reviewId);
    if (!review) {
      throw new NotFoundError('Review not found');
    }
    if (action === 'remove') {
      await this.repos.reviews.update(reviewId, {
        comment: '[Removed by moderator]',
        abuse_reported: false,
      });
    } else {
      await this.repos.reviews.update(reviewId, { abuse_reported: false });
    }
    await this.logAction(adminUserId, `ADMIN_MODERATE_REVIEW:${action}`, 'reviews', reviewId);
    return { id: reviewId, action, removed: action === 'remove' };
  }

  // ADM-08: Reports & analytics
  async getReports(): Promise<AdminReportsView> {
    const [
      orders,
      orderItems,
      shops,
      sellers,
      tailors,
      refunds,
      payouts,
      coupons,
      disputes,
      reviews,
    ] = await Promise.all([
      this.repos.orders.findAll(),
      this.repos.order_items.findAll(),
      this.repos.shops.findAll(),
      this.repos.sellers.findAll(),
      this.repos.tailors.findAll(),
      this.repos.refunds.findAll(),
      this.repos.payouts.findAll(),
      this.repos.coupons.findAll(),
      this.repos.return_requests.findAll(),
      this.repos.reviews.findAll(),
    ]);

    const shopToSeller = new Map(shops.map((s) => [s.id, s.seller_id]));
    const sellerById = new Map(sellers.map((s) => [s.id, s]));
    const orderById = new Map(orders.map((o) => [o.id, o]));

    let eligibleOrders = 0;
    let deliveredOrders = 0;
    let cancelledOrders = 0;
    let returnedOrRefundedOrders = 0;
    let grossSalesPaise = 0;

    for (const o of orders) {
      if (o.status === 'CANCELLED') {
        cancelledOrders += 1;
      } else if (o.status === 'RETURNED' || o.status === 'REFUNDED') {
        returnedOrRefundedOrders += 1;
      } else {
        eligibleOrders += 1;
        grossSalesPaise += o.subtotal_paise;
        if (o.status === 'DELIVERED') deliveredOrders += 1;
      }
    }

    let platformCommissionPaise = 0;
    const sellerAgg = new Map<number, { orders: Set<number>; gross: number; commission: number }>();

    for (const item of orderItems) {
      const order = orderById.get(item.order_id);
      if (!order || EXCLUDED_ORDER_STATUSES.has(order.status)) {
        continue;
      }
      platformCommissionPaise += item.commission_paise;
      const sellerId = shopToSeller.get(item.shop_id);
      if (sellerId !== undefined) {
        const entry = sellerAgg.get(sellerId) ?? {
          orders: new Set<number>(),
          gross: 0,
          commission: 0,
        };
        entry.orders.add(order.id);
        entry.gross += item.quantity * item.unit_price_paise;
        entry.commission += item.commission_paise;
        sellerAgg.set(sellerId, entry);
      }
    }

    const topSellers = Array.from(sellerAgg.entries())
      .map(([sellerId, agg]) => ({
        seller_id: sellerId,
        legal_name: sellerById.get(sellerId)?.legal_name ?? `Seller #${sellerId}`,
        orders_count: agg.orders.size,
        gross_sales_paise: agg.gross,
        commission_paise: agg.commission,
      }))
      .sort((a, b) => b.gross_sales_paise - a.gross_sales_paise)
      .slice(0, 10);

    const totalRefundedPaise = refunds.reduce((sum, r) => sum + r.amount_paise, 0);
    const pendingPayoutsPaise = payouts
      .filter((p) => p.status === 'pending')
      .reduce((sum, p) => sum + p.net_paise, 0);
    const paidPayoutsPaise = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.net_paise, 0);

    const returnRatePercent =
      orders.length > 0 ? Math.round((returnedOrRefundedOrders / orders.length) * 10000) / 100 : 0;

    return {
      sales: {
        total_orders: orders.length,
        eligible_orders: eligibleOrders,
        delivered_orders: deliveredOrders,
        cancelled_orders: cancelledOrders,
        returned_or_refunded_orders: returnedOrRefundedOrders,
        gross_sales_paise: grossSalesPaise,
        platform_commission_paise: platformCommissionPaise,
        total_refunded_paise: totalRefundedPaise,
        return_rate_percent: returnRatePercent,
        pending_payouts_paise: pendingPayoutsPaise,
        paid_payouts_paise: paidPayoutsPaise,
      },
      top_sellers: topSellers,
      offers_count: coupons.length,
      pending_seller_approvals: sellers.filter((s) => s.status === 'pending').length,
      pending_tailor_approvals: tailors.filter((t) => t.status === 'pending').length,
      open_disputes_count: disputes.filter(
        (d) =>
          d.status !== 'resolved_refund' &&
          d.status !== 'resolved_rework' &&
          d.status !== 'rejected',
      ).length,
      flagged_reviews_count: reviews.filter((r) => Boolean(r.abuse_reported)).length,
    };
  }

  // ADM-09: Manage platform's own products
  private async getOrCreatePlatformShop(adminUserId: number) {
    const existingShops = await this.repos.shops.findWhere((s) => s.name === PLATFORM_SHOP_NAME);
    if (existingShops[0]) {
      return existingShops[0];
    }

    const existingSellers = await this.repos.sellers.findWhere(
      (s) => s.legal_name === PLATFORM_SELLER_LEGAL_NAME,
    );
    const platformSeller =
      existingSellers[0] ??
      (await this.repos.sellers.create({
        user_id: adminUserId,
        legal_name: PLATFORM_SELLER_LEGAL_NAME,
        gstin: null,
        pan: null,
        status: 'approved',
        commission_percent: 0,
      }));

    return this.repos.shops.create({
      seller_id: platformSeller.id,
      name: PLATFORM_SHOP_NAME,
      city: 'Gokak',
      address: 'My Style Closet HQ',
      logo_url: null,
      active: true,
      is_platform_owned: true,
    });
  }

  async listPlatformProducts(): Promise<Product[]> {
    const shops = await this.repos.shops.findWhere((s) => s.name === PLATFORM_SHOP_NAME);
    if (!shops[0]) {
      return [];
    }
    return this.repos.products.findWhere((p) => p.shop_id === shops[0]!.id);
  }

  async createPlatformProduct(
    adminUserId: number,
    input: {
      category_id: number;
      title: string;
      description: string;
      price_paise: number;
      mrp_paise: number;
      gst_percent?: number;
      stitching_available?: boolean;
      status?: 'draft' | 'active' | 'hidden';
      size?: string;
      colour?: string;
      sku: string;
      stock?: number;
    },
  ) {
    const category = await this.repos.categories.findById(input.category_id);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    const shop = await this.getOrCreatePlatformShop(adminUserId);
    const product = await this.repos.products.create({
      shop_id: shop.id,
      category_id: input.category_id,
      title: input.title,
      description: input.description,
      price_paise: input.price_paise,
      mrp_paise: input.mrp_paise,
      gst_percent: input.gst_percent ?? 5,
      stitching_available: input.stitching_available ?? false,
      status: input.status ?? 'active',
    });
    const variant = await this.repos.product_variants.create({
      product_id: product.id,
      size: input.size ?? 'M',
      colour: input.colour ?? 'Maroon',
      sku: input.sku,
      stock: input.stock ?? 10,
    });
    await this.logAction(adminUserId, 'ADMIN_CREATE_PLATFORM_PRODUCT', 'products', product.id);
    return { product, variant };
  }

  // ADM-10: Audit log query
  async listAuditLogs(filters?: {
    action?: string;
    entity?: string;
    userId?: number;
    limit?: number;
  }): Promise<AuditLogEntryView[]> {
    const logs = await this.repos.audit_logs.findAll();
    const users = await this.repos.users.findAll();
    const userById = new Map(users.map((u) => [u.id, u]));

    const filtered = logs
      .filter((log) => {
        if (filters?.action && !log.action.toLowerCase().includes(filters.action.toLowerCase())) {
          return false;
        }
        if (filters?.entity && log.entity !== filters.entity) {
          return false;
        }
        if (filters?.userId !== undefined && log.user_id !== filters.userId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const limit = filters?.limit && filters.limit > 0 ? Math.min(filters.limit, 500) : 200;
    return filtered.slice(0, limit).map((log) => {
      const actor = userById.get(log.user_id);
      return {
        ...log,
        actor_name: actor?.name ?? `User #${log.user_id}`,
        actor_role: actor?.role ?? 'unknown',
      };
    });
  }

  async getOverview(): Promise<AdminOverviewPayload> {
    const [
      users,
      sellers,
      shops,
      tailors,
      categories,
      products,
      reviews,
      orders,
      orderItems,
      payments,
      refunds,
      shipments,
      disputeRequests,
      coupons,
      payouts,
      allSettings,
      logs,
    ] = await Promise.all([
      this.repos.users.findAll(),
      this.repos.sellers.findAll(),
      this.repos.shops.findAll(),
      this.repos.tailors.findAll(),
      this.repos.categories.findAll(),
      this.repos.products.findAll(),
      this.repos.reviews.findAll(),
      this.repos.orders.findAll(),
      this.repos.order_items.findAll(),
      this.repos.payments.findAll(),
      this.repos.refunds.findAll(),
      this.repos.shipments.findAll(),
      this.repos.return_requests.findAll(),
      this.repos.coupons.findAll(),
      this.repos.payouts.findAll(),
      this.repos.settings.findAll(),
      this.repos.audit_logs.findAll(),
    ]);

    const userById = new Map(users.map((u) => [u.id, u]));
    const orderById = new Map(orders.map((o) => [o.id, o]));
    const shopToSeller = new Map(shops.map((s) => [s.id, s.seller_id]));
    const sellerById = new Map(sellers.map((s) => [s.id, s]));
    const settingsByKey = new Map(allSettings.map((s) => [s.key, s.value]));

    const approvals: PendingApprovalsView = {
      sellers: sellers.filter((s) => s.status === 'pending'),
      tailors: tailors.filter((t) => t.status === 'pending'),
    };

    const defaultRaw = settingsByKey.get(DEFAULT_COMMISSION_KEY);
    const defaultCommissionPercent = defaultRaw !== undefined ? Number(defaultRaw) : 10;
    const categoryCommissions: CommissionSettingsView['category_commissions'] = [];
    for (const cat of categories) {
      const val = settingsByKey.get(`${CATEGORY_COMMISSION_PREFIX}${cat.id}`);
      if (val !== undefined) {
        categoryCommissions.push({
          category_id: cat.id,
          category_name: cat.name,
          commission_percent: Number(val),
        });
      }
    }
    const commission: CommissionSettingsView = {
      default_commission_percent: Number.isFinite(defaultCommissionPercent)
        ? defaultCommissionPercent
        : 10,
      category_commissions: categoryCommissions,
      seller_commissions: sellers.map((s) => ({
        seller_id: s.id,
        legal_name: s.legal_name,
        status: s.status,
        commission_percent: s.commission_percent,
      })),
    };

    const sortedOffers = [...coupons].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const orderStatusCounts: Partial<Record<OrderStatus, number>> = {};
    let eligibleOrders = 0;
    let deliveredOrders = 0;
    let cancelledOrders = 0;
    let returnedOrRefundedOrders = 0;
    let grossSalesPaise = 0;
    for (const o of orders) {
      orderStatusCounts[o.status] = (orderStatusCounts[o.status] ?? 0) + 1;
      if (o.status === 'CANCELLED') {
        cancelledOrders += 1;
      } else if (o.status === 'RETURNED' || o.status === 'REFUNDED') {
        returnedOrRefundedOrders += 1;
      } else {
        eligibleOrders += 1;
        grossSalesPaise += o.subtotal_paise;
        if (o.status === 'DELIVERED') deliveredOrders += 1;
      }
    }

    const paymentStatusCounts: Partial<Record<PaymentStatus, number>> = {};
    let paidPayments = 0;
    let failedPayments = 0;
    for (const p of payments) {
      paymentStatusCounts[p.status] = (paymentStatusCounts[p.status] ?? 0) + 1;
      if (p.status === 'paid') paidPayments += 1;
      if (p.status === 'failed') failedPayments += 1;
    }

    const sortDesc = <T extends { created_at: string }>(arr: T[]) =>
      [...arr].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const monitor: OperationsMonitorView = {
      summary: {
        total_orders: orders.length,
        total_payments: payments.length,
        paid_payments: paidPayments,
        failed_payments: failedPayments,
        total_refunds: refunds.length,
        total_shipments: shipments.length,
        order_status_counts: orderStatusCounts,
        payment_status_counts: paymentStatusCounts,
      },
      orders: sortDesc(orders),
      payments: sortDesc(payments),
      refunds: sortDesc(refunds),
      shipments: sortDesc(shipments),
    };

    const disputes: DisputeItemView[] = sortDesc(
      disputeRequests.map((req) => {
        const order = orderById.get(req.order_id);
        const user = userById.get(req.user_id);
        return {
          ...req,
          order_status: order?.status ?? null,
          order_total_paise: order?.total_paise ?? null,
          customer_name: user?.name ?? 'Customer',
        };
      }),
    );

    let platformCommissionPaise = 0;
    const sellerAgg = new Map<number, { orders: Set<number>; gross: number; commission: number }>();
    for (const item of orderItems) {
      const order = orderById.get(item.order_id);
      if (!order || EXCLUDED_ORDER_STATUSES.has(order.status)) {
        continue;
      }
      platformCommissionPaise += item.commission_paise;
      const sellerId = shopToSeller.get(item.shop_id);
      if (sellerId !== undefined) {
        const entry = sellerAgg.get(sellerId) ?? {
          orders: new Set<number>(),
          gross: 0,
          commission: 0,
        };
        entry.orders.add(order.id);
        entry.gross += item.quantity * item.unit_price_paise;
        entry.commission += item.commission_paise;
        sellerAgg.set(sellerId, entry);
      }
    }

    const topSellers = Array.from(sellerAgg.entries())
      .map(([sellerId, agg]) => ({
        seller_id: sellerId,
        legal_name: sellerById.get(sellerId)?.legal_name ?? `Seller #${sellerId}`,
        orders_count: agg.orders.size,
        gross_sales_paise: agg.gross,
        commission_paise: agg.commission,
      }))
      .sort((a, b) => b.gross_sales_paise - a.gross_sales_paise)
      .slice(0, 10);

    const totalRefundedPaise = refunds.reduce((sum, r) => sum + r.amount_paise, 0);
    const pendingPayoutsPaise = payouts
      .filter((p) => p.status === 'pending')
      .reduce((sum, p) => sum + p.net_paise, 0);
    const paidPayoutsPaise = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.net_paise, 0);
    const returnRatePercent =
      orders.length > 0 ? Math.round((returnedOrRefundedOrders / orders.length) * 10000) / 100 : 0;

    const flaggedReviews = reviews.filter((r) => Boolean(r.abuse_reported));
    const reports: AdminReportsView = {
      sales: {
        total_orders: orders.length,
        eligible_orders: eligibleOrders,
        delivered_orders: deliveredOrders,
        cancelled_orders: cancelledOrders,
        returned_or_refunded_orders: returnedOrRefundedOrders,
        gross_sales_paise: grossSalesPaise,
        platform_commission_paise: platformCommissionPaise,
        total_refunded_paise: totalRefundedPaise,
        return_rate_percent: returnRatePercent,
        pending_payouts_paise: pendingPayoutsPaise,
        paid_payouts_paise: paidPayoutsPaise,
      },
      top_sellers: topSellers,
      offers_count: coupons.length,
      pending_seller_approvals: approvals.sellers.length,
      pending_tailor_approvals: approvals.tailors.length,
      open_disputes_count: disputeRequests.filter(
        (d) =>
          d.status !== 'resolved_refund' &&
          d.status !== 'resolved_rework' &&
          d.status !== 'rejected',
      ).length,
      flagged_reviews_count: flaggedReviews.length,
    };

    const platformShop = shops.find((s) => s.name === PLATFORM_SHOP_NAME);
    const platformProducts = platformShop
      ? products.filter((p) => p.shop_id === platformShop.id)
      : [];

    const auditLogs: AuditLogEntryView[] = sortDesc(logs)
      .slice(0, 100)
      .map((log) => {
        const actor = userById.get(log.user_id);
        return {
          ...log,
          actor_name: actor?.name ?? `User #${log.user_id}`,
          actor_role: actor?.role ?? 'unknown',
        };
      });

    return {
      approvals,
      commission,
      offers: sortedOffers,
      monitor,
      disputes,
      reports,
      flagged_reviews: flaggedReviews,
      platform_products: platformProducts,
      audit_logs: auditLogs,
    };
  }

  async listCustomers(): Promise<AdminCustomerRow[]> {
    const [users, orders] = await Promise.all([
      this.repos.users.findWhere((u) => u.role === 'customer'),
      this.repos.orders.findAll(),
    ]);

    const statsByCustomer = new Map<number, { ordersCount: number; spentPaise: number }>();
    for (const order of orders) {
      const current = statsByCustomer.get(order.user_id) ?? { ordersCount: 0, spentPaise: 0 };
      current.ordersCount += 1;
      if (!EXCLUDED_ORDER_STATUSES.has(order.status)) {
        current.spentPaise += order.total_paise;
      }
      statsByCustomer.set(order.user_id, current);
    }

    return users
      .map((u) => {
        const stats = statsByCustomer.get(u.id) ?? { ordersCount: 0, spentPaise: 0 };
        return {
          id: u.id,
          name: u.name,
          phone: u.phone ?? null,
          email: u.email,
          status: u.status,
          orders_count: stats.ordersCount,
          total_spent_paise: stats.spentPaise,
          created_at: u.created_at,
        };
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async setCustomerStatus(
    adminUserId: number,
    customerId: number,
    status: 'active' | 'blocked',
  ): Promise<AdminCustomerRow> {
    const user = await this.repos.users.findById(customerId);
    if (!user || user.role !== 'customer') {
      throw new NotFoundError('Customer not found');
    }
    const updated = (await this.repos.users.update(customerId, { status }))!;
    await this.logAction(adminUserId, `ADMIN_CUSTOMER_STATUS:${status}`, 'users', customerId);
    const orders = await this.repos.orders.findWhere((o) => o.user_id === customerId);
    const totalSpent = orders
      .filter((o) => !EXCLUDED_ORDER_STATUSES.has(o.status))
      .reduce((sum, o) => sum + o.total_paise, 0);
    return {
      id: updated.id,
      name: updated.name,
      phone: updated.phone ?? null,
      email: updated.email,
      status: updated.status,
      orders_count: orders.length,
      total_spent_paise: totalSpent,
      created_at: updated.created_at,
    };
  }

  async listAllProducts(): Promise<AdminProductRow[]> {
    const [products, shops, categories, variants] = await Promise.all([
      this.repos.products.findAll(),
      this.repos.shops.findAll(),
      this.repos.categories.findAll(),
      this.repos.product_variants.findAll(),
    ]);

    const shopMap = new Map(shops.map((s) => [s.id, s.name]));
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
    const stockByProduct = new Map<number, number>();
    for (const v of variants) {
      stockByProduct.set(v.product_id, (stockByProduct.get(v.product_id) ?? 0) + v.stock);
    }

    return products
      .map((p) => ({
        ...p,
        shop_name: shopMap.get(p.shop_id) ?? `Shop #${p.shop_id}`,
        category_name: categoryMap.get(p.category_id) ?? `Category #${p.category_id}`,
        total_stock: stockByProduct.get(p.id) ?? 0,
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
}
