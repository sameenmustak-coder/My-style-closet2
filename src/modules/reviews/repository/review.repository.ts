import type {
  ProductVariantsRepository,
  ReviewsRepository,
} from '../../../shared/repository/interfaces.ts';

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
  product_variants: ProductVariantsRepository;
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
