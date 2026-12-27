import { ConflictError, NotFoundError } from '../../../shared/index.ts';
import type { Cart, CartItem } from '../../../shared/repository/entities.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { CartRepositories } from '../repository/cart.repository.ts';
import type {
  CartItemIssue,
  CartItemView,
  CartSellerGroup,
  CartView,
} from '../schema/cart.schema.ts';

export interface CartServiceOptions {
  repos: CartRepositories;
  sellerService: SellerService;
}

export class CartService {
  private readonly repos: CartRepositories;
  private readonly sellerService: SellerService;

  constructor(options: CartServiceOptions) {
    this.repos = options.repos;
    this.sellerService = options.sellerService;
  }

  private async getOrCreateCart(userId: number): Promise<Cart> {
    const existing = await this.repos.carts.findByUserId(userId);
    if (existing) {
      return existing;
    }
    try {
      return await this.repos.carts.create({ user_id: userId });
    } catch (err) {
      // Handle concurrent first-add race cleanly.
      if (err instanceof ConflictError) {
        const retried = await this.repos.carts.findByUserId(userId);
        if (retried) {
          return retried;
        }
      }
      throw err;
    }
  }

  private async buildItemView(entry: CartItem): Promise<CartItemView> {
    const variant = await this.repos.product_variants.findById(entry.variant_id);
    if (!variant) {
      return {
        id: entry.id,
        variant_id: entry.variant_id,
        product_id: null,
        shop_id: null,
        shop_name: null,
        title: 'Unavailable product',
        size: null,
        colour: null,
        sku: null,
        quantity: entry.quantity,
        current_stock: 0,
        unit_price_paise: null,
        mrp_paise: null,
        line_total_paise: null,
        primary_image_url: null,
        stitching_available: false,
        available: false,
        exceeds_stock: true,
        issue: 'removed',
      };
    }

    const product = await this.repos.products.findById(variant.product_id);
    if (!product) {
      return {
        id: entry.id,
        variant_id: entry.variant_id,
        product_id: variant.product_id,
        shop_id: null,
        shop_name: null,
        title: 'Unavailable product',
        size: variant.size,
        colour: variant.colour,
        sku: variant.sku,
        quantity: entry.quantity,
        current_stock: 0,
        unit_price_paise: null,
        mrp_paise: null,
        line_total_paise: null,
        primary_image_url: null,
        stitching_available: false,
        available: false,
        exceeds_stock: true,
        issue: 'removed',
      };
    }

    const [shop, images, sellerVisible] = await Promise.all([
      this.repos.shops.findById(product.shop_id),
      this.repos.product_images.findWhere((img) => img.product_id === product.id),
      this.sellerService.isShopPubliclyVisible(product.shop_id),
    ]);

    const sortedImages = [...images].sort((a, b) => a.position - b.position || a.id - b.id);
    const primaryImageUrl = sortedImages[0]?.url ?? null;

    let issue: CartItemIssue | null = null;
    if (product.status !== 'active') {
      issue = 'hidden';
    } else if (!sellerVisible) {
      issue = 'seller_unavailable';
    } else if (variant.stock <= 0) {
      issue = 'out_of_stock';
    } else if (entry.quantity > variant.stock) {
      issue = 'insufficient_stock';
    }

    const available = product.status === 'active' && sellerVisible;
    const exceedsStock = !available || entry.quantity > variant.stock;
    // Live prices are always read from the product record, never stored on cart_items.
    const unitPrice = product.price_paise;
    const mrp = product.mrp_paise;
    const lineTotal = available && variant.stock > 0 ? unitPrice * entry.quantity : null;

    return {
      id: entry.id,
      variant_id: entry.variant_id,
      product_id: product.id,
      shop_id: shop?.id ?? product.shop_id,
      shop_name: shop?.name ?? 'Approved Shop',
      title: product.title,
      size: variant.size,
      colour: variant.colour,
      sku: variant.sku,
      quantity: entry.quantity,
      current_stock: available ? variant.stock : 0,
      unit_price_paise: unitPrice,
      mrp_paise: mrp,
      line_total_paise: lineTotal,
      primary_image_url: primaryImageUrl,
      stitching_available: available && product.stitching_available,
      available,
      exceeds_stock: exceedsStock,
      issue,
    };
  }

  private async buildCartView(cart: Cart | null): Promise<CartView> {
    if (!cart) {
      return {
        cart_id: null,
        items: [],
        seller_groups: [],
        distinct_item_count: 0,
        item_count: 0,
        subtotal_paise: 0,
        mrp_total_paise: 0,
        savings_paise: 0,
        has_issues: false,
        can_checkout: false,
      };
    }

    const entries = await this.repos.cart_items.findByCartId(cart.id);
    const sorted = [...entries].sort((a, b) => a.id - b.id);
    const items: CartItemView[] = [];
    for (const entry of sorted) {
      items.push(await this.buildItemView(entry));
    }

    const groupMap = new Map<string, CartSellerGroup>();
    let subtotalPaise = 0;
    let mrpTotalPaise = 0;
    let itemCount = 0;

    for (const item of items) {
      itemCount += item.quantity;
      const lineTotal = item.line_total_paise ?? 0;
      const lineMrp =
        item.available && item.current_stock > 0 && item.mrp_paise !== null
          ? Math.max(item.mrp_paise, item.unit_price_paise ?? 0) * item.quantity
          : 0;
      subtotalPaise += lineTotal;
      mrpTotalPaise += lineMrp;

      const key = item.shop_id !== null ? String(item.shop_id) : 'unavailable';
      const existingGroup = groupMap.get(key);
      if (existingGroup) {
        existingGroup.items.push(item);
        existingGroup.subtotal_paise += lineTotal;
      } else {
        groupMap.set(key, {
          shop_id: item.shop_id,
          shop_name: item.shop_name ?? 'Unavailable items',
          subtotal_paise: lineTotal,
          items: [item],
        });
      }
    }

    const hasIssues = items.some((item) => item.issue !== null);

    return {
      cart_id: cart.id,
      items,
      seller_groups: Array.from(groupMap.values()),
      distinct_item_count: items.length,
      item_count: itemCount,
      subtotal_paise: subtotalPaise,
      mrp_total_paise: mrpTotalPaise,
      savings_paise: Math.max(0, mrpTotalPaise - subtotalPaise),
      has_issues: hasIssues,
      can_checkout: items.length > 0 && !hasIssues,
    };
  }

  private async getPurchasableVariantOrThrow(variantId: number) {
    const variant = await this.repos.product_variants.findById(variantId);
    if (!variant) {
      throw new NotFoundError('Product variant not found');
    }
    const product = await this.repos.products.findById(variant.product_id);
    if (!product || product.status !== 'active') {
      throw new NotFoundError('Product not found');
    }
    const visible = await this.sellerService.isShopPubliclyVisible(product.shop_id);
    if (!visible) {
      throw new NotFoundError('Product not found');
    }
    return { variant, product };
  }

  private assertWithinStock(quantity: number, stock: number, title: string): void {
    if (stock <= 0) {
      throw new ConflictError(`${title} is currently out of stock`);
    }
    if (quantity > stock) {
      throw new ConflictError(`Only ${stock} unit(s) available for ${title}`);
    }
  }

  async getCart(userId: number): Promise<CartView> {
    const cart = await this.repos.carts.findByUserId(userId);
    return this.buildCartView(cart);
  }

  async addItem(userId: number, variantId: number, quantity: number): Promise<CartView> {
    const { variant, product } = await this.getPurchasableVariantOrThrow(variantId);
    const cart = await this.getOrCreateCart(userId);
    const existing = await this.repos.cart_items.findByCartAndVariant(cart.id, variantId);
    const targetQuantity = (existing?.quantity ?? 0) + quantity;

    this.assertWithinStock(targetQuantity, variant.stock, product.title);

    if (existing) {
      await this.repos.cart_items.update(existing.id, { quantity: targetQuantity });
    } else {
      await this.repos.cart_items.create({
        cart_id: cart.id,
        variant_id: variantId,
        quantity: targetQuantity,
      });
    }

    return this.buildCartView(cart);
  }

  async updateItemQuantity(userId: number, variantId: number, quantity: number): Promise<CartView> {
    const cart = await this.repos.carts.findByUserId(userId);
    if (!cart) {
      throw new NotFoundError('Cart item not found');
    }
    const existing = await this.repos.cart_items.findByCartAndVariant(cart.id, variantId);
    if (!existing) {
      throw new NotFoundError('Cart item not found');
    }

    const { variant, product } = await this.getPurchasableVariantOrThrow(variantId);
    this.assertWithinStock(quantity, variant.stock, product.title);

    await this.repos.cart_items.update(existing.id, { quantity });
    return this.buildCartView(cart);
  }

  async removeItem(userId: number, variantId: number): Promise<CartView> {
    const cart = await this.repos.carts.findByUserId(userId);
    if (!cart) {
      throw new NotFoundError('Cart item not found');
    }
    const existing = await this.repos.cart_items.findByCartAndVariant(cart.id, variantId);
    if (!existing) {
      throw new NotFoundError('Cart item not found');
    }

    await this.repos.cart_items.delete(existing.id);
    return this.buildCartView(cart);
  }

  async clearCart(userId: number): Promise<CartView> {
    const cart = await this.repos.carts.findByUserId(userId);
    if (cart) {
      const items = await this.repos.cart_items.findByCartId(cart.id);
      for (const item of items) {
        await this.repos.cart_items.delete(item.id);
      }
    }
    return this.buildCartView(cart);
  }
}
