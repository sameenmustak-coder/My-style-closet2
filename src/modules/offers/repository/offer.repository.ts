import type {
  AuditLogsRepository,
  CategoriesRepository,
  CouponRedemptionsRepository,
  CouponsRepository,
  OrdersRepository,
  ProductsRepository,
  RepositoryRegistry,
  SellersRepository,
  ShopsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface OfferRepositories {
  coupons: CouponsRepository;
  coupon_redemptions: CouponRedemptionsRepository;
  orders: OrdersRepository;
  products: ProductsRepository;
  categories: CategoriesRepository;
  sellers: SellersRepository;
  shops: ShopsRepository;
  audit_logs: AuditLogsRepository;
}

export function pickOfferRepositories(registry: RepositoryRegistry): OfferRepositories {
  return {
    coupons: registry.coupons,
    coupon_redemptions: registry.coupon_redemptions,
    orders: registry.orders,
    products: registry.products,
    categories: registry.categories,
    sellers: registry.sellers,
    shops: registry.shops,
    audit_logs: registry.audit_logs,
  };
}
