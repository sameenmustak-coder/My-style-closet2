import type { Product } from '../../../shared/repository/entities.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { StorefrontRepositories } from '../repository/storefront.repository.ts';
import type {
  HomeCategoryTile,
  HomeOfferBanner,
  HomePayload,
  HomeProductCard,
} from '../schema/home.schema.ts';

const MAX_CATEGORIES = 8;
const MAX_FEATURED = 8;
const MAX_NEW_ARRIVALS = 8;

function computeFeaturedScore(card: HomeProductCard): number {
  const ratingScore = card.rating_avg ? card.rating_avg * 20 : 0;
  const discountRatio =
    card.mrp_paise > card.price_paise ? (card.mrp_paise - card.price_paise) / card.mrp_paise : 0;
  const stitchingBonus = card.stitching_available ? 8 : 0;
  const stockBonus = card.in_stock ? 25 : 0;
  return ratingScore + discountRatio * 30 + stitchingBonus + stockBonus;
}

export class HomeService {
  private readonly repos: StorefrontRepositories;
  private readonly sellerService: SellerService;

  constructor(options: { repos: StorefrontRepositories; sellerService: SellerService }) {
    this.repos = options.repos;
    this.sellerService = options.sellerService;
  }

  private async buildCategorySubtreeMap(): Promise<{
    roots: Array<{ id: number; name: string; slug: string }>;
    nameById: Map<number, string>;
    descendantsById: Map<number, Set<number>>;
  }> {
    const all = await this.repos.categories.findAll();
    const sorted = [...all].sort((a, b) => a.id - b.id);
    const nameById = new Map<number, string>();
    const childrenByParent = new Map<number, number[]>();
    const roots: Array<{ id: number; name: string; slug: string }> = [];

    for (const cat of sorted) {
      nameById.set(cat.id, cat.name);
      if (cat.parent_id === null) {
        roots.push({ id: cat.id, name: cat.name, slug: cat.slug });
      } else {
        const list = childrenByParent.get(cat.parent_id) ?? [];
        list.push(cat.id);
        childrenByParent.set(cat.parent_id, list);
      }
    }

    const descendantsById = new Map<number, Set<number>>();
    for (const root of roots) {
      const visited = new Set<number>();
      const stack = [root.id];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (visited.has(current)) {
          continue;
        }
        visited.add(current);
        const kids = childrenByParent.get(current);
        if (kids) {
          for (const kid of kids) {
            stack.push(kid);
          }
        }
      }
      descendantsById.set(root.id, visited);
    }

    return { roots, nameById, descendantsById };
  }

  private buildProductCard(
    product: Product,
    shopNameById: Map<number, string>,
    categoryNameById: Map<number, string>,
    imagesByProduct: Map<number, Array<{ position: number; url: string }>>,
    variantsByProduct: Map<number, Array<{ stock: number }>>,
    reviewsByProduct: Map<number, Array<{ rating: number }>>,
  ): HomeProductCard {
    const images = imagesByProduct.get(product.id) ?? [];
    const variants = variantsByProduct.get(product.id) ?? [];
    const reviews = reviewsByProduct.get(product.id) ?? [];

    const sortedImages = [...images].sort((a, b) => a.position - b.position);
    const ratingCount = reviews.length;
    const ratingAvg =
      ratingCount > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount) * 10) / 10
        : null;

    return {
      id: product.id,
      shop_id: product.shop_id,
      shop_name: shopNameById.get(product.shop_id) ?? 'Approved Boutique',
      category_id: product.category_id,
      category_name: categoryNameById.get(product.category_id) ?? 'Collection',
      title: product.title,
      description: product.description,
      price_paise: product.price_paise,
      mrp_paise: product.mrp_paise,
      stitching_available: product.stitching_available,
      primary_image_url: sortedImages[0]?.url ?? null,
      rating_avg: ratingAvg,
      rating_count: ratingCount,
      in_stock: variants.some((v) => v.stock > 0),
      created_at: product.created_at,
    };
  }

  async getHomeData(): Promise<HomePayload> {
    const [visibleProducts, shops, activeBanners, categoryMap, allImages, allVariants, allReviews] =
      await Promise.all([
        this.sellerService.listPubliclyVisibleProducts(),
        this.repos.shops.findAll(),
        this.repos.banners.findWhere((b) => b.active),
        this.buildCategorySubtreeMap(),
        this.repos.product_images.findAll(),
        this.repos.product_variants.findAll(),
        this.repos.reviews.findAll(),
      ]);

    const shopNameById = new Map<number, string>();
    for (const shop of shops) {
      shopNameById.set(shop.id, shop.name);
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

    const variantsByProduct = new Map<number, typeof allVariants>();
    for (const variant of allVariants) {
      const list = variantsByProduct.get(variant.product_id);
      if (list) {
        list.push(variant);
      } else {
        variantsByProduct.set(variant.product_id, [variant]);
      }
    }

    const reviewsByProduct = new Map<number, typeof allReviews>();
    for (const review of allReviews) {
      const list = reviewsByProduct.get(review.product_id);
      if (list) {
        list.push(review);
      } else {
        reviewsByProduct.set(review.product_id, [review]);
      }
    }

    const cards = visibleProducts.map((p) =>
      this.buildProductCard(
        p,
        shopNameById,
        categoryMap.nameById,
        imagesByProduct,
        variantsByProduct,
        reviewsByProduct,
      ),
    );

    const newArrivals = [...cards]
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      .slice(0, MAX_NEW_ARRIVALS);

    const featured = [...cards]
      .sort(
        (a, b) =>
          computeFeaturedScore(b) - computeFeaturedScore(a) ||
          b.created_at.localeCompare(a.created_at) ||
          b.id - a.id,
      )
      .slice(0, MAX_FEATURED);

    const categories: HomeCategoryTile[] = categoryMap.roots.slice(0, MAX_CATEGORIES).map((cat) => {
      const subtree = categoryMap.descendantsById.get(cat.id) ?? new Set([cat.id]);
      const matching = newArrivals.filter((card) => subtree.has(card.category_id));
      const allMatching = cards.filter((card) => subtree.has(card.category_id));
      const coverImage =
        matching.find((card) => card.primary_image_url !== null)?.primary_image_url ??
        allMatching.find((card) => card.primary_image_url !== null)?.primary_image_url ??
        null;

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        product_count: allMatching.length,
        image_url: coverImage,
      };
    });

    const offerBanners: HomeOfferBanner[] = [...activeBanners]
      .sort((a, b) => Number(b.is_paid) - Number(a.is_paid) || b.id - a.id)
      .map((banner) => ({
        id: banner.id,
        title: banner.title,
        image_url: banner.image_url,
        target_url: banner.target_url,
        is_paid: banner.is_paid,
        active: banner.active,
      }));

    return {
      categories,
      featured,
      new_arrivals: newArrivals,
      offer_banners: offerBanners,
    };
  }
}
