import { ConflictError, NotFoundError, ValidationError } from '../../../shared/index.ts';
import type { Product, ProductVariant } from '../../../shared/repository/entities.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { CatalogueRepositories } from '../repository/catalogue.repository.ts';
import {
  type CreateProductDto,
  type CreateVariantDto,
  defaultGstPercent,
  type ProductWithDetails,
  type PublicProductDetail,
  type PublicProductFilter,
  type UpdateProductDto,
  type UpdateVariantDto,
} from '../schema/product.schema.ts';

export interface PurchasableVariantSnapshot {
  variant_id: number;
  product_id: number;
  shop_id: number;
  category_id: number;
  title: string;
  size: string;
  colour: string;
  sku: string;
  price_paise: number;
  mrp_paise: number;
  gst_percent: number;
  stock: number;
}

export interface VariantDisplaySummary {
  variant_id: number;
  product_id: number;
  title: string;
  size: string;
  colour: string;
  sku: string;
}

function variantComboKey(size: string, colour: string): string {
  return `${size.trim().toLowerCase()}::${colour.trim().toLowerCase()}`;
}

export class ProductService {
  private readonly repos: CatalogueRepositories;
  private readonly sellerService: SellerService;

  constructor(options: { repos: CatalogueRepositories; sellerService: SellerService }) {
    this.repos = options.repos;
    this.sellerService = options.sellerService;
  }

  private async hydrateProduct(product: Product): Promise<ProductWithDetails> {
    const [variants, images] = await Promise.all([
      this.repos.product_variants.findByProductId(product.id),
      this.repos.product_images.findWhere((img) => img.product_id === product.id),
    ]);
    return {
      ...product,
      variants: variants.sort((a, b) => a.id - b.id),
      images: images.sort((a, b) => a.position - b.position),
    };
  }

  private async hydrateProductsBatch(products: Product[]): Promise<ProductWithDetails[]> {
    if (products.length === 0) {
      return [];
    }
    const productIds = new Set(products.map((p) => p.id));
    const [allVariants, allImages] = await Promise.all([
      this.repos.product_variants.findAll(),
      this.repos.product_images.findAll(),
    ]);

    const variantsByProduct = new Map<number, ProductVariant[]>();
    for (const variant of allVariants) {
      if (!productIds.has(variant.product_id)) continue;
      const list = variantsByProduct.get(variant.product_id);
      if (list) {
        list.push(variant);
      } else {
        variantsByProduct.set(variant.product_id, [variant]);
      }
    }

    const imagesByProduct = new Map<
      number,
      Awaited<ReturnType<CatalogueRepositories['product_images']['findAll']>>
    >();
    for (const img of allImages) {
      if (!productIds.has(img.product_id)) continue;
      const list = imagesByProduct.get(img.product_id);
      if (list) {
        list.push(img);
      } else {
        imagesByProduct.set(img.product_id, [img]);
      }
    }

    return products.map((product) => ({
      ...product,
      variants: (variantsByProduct.get(product.id) ?? []).sort((a, b) => a.id - b.id),
      images: (imagesByProduct.get(product.id) ?? []).sort((a, b) => a.position - b.position),
    }));
  }

  private async ensureCategoryExists(categoryId: number): Promise<void> {
    const category = await this.repos.categories.findById(categoryId);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
  }

  private async getOwnedShopIds(userId: number): Promise<Set<number>> {
    const sellers = await this.repos.sellers.findWhere((s) => s.user_id === userId);
    const seller = sellers[0];
    if (!seller) {
      return new Set<number>();
    }
    const shops = await this.repos.shops.findWhere((s) => s.seller_id === seller.id);
    return new Set(shops.map((s) => s.id));
  }

  private async getOwnedProduct(userId: number, productId: number): Promise<Product> {
    const product = await this.repos.products.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    const ownedShopIds = await this.getOwnedShopIds(userId);
    if (!ownedShopIds.has(product.shop_id)) {
      throw new NotFoundError('Product not found');
    }
    return product;
  }

  private assertNoDuplicateBatchVariants(variants: CreateVariantDto[]): void {
    const combos = new Set<string>();
    const skus = new Set<string>();
    for (const v of variants) {
      const combo = variantComboKey(v.size, v.colour);
      if (combos.has(combo)) {
        throw new ConflictError(`Duplicate variant for size "${v.size}" and colour "${v.colour}"`);
      }
      if (skus.has(v.sku)) {
        throw new ConflictError(`Duplicate SKU "${v.sku}" in request`);
      }
      combos.add(combo);
      skus.add(v.sku);
    }
  }

  private async assertNoDuplicateVariant(
    productId: number,
    size: string,
    colour: string,
    excludeVariantId?: number,
  ): Promise<void> {
    const existing = await this.repos.product_variants.findByProductId(productId);
    const target = variantComboKey(size, colour);
    const duplicate = existing.find(
      (v) => v.id !== excludeVariantId && variantComboKey(v.size, v.colour) === target,
    );
    if (duplicate) {
      throw new ConflictError(
        `A variant with size "${size}" and colour "${colour}" already exists for this product`,
      );
    }
  }

  async createProduct(userId: number, input: CreateProductDto): Promise<ProductWithDetails> {
    await this.sellerService.assertCanListProducts(userId, input.shop_id);
    await this.ensureCategoryExists(input.category_id);
    this.assertNoDuplicateBatchVariants(input.variants);

    for (const variant of input.variants) {
      const existingSku = await this.repos.product_variants.findBySku(variant.sku);
      if (existingSku) {
        throw new ConflictError(`Variant SKU "${variant.sku}" already exists`);
      }
    }

    const product = await this.repos.products.create({
      shop_id: input.shop_id,
      category_id: input.category_id,
      title: input.title,
      description: input.description,
      price_paise: input.price_paise,
      mrp_paise: input.mrp_paise,
      gst_percent: input.gst_percent ?? defaultGstPercent(input.price_paise),
      stitching_available: input.stitching_available,
      status: input.status,
    });

    for (const variant of input.variants) {
      await this.repos.product_variants.create({
        product_id: product.id,
        size: variant.size,
        colour: variant.colour,
        sku: variant.sku,
        stock: variant.stock,
      });
    }

    return this.hydrateProduct(product);
  }

  async listSellerProducts(userId: number): Promise<ProductWithDetails[]> {
    const ownedShopIds = await this.getOwnedShopIds(userId);
    if (ownedShopIds.size === 0) {
      return [];
    }
    const products = await this.repos.products.findWhere((p) => ownedShopIds.has(p.shop_id));
    products.sort((a, b) => a.id - b.id);
    return this.hydrateProductsBatch(products);
  }

  async getSellerProductById(userId: number, productId: number): Promise<ProductWithDetails> {
    const product = await this.getOwnedProduct(userId, productId);
    return this.hydrateProduct(product);
  }

  async updateProduct(
    userId: number,
    productId: number,
    input: UpdateProductDto,
  ): Promise<ProductWithDetails> {
    const existing = await this.getOwnedProduct(userId, productId);

    if (input.category_id !== undefined) {
      await this.ensureCategoryExists(input.category_id);
    }

    const nextPrice = input.price_paise ?? existing.price_paise;
    const nextMrp = input.mrp_paise ?? existing.mrp_paise;
    if (nextMrp < nextPrice) {
      throw new ValidationError('Invalid request input', [
        { field: 'mrp_paise', message: 'mrp_paise must be greater than or equal to price_paise' },
      ]);
    }

    const updated = await this.repos.products.update(productId, input);
    if (!updated) {
      throw new NotFoundError('Product not found');
    }

    return this.hydrateProduct(updated);
  }

  async hideProduct(userId: number, productId: number): Promise<ProductWithDetails> {
    return this.updateProduct(userId, productId, { status: 'hidden' });
  }

  async addVariant(
    userId: number,
    productId: number,
    input: CreateVariantDto,
  ): Promise<ProductVariant> {
    await this.getOwnedProduct(userId, productId);
    await this.assertNoDuplicateVariant(productId, input.size, input.colour);

    return this.repos.product_variants.create({
      product_id: productId,
      size: input.size,
      colour: input.colour,
      sku: input.sku,
      stock: input.stock,
    });
  }

  async updateVariant(
    userId: number,
    productId: number,
    variantId: number,
    input: UpdateVariantDto,
  ): Promise<ProductVariant> {
    await this.getOwnedProduct(userId, productId);

    const existing = await this.repos.product_variants.findById(variantId);
    if (!existing || existing.product_id !== productId) {
      throw new NotFoundError('Variant not found');
    }

    const nextSize = input.size ?? existing.size;
    const nextColour = input.colour ?? existing.colour;
    if (input.size !== undefined || input.colour !== undefined) {
      await this.assertNoDuplicateVariant(productId, nextSize, nextColour, variantId);
    }

    const updated = await this.repos.product_variants.update(variantId, input);
    if (!updated) {
      throw new NotFoundError('Variant not found');
    }
    return updated;
  }

  async bulkUpdateStockAndPrices(
    userId: number,
    input: {
      products?: Array<{ product_id: number; price_paise?: number; mrp_paise?: number }>;
      variants?: Array<{ product_id: number; variant_id: number; stock: number }>;
    },
  ): Promise<{ updated_products: number; updated_variants: number }> {
    let updatedProducts = 0;
    let updatedVariants = 0;

    if (input.products && input.products.length > 0) {
      for (const item of input.products) {
        const existing = await this.getOwnedProduct(userId, item.product_id);
        const nextPrice = item.price_paise ?? existing.price_paise;
        const nextMrp = item.mrp_paise ?? existing.mrp_paise;
        if (nextPrice <= 0 || nextMrp < nextPrice) {
          throw new ValidationError('price_paise must be positive and mrp_paise >= price_paise');
        }
        await this.repos.products.update(item.product_id, {
          price_paise: nextPrice,
          mrp_paise: nextMrp,
        });
        updatedProducts += 1;
      }
    }

    if (input.variants && input.variants.length > 0) {
      for (const item of input.variants) {
        await this.getOwnedProduct(userId, item.product_id);
        const existing = await this.repos.product_variants.findById(item.variant_id);
        if (!existing || existing.product_id !== item.product_id) {
          throw new NotFoundError('Variant not found');
        }
        if (!Number.isInteger(item.stock) || item.stock < 0) {
          throw new ValidationError('stock must be a non-negative integer');
        }
        await this.repos.product_variants.update(item.variant_id, { stock: item.stock });
        updatedVariants += 1;
      }
    }

    return { updated_products: updatedProducts, updated_variants: updatedVariants };
  }

  async listPublicProducts(filter?: PublicProductFilter): Promise<ProductWithDetails[]> {
    const visible = await this.sellerService.listPubliclyVisibleProducts();
    const filtered = visible.filter((p) => {
      if (filter?.category_id !== undefined && p.category_id !== filter.category_id) {
        return false;
      }
      if (filter?.shop_id !== undefined && p.shop_id !== filter.shop_id) {
        return false;
      }
      return true;
    });
    filtered.sort((a, b) => a.id - b.id);
    return this.hydrateProductsBatch(filtered);
  }

  async getPublicProductById(productId: number): Promise<PublicProductDetail> {
    const product = await this.repos.products.findById(productId);
    if (!product || product.status !== 'active') {
      throw new NotFoundError('Product not found');
    }
    const isVisible = await this.sellerService.isShopPubliclyVisible(product.shop_id);
    if (!isVisible) {
      throw new NotFoundError('Product not found');
    }

    const [base, category, shop, rawReviews] = await Promise.all([
      this.hydrateProduct(product),
      this.repos.categories.findById(product.category_id),
      this.repos.shops.findById(product.shop_id),
      this.repos.reviews.findWhere((r) => r.product_id === product.id),
    ]);

    const seller = shop ? await this.repos.sellers.findById(shop.seller_id) : null;

    const sortedReviews = [...rawReviews].sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
    );
    const uniqueReviewerIds = Array.from(new Set(sortedReviews.map((rev) => rev.user_id)));
    const reviewerUsers = await Promise.all(
      uniqueReviewerIds.map((uid) => this.repos.users.findById(uid).catch(() => null)),
    );
    const authorNameById = new Map<number, string>();
    for (const u of reviewerUsers) {
      if (u) {
        authorNameById.set(u.id, u.name);
      }
    }
    const reviews = sortedReviews.map((rev) => ({
      id: rev.id,
      rating: rev.rating,
      comment: rev.comment,
      reviewer_name: authorNameById.get(rev.user_id) ?? 'Verified Customer',
      created_at: rev.created_at,
    }));

    const ratingCount = reviews.length;
    const ratingAvg =
      ratingCount > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount) * 10) / 10
        : null;

    const isLocalCity = shop?.city.trim().toLowerCase() === 'gokak';
    const minDays = isLocalCity ? 2 : 4;
    const maxDays = isLocalCity ? 4 : 7;

    return {
      ...base,
      category: category ? { id: category.id, name: category.name, slug: category.slug } : null,
      shop: shop ? { id: shop.id, name: shop.name, city: shop.city } : null,
      seller: seller ? { id: seller.id, legal_name: seller.legal_name } : null,
      rating_avg: ratingAvg,
      rating_count: ratingCount,
      reviews,
      delivery_estimate: {
        min_days: minDays,
        max_days: maxDays,
        label: `Estimated delivery in ${minDays}–${maxDays} business days`,
        note: product.stitching_available
          ? 'Ready-to-wear estimate. Custom stitching timelines are confirmed by your tailor.'
          : 'Dispatched by the approved shop after order confirmation.',
      },
    };
  }

  /**
   * Returns a live, verified variant + product snapshot for checkout (02_Technical_Specification.md §2.3).
   */
  async getPurchasableVariantSnapshot(variantId: number): Promise<PurchasableVariantSnapshot> {
    const variant = await this.repos.product_variants.findById(variantId);
    if (!variant) {
      throw new NotFoundError('Product variant not found');
    }
    const product = await this.repos.products.findById(variant.product_id);
    if (!product || product.status !== 'active') {
      throw new ConflictError('Product is currently unavailable for checkout');
    }
    const isVisible = await this.sellerService.isShopPubliclyVisible(product.shop_id);
    if (!isVisible) {
      throw new ConflictError(`Shop for ${product.title} is currently unavailable`);
    }
    return {
      variant_id: variant.id,
      product_id: product.id,
      shop_id: product.shop_id,
      category_id: product.category_id,
      title: product.title,
      size: variant.size,
      colour: variant.colour,
      sku: variant.sku,
      price_paise: product.price_paise,
      mrp_paise: product.mrp_paise,
      gst_percent: product.gst_percent,
      stock: variant.stock,
    };
  }

  async decrementVariantStockAtomic(
    variantId: number,
    quantity: number,
  ): Promise<ProductVariant | null> {
    return this.repos.product_variants.decrementStock(variantId, quantity);
  }

  async restoreVariantStock(variantId: number, quantity: number): Promise<ProductVariant | null> {
    return this.repos.product_variants.incrementStock(variantId, quantity);
  }

  async getVariantDisplayMap(variantIds: number[]): Promise<Map<number, VariantDisplaySummary>> {
    const map = new Map<number, VariantDisplaySummary>();
    const uniqueIds = Array.from(new Set(variantIds));
    if (uniqueIds.length === 0) {
      return map;
    }
    const variants = (
      await Promise.all(
        uniqueIds.map((variantId) => this.repos.product_variants.findById(variantId)),
      )
    ).filter((v): v is ProductVariant => Boolean(v));
    const uniqueProductIds = Array.from(new Set(variants.map((v) => v.product_id)));
    const products = await Promise.all(
      uniqueProductIds.map((pid) => this.repos.products.findById(pid)),
    );
    const productById = new Map<number, Product>();
    for (const p of products) {
      if (p) {
        productById.set(p.id, p);
      }
    }
    for (const variant of variants) {
      const product = productById.get(variant.product_id);
      map.set(variant.id, {
        variant_id: variant.id,
        product_id: variant.product_id,
        title: product?.title ?? 'Product item',
        size: variant.size,
        colour: variant.colour,
        sku: variant.sku,
      });
    }
    return map;
  }
}
