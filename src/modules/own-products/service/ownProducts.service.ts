import { NotFoundError, type OrderStatus } from '../../../shared/index.ts';
import type { Shop } from '../../../shared/repository/entities.ts';
import type { OwnProductsRepositories } from '../repository/ownProducts.repository.ts';
import type {
  OwnProductMarginReportView,
  OwnProductOrderMarginView,
  OwnProductView,
} from '../schema/ownProducts.schema.ts';

export const PLATFORM_SELLER_LEGAL_NAME = 'My Style Closet Platform';
export const PLATFORM_SHOP_NAME = 'My Style Closet Official';

const EXCLUDED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
]);

function roundPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10000) / 100;
}

/**
 * Platform own-products service (ADM-09; PRD §1.7).
 * Margin revenue is tracked separately from third-party seller commission;
 * own-product orders always carry zero commission.
 */
export class OwnProductsService {
  private readonly repos: OwnProductsRepositories;

  constructor(repos: OwnProductsRepositories) {
    this.repos = repos;
  }

  private async findOwnShop(): Promise<Shop | null> {
    const owned = await this.repos.shops.findWhere(
      (s) => Boolean(s.is_platform_owned) || s.name === PLATFORM_SHOP_NAME,
    );
    return owned[0] ?? null;
  }

  async getOrCreateOwnShop(adminUserId: number): Promise<Shop> {
    const existing = await this.findOwnShop();
    if (existing) {
      if (!existing.is_platform_owned) {
        return (await this.repos.shops.update(existing.id, { is_platform_owned: true }))!;
      }
      return existing;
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

  async createOwnProduct(
    adminUserId: number,
    input: {
      category_id: number;
      title: string;
      description: string;
      price_paise: number;
      mrp_paise: number;
      cost_paise: number;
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
    const shop = await this.getOrCreateOwnShop(adminUserId);
    const product = await this.repos.products.create({
      shop_id: shop.id,
      category_id: input.category_id,
      title: input.title,
      description: input.description,
      price_paise: input.price_paise,
      mrp_paise: input.mrp_paise,
      cost_paise: input.cost_paise,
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
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'OWN_PRODUCT_CREATED',
      entity: 'products',
      entity_id: product.id,
    });

    const unitMargin = product.price_paise - input.cost_paise;
    return {
      shop,
      product: {
        product_id: product.id,
        shop_id: product.shop_id,
        category_id: product.category_id,
        title: product.title,
        description: product.description,
        price_paise: product.price_paise,
        mrp_paise: product.mrp_paise,
        cost_paise: input.cost_paise,
        unit_margin_paise: unitMargin,
        margin_percent: roundPercent(unitMargin, product.price_paise),
        gst_percent: product.gst_percent,
        status: product.status,
        commission_percent: 0 as const,
      },
      variant,
    };
  }

  async updateOwnProductCost(
    adminUserId: number,
    productId: number,
    costPaise: number,
  ): Promise<OwnProductView> {
    const shop = await this.findOwnShop();
    const product = await this.repos.products.findById(productId);
    if (!product || !shop || product.shop_id !== shop.id) {
      throw new NotFoundError('Own product not found');
    }
    const updated = (await this.repos.products.update(productId, { cost_paise: costPaise }))!;
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'OWN_PRODUCT_COST_UPDATED',
      entity: 'products',
      entity_id: productId,
    });
    const unitMargin = updated.price_paise - costPaise;
    return {
      product_id: updated.id,
      shop_id: updated.shop_id,
      category_id: updated.category_id,
      title: updated.title,
      description: updated.description,
      price_paise: updated.price_paise,
      mrp_paise: updated.mrp_paise,
      cost_paise: costPaise,
      unit_margin_paise: unitMargin,
      margin_percent: roundPercent(unitMargin, updated.price_paise),
      gst_percent: updated.gst_percent,
      status: updated.status,
      commission_percent: 0,
    };
  }

  async listOwnProducts(): Promise<OwnProductView[]> {
    const shop = await this.findOwnShop();
    if (!shop) {
      return [];
    }
    const products = await this.repos.products.findWhere((p) => p.shop_id === shop.id);
    return products.map((product) => {
      const costPaise = product.cost_paise ?? 0;
      const unitMargin = product.price_paise - costPaise;
      return {
        product_id: product.id,
        shop_id: product.shop_id,
        category_id: product.category_id,
        title: product.title,
        description: product.description,
        price_paise: product.price_paise,
        mrp_paise: product.mrp_paise,
        cost_paise: costPaise,
        unit_margin_paise: unitMargin,
        margin_percent: roundPercent(unitMargin, product.price_paise),
        gst_percent: product.gst_percent,
        status: product.status,
        commission_percent: 0 as const,
      };
    });
  }

  async getMarginReport(): Promise<OwnProductMarginReportView> {
    const shop = await this.findOwnShop();
    if (!shop) {
      return {
        shop_id: null,
        shop_name: PLATFORM_SHOP_NAME,
        summary: {
          total_orders: 0,
          eligible_orders: 0,
          units_sold: 0,
          revenue_paise: 0,
          cost_of_goods_paise: 0,
          margin_paise: 0,
          margin_percent: 0,
          total_commission_paise: 0,
        },
        orders: [],
      };
    }

    const [products, allItems] = await Promise.all([
      this.repos.products.findWhere((p) => p.shop_id === shop.id),
      this.repos.order_items.findWhere((item) => item.shop_id === shop.id),
    ]);

    const productCostByVariant = new Map<number, number>();
    for (const product of products) {
      const variants = await this.repos.product_variants.findByProductId(product.id);
      const costPaise = product.cost_paise ?? 0;
      for (const variant of variants) {
        productCostByVariant.set(variant.id, costPaise);
      }
    }

    const itemsByOrder = new Map<number, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push(item);
      itemsByOrder.set(item.order_id, list);
    }

    const orderRows: OwnProductOrderMarginView[] = [];
    let eligibleOrders = 0;
    let totalUnitsSold = 0;
    let totalRevenuePaise = 0;
    let totalCostPaise = 0;
    let totalCommissionPaise = 0;

    for (const [orderId, items] of itemsByOrder.entries()) {
      const order = await this.repos.orders.findById(orderId);
      if (!order) {
        continue;
      }
      const unitsSold = items.reduce((sum, i) => sum + i.quantity, 0);
      const revenuePaise = items.reduce((sum, i) => sum + i.quantity * i.unit_price_paise, 0);
      const costOfGoodsPaise = items.reduce(
        (sum, i) => sum + i.quantity * (productCostByVariant.get(i.variant_id) ?? 0),
        0,
      );
      const marginPaise = revenuePaise - costOfGoodsPaise;
      const commissionPaise = items.reduce((sum, i) => sum + i.commission_paise, 0);

      if (!EXCLUDED_ORDER_STATUSES.has(order.status)) {
        eligibleOrders += 1;
        totalUnitsSold += unitsSold;
        totalRevenuePaise += revenuePaise;
        totalCostPaise += costOfGoodsPaise;
        totalCommissionPaise += commissionPaise;
      }

      orderRows.push({
        order_id: order.id,
        status: order.status,
        created_at: order.created_at,
        units_sold: unitsSold,
        revenue_paise: revenuePaise,
        cost_of_goods_paise: costOfGoodsPaise,
        margin_paise: marginPaise,
        margin_percent: roundPercent(marginPaise, revenuePaise),
        commission_paise: commissionPaise,
      });
    }

    orderRows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const totalMarginPaise = totalRevenuePaise - totalCostPaise;

    return {
      shop_id: shop.id,
      shop_name: shop.name,
      summary: {
        total_orders: orderRows.length,
        eligible_orders: eligibleOrders,
        units_sold: totalUnitsSold,
        revenue_paise: totalRevenuePaise,
        cost_of_goods_paise: totalCostPaise,
        margin_paise: totalMarginPaise,
        margin_percent: roundPercent(totalMarginPaise, totalRevenuePaise),
        total_commission_paise: totalCommissionPaise,
      },
      orders: orderRows,
    };
  }
}
