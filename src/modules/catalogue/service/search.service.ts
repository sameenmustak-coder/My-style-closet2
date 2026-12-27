import type { Product } from '../../../shared/repository/entities.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { CatalogueRepositories } from '../repository/catalogue.repository.ts';
import type { ProductWithDetails } from '../schema/product.schema.ts';
import type {
  ProductSearchQuery,
  ProductSearchResult,
  ProductSortOption,
} from '../schema/search.schema.ts';

function compareProducts(a: Product, b: Product, sort: ProductSortOption): number {
  switch (sort) {
    case 'price_asc':
      return a.price_paise - b.price_paise || a.id - b.id;
    case 'price_desc':
      return b.price_paise - a.price_paise || a.id - b.id;
    case 'title_asc':
      return a.title.localeCompare(b.title) || a.id - b.id;
    case 'newest':
      return b.created_at.localeCompare(a.created_at) || b.id - a.id;
  }
}

export class SearchService {
  private readonly repos: CatalogueRepositories;
  private readonly sellerService: SellerService;

  constructor(options: { repos: CatalogueRepositories; sellerService: SellerService }) {
    this.repos = options.repos;
    this.sellerService = options.sellerService;
  }

  /**
   * Collects the selected category ID and all descendant category IDs.
   * Uses a visited set so corrupt cycles can never hang traversal.
   */
  private async expandCategoryIds(rootCategoryId: number): Promise<Set<number>> {
    const all = await this.repos.categories.findAll();
    const childrenByParent = new Map<number, number[]>();
    for (const cat of all) {
      if (cat.parent_id !== null) {
        const list = childrenByParent.get(cat.parent_id) ?? [];
        list.push(cat.id);
        childrenByParent.set(cat.parent_id, list);
      }
    }

    const result = new Set<number>();
    const stack = [rootCategoryId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (result.has(current)) {
        continue;
      }
      result.add(current);
      const kids = childrenByParent.get(current);
      if (kids) {
        for (const kid of kids) {
          stack.push(kid);
        }
      }
    }
    return result;
  }

  private async getShopIdsForSeller(sellerId: number): Promise<Set<number>> {
    const shops = await this.repos.shops.findWhere((s) => s.seller_id === sellerId);
    return new Set(shops.map((s) => s.id));
  }

  async searchProducts(query: ProductSearchQuery): Promise<ProductSearchResult> {
    // Only active products belonging to approved sellers and active shops (DB §10 rule 1).
    const [visibleProducts, allowedCategories, sellerShopIds, allVariants, allImages] =
      await Promise.all([
        this.sellerService.listPubliclyVisibleProducts(),
        query.category_id !== undefined
          ? this.expandCategoryIds(query.category_id)
          : Promise.resolve(null),
        query.seller_id !== undefined
          ? this.getShopIdsForSeller(query.seller_id)
          : Promise.resolve(null),
        this.repos.product_variants.findAll(),
        this.repos.product_images.findAll(),
      ]);

    const variantsByProduct = new Map<number, typeof allVariants>();
    for (const variant of allVariants) {
      const list = variantsByProduct.get(variant.product_id);
      if (list) {
        list.push(variant);
      } else {
        variantsByProduct.set(variant.product_id, [variant]);
      }
    }

    const imagesByProduct = new Map<number, typeof allImages>();
    for (const img of allImages) {
      const list = imagesByProduct.get(img.product_id);
      if (list) {
        list.push(img);
      } else {
        imagesByProduct.set(img.product_id, [img]);
      }
    }

    const keyword = query.q?.toLowerCase();
    const targetSize = query.size?.toLowerCase();
    const targetColour = query.colour?.toLowerCase();

    const matching: Product[] = [];
    for (const product of visibleProducts) {
      if (allowedCategories && !allowedCategories.has(product.category_id)) {
        continue;
      }
      if (sellerShopIds && !sellerShopIds.has(product.shop_id)) {
        continue;
      }
      if (query.shop_id !== undefined && product.shop_id !== query.shop_id) {
        continue;
      }
      if (query.min_price_paise !== undefined && product.price_paise < query.min_price_paise) {
        continue;
      }
      if (query.max_price_paise !== undefined && product.price_paise > query.max_price_paise) {
        continue;
      }
      if (
        query.stitching_available !== undefined &&
        product.stitching_available !== query.stitching_available
      ) {
        continue;
      }
      // Safe literal substring match (no RegExp compilation -> no ReDoS or syntax errors).
      if (keyword !== undefined) {
        const inTitle = product.title.toLowerCase().includes(keyword);
        const inDesc = product.description.toLowerCase().includes(keyword);
        if (!inTitle && !inDesc) {
          continue;
        }
      }

      const variants = variantsByProduct.get(product.id) ?? [];
      const hasMatchingInStockVariant = variants.some((v) => {
        if (v.stock <= 0) {
          return false;
        }
        if (targetSize !== undefined && v.size.trim().toLowerCase() !== targetSize) {
          return false;
        }
        if (targetColour !== undefined && v.colour.trim().toLowerCase() !== targetColour) {
          return false;
        }
        return true;
      });
      if (!hasMatchingInStockVariant) {
        continue;
      }

      matching.push(product);
    }

    matching.sort((a, b) => compareProducts(a, b, query.sort));

    const total = matching.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const start = (query.page - 1) * query.limit;
    const pageSlice = start < total ? matching.slice(start, start + query.limit) : [];
    const items: ProductWithDetails[] = pageSlice.map((product) => ({
      ...product,
      variants: (variantsByProduct.get(product.id) ?? []).sort((a, b) => a.id - b.id),
      images: (imagesByProduct.get(product.id) ?? []).sort((a, b) => a.position - b.position),
    }));

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNext: query.page < totalPages,
        hasPrev: query.page > 1 && total > 0,
      },
    };
  }
}
