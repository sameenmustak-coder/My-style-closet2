import { ConflictError, NotFoundError } from '../../../shared/index.ts';
import type { WishlistItem } from '../../../shared/repository/entities.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { WishlistRepositories } from '../repository/wishlist.repository.ts';
import type { WishlistItemView, WishlistUnavailableReason } from '../schema/wishlist.schema.ts';

export interface WishlistServiceOptions {
  repos: WishlistRepositories;
  sellerService: SellerService;
}

export class WishlistService {
  private readonly repos: WishlistRepositories;
  private readonly sellerService: SellerService;

  constructor(options: WishlistServiceOptions) {
    this.repos = options.repos;
    this.sellerService = options.sellerService;
  }

  private async toView(entry: WishlistItem): Promise<WishlistItemView> {
    const product = await this.repos.products.findById(entry.product_id);
    if (!product) {
      return {
        id: entry.id,
        product_id: entry.product_id,
        added_at: entry.created_at,
        available: false,
        unavailable_reason: 'removed',
        in_stock: false,
        title: 'Unavailable product',
        shop_name: null,
        price_paise: null,
        mrp_paise: null,
        primary_image_url: null,
        stitching_available: false,
      };
    }

    const [shop, variants, images, sellerVisible] = await Promise.all([
      this.repos.shops.findById(product.shop_id),
      this.repos.product_variants.findByProductId(product.id),
      this.repos.product_images.findWhere((img) => img.product_id === product.id),
      this.sellerService.isShopPubliclyVisible(product.shop_id),
    ]);

    const sortedImages = [...images].sort((a, b) => a.position - b.position || a.id - b.id);
    const primaryImageUrl = sortedImages[0]?.url ?? null;

    let unavailableReason: WishlistUnavailableReason | null = null;
    if (product.status !== 'active') {
      unavailableReason = 'hidden';
    } else if (!sellerVisible) {
      unavailableReason = 'seller_unavailable';
    }

    const available = unavailableReason === null;
    const inStock = available && variants.some((v) => v.stock > 0);

    return {
      id: entry.id,
      product_id: entry.product_id,
      added_at: entry.created_at,
      available,
      unavailable_reason: unavailableReason,
      in_stock: inStock,
      title: product.title,
      shop_name: shop?.name ?? null,
      price_paise: product.price_paise,
      mrp_paise: product.mrp_paise,
      primary_image_url: primaryImageUrl,
      stitching_available: available && product.stitching_available,
    };
  }

  async listItems(userId: number): Promise<WishlistItemView[]> {
    const entries = await this.repos.wishlist_items.findByUserId(userId);
    const sorted = [...entries].sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
    );
    const views: WishlistItemView[] = [];
    for (const entry of sorted) {
      views.push(await this.toView(entry));
    }
    return views;
  }

  async addItem(userId: number, productId: number): Promise<WishlistItemView> {
    const product = await this.repos.products.findById(productId);
    if (!product || product.status !== 'active') {
      throw new NotFoundError('Product not found');
    }
    const visible = await this.sellerService.isShopPubliclyVisible(product.shop_id);
    if (!visible) {
      throw new NotFoundError('Product not found');
    }

    const existing = await this.repos.wishlist_items.findByUserAndProduct(userId, productId);
    if (existing) {
      throw new ConflictError('Product is already in your wishlist');
    }

    const created = await this.repos.wishlist_items.create({
      user_id: userId,
      product_id: productId,
    });
    return this.toView(created);
  }

  async removeItem(
    userId: number,
    productId: number,
  ): Promise<{ removed: true; product_id: number }> {
    const existing = await this.repos.wishlist_items.findByUserAndProduct(userId, productId);
    if (!existing) {
      throw new NotFoundError('Wishlist item not found');
    }
    await this.repos.wishlist_items.delete(existing.id);
    return { removed: true, product_id: productId };
  }
}
