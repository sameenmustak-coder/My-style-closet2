import type {
  AuditLogsRepository,
  CategoriesRepository,
  CouponsRepository,
  OrderItemsRepository,
  OrdersRepository,
  PaymentsRepository,
  PayoutsRepository,
  ProductsRepository,
  ProductVariantsRepository,
  RefundsRepository,
  RepositoryRegistry,
  ReturnRequestsRepository,
  ReviewsRepository,
  SellersRepository,
  SettingsRepository,
  ShipmentsRepository,
  ShopsRepository,
  TailorsRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface AdminRepositories {
  users: UsersRepository;
  sellers: SellersRepository;
  shops: ShopsRepository;
  tailors: TailorsRepository;
  categories: CategoriesRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  reviews: ReviewsRepository;
  orders: OrdersRepository;
  order_items: OrderItemsRepository;
  payments: PaymentsRepository;
  refunds: RefundsRepository;
  shipments: ShipmentsRepository;
  return_requests: ReturnRequestsRepository;
  coupons: CouponsRepository;
  payouts: PayoutsRepository;
  settings: SettingsRepository;
  audit_logs: AuditLogsRepository;
}

export function pickAdminRepositories(registry: RepositoryRegistry): AdminRepositories {
  return {
    users: registry.users,
    sellers: registry.sellers,
    shops: registry.shops,
    tailors: registry.tailors,
    categories: registry.categories,
    products: registry.products,
    product_variants: registry.product_variants,
    reviews: registry.reviews,
    orders: registry.orders,
    order_items: registry.order_items,
    payments: registry.payments,
    refunds: registry.refunds,
    shipments: registry.shipments,
    return_requests: registry.return_requests,
    coupons: registry.coupons,
    payouts: registry.payouts,
    settings: registry.settings,
    audit_logs: registry.audit_logs,
  };
}
