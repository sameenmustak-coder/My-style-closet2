import type { ReviewsRepository } from '../../../shared/repository/interfaces.ts';
import type { Review } from '../../../shared/repository/entities.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../shared/index.ts';

export interface CreateReviewDto {
  product_id: number;
  rating: number;
  comment: string;
}

export interface ReportAbuseDto {
  reason?: string;
}

export interface SellerReplyDto {
  reply: string;
}

export const createReviewSchema: ValidationSchema = {
  product_id: { type: 'integer', required: true, min: 1 },
  rating: { type: 'integer', required: true, min: 1, max: 5 },
  comment: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 1000 },
};

export const reportAbuseSchema: ValidationSchema = {
  reason: { type: 'string', required: false, trim: true, maxLength: 256 },
};

export const sellerReplySchema: ValidationSchema = {
  reply: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 1000 },
};

export interface ReviewView extends Review {
  reviewer_name?: string;
}

export interface ProductReviewsSummary {
  product_id: number;
  average_rating: number;
  total_reviews: number;
  rating_distribution: { 1: number; 2: number; 3: number; 4: number; 5: number };
  reviews: ReviewView[];
}

export interface ReviewRepositories {
  reviews: ReviewsRepository;
  orders: {
    findByUserId(userId: number): Promise<any[]>;
  };
  order_items: {
    findByOrderId(orderId: number): Promise<any[]>;
  };
  products: {
    findById(id: number): Promise<any | null>;
  };
  product_variants: {
    findByProductId(productId: number): Promise<any[]>;
    findById(id: number): Promise<any | null>;
  };
  users: {
    findById(id: number): Promise<any | null>;
  };
  sellers?: {
    findWhere(predicate: (s: any) => boolean): Promise<any[]>;
  };
  shops?: {
    findById(id: number): Promise<any | null>;
  };
}

export function pickReviewRepositories(registry: any): ReviewRepositories {
  return {
    reviews: registry.reviews,
    orders: registry.orders,
    order_items: registry.order_items,
    products: registry.products,
    product_variants: registry.product_variants,
    users: registry.users,
    sellers: registry.sellers,
    shops: registry.shops,
  };
}

export class ReviewService {
  private readonly repos: ReviewRepositories;

  constructor(repos: ReviewRepositories) {
    this.repos = repos;
  }

  async createReview(userId: number, dto: CreateReviewDto): Promise<ReviewView> {
    const product = await this.repos.products.findById(dto.product_id);
    if (!product) {
      throw new NotFoundError('Product not found');
    }

    // Verify buyer has purchased this product in a completed/confirmed order (CUS-14)
    const productVariants = await this.repos.product_variants.findByProductId(dto.product_id);
    const variantIdSet = new Set<number>(productVariants.map((v) => v.id));

    const customerOrders = await this.repos.orders.findByUserId(userId);
    let verifiedBuyer = false;
    for (const order of customerOrders) {
      if (
        ['DELIVERED', 'CONFIRMED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'REFUNDED'].includes(order.status)
      ) {
        const items = await this.repos.order_items.findByOrderId(order.id);
        for (const item of items) {
          if (variantIdSet.has(item.variant_id)) {
            verifiedBuyer = true;
            break;
          }
        }
        if (verifiedBuyer) break;
      }
    }

    if (!verifiedBuyer) {
      throw new ForbiddenError(
        'Only verified buyers who have purchased this product can leave a review',
      );
    }

    const existingReview = await this.repos.reviews.findByUserAndProduct(userId, dto.product_id);
    if (existingReview) {
      throw new ConflictError('You have already reviewed this product');
    }

    const review = await this.repos.reviews.create({
      product_id: dto.product_id,
      user_id: userId,
      rating: dto.rating,
      comment: dto.comment,
      verified_buyer: true,
      abuse_reported: false,
    });

    return this.hydrateReview(review);
  }

  async getProductReviews(productId: number): Promise<ProductReviewsSummary> {
    const product = await this.repos.products.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found');
    }

    const rawReviews = await this.repos.reviews.findByProduct(productId);
    const sorted = [...rawReviews].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sumRating = 0;

    for (const r of sorted) {
      const star = Math.min(5, Math.max(1, r.rating)) as keyof typeof distribution;
      distribution[star] += 1;
      sumRating += r.rating;
    }

    const total = sorted.length;
    const avg = total > 0 ? Number((sumRating / total).toFixed(1)) : 0;

    const uniqueUserIds = Array.from(new Set(sorted.map((r) => r.user_id)));
    const users = await Promise.all(
      uniqueUserIds.map((uid) => this.repos.users.findById(uid).catch(() => null)),
    );
    const nameByUserId = new Map<number, string>();
    for (const u of users) {
      if (u) {
        nameByUserId.set(u.id, u.name);
      }
    }

    const views: ReviewView[] = sorted.map((r) => ({
      ...r,
      reviewer_name: nameByUserId.get(r.user_id) ?? 'Verified Customer',
    }));

    return {
      product_id: productId,
      average_rating: avg,
      total_reviews: total,
      rating_distribution: distribution,
      reviews: views,
    };
  }

  async reportAbuse(userId: number, reviewId: number, dto: ReportAbuseDto): Promise<ReviewView> {
    const review = await this.repos.reviews.findById(reviewId);
    if (!review) {
      throw new NotFoundError('Review not found');
    }

    const updated = (await this.repos.reviews.update(reviewId, {
      abuse_reported: true,
    })) ?? { ...review, abuse_reported: true };

    return this.hydrateReview(updated);
  }

  async replyToReview(
    sellerUserId: number,
    reviewId: number,
    dto: SellerReplyDto,
  ): Promise<ReviewView> {
    const review = await this.repos.reviews.findById(reviewId);
    if (!review) {
      throw new NotFoundError('Review not found');
    }
    const product = await this.repos.products.findById(review.product_id);
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    const sellers = this.repos.sellers
      ? await this.repos.sellers.findWhere((s) => s.user_id === sellerUserId)
      : [];
    const seller = sellers[0];
    const shop = this.repos.shops ? await this.repos.shops.findById(product.shop_id) : null;
    if (!seller || !shop || shop.seller_id !== seller.id) {
      throw new ForbiddenError('Only the owning seller can reply to this review');
    }

    const repliedAt = new Date().toISOString();
    const updated = (await this.repos.reviews.update(reviewId, {
      seller_reply: dto.reply,
      seller_replied_at: repliedAt,
    })) ?? {
      ...review,
      seller_reply: dto.reply,
      seller_replied_at: repliedAt,
    };

    return this.hydrateReview(updated);
  }

  private async hydrateReview(review: Review): Promise<ReviewView> {
    const user = await this.repos.users.findById(review.user_id).catch(() => null);
    const reviewerName = user ? user.name : 'Verified Customer';
    return {
      ...review,
      reviewer_name: reviewerName,
    };
  }
}
