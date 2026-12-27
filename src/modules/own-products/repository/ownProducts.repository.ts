import type {
  AuditLogsRepository,
  CategoriesRepository,
  OrderItemsRepository,
  OrdersRepository,
  ProductsRepository,
  ProductVariantsRepository,
  RepositoryRegistry,
  SellersRepository,
  ShopsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface OwnProductsRepositories {
  sellers: SellersRepository;
  shops: ShopsRepository;
  categories: CategoriesRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  orders: OrdersRepository;
  order_items: OrderItemsRepository;
  audit_logs: AuditLogsRepository;
}

export function pickOwnProductsRepositories(registry: RepositoryRegistry): OwnProductsRepositories {
  return {
    sellers: registry.sellers,
    shops: registry.shops,
    categories: registry.categories,
    products: registry.products,
    product_variants: registry.product_variants,
    orders: registry.orders,
    order_items: registry.order_items,
    audit_logs: registry.audit_logs,
  };
}
