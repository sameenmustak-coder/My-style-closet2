import type {
  AddressesRepository,
  AuditLogsRepository,
  BankAccountsRepository,
  BannersRepository,
  CouponsRepository,
  OrderItemsRepository,
  OrdersRepository,
  PayoutsRepository,
  ProductsRepository,
  ProductVariantsRepository,
  QuotationsRepository,
  RepositoryRegistry,
  SellersRepository,
  ShopsRepository,
  StitchRequestsRepository,
  TailorServicesRepository,
  TailorsRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface DashboardRepositories {
  sellers: SellersRepository;
  shops: ShopsRepository;
  tailors: TailorsRepository;
  tailor_services: TailorServicesRepository;
  bank_accounts: BankAccountsRepository;
  payouts: PayoutsRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  orders: OrdersRepository;
  order_items: OrderItemsRepository;
  coupons: CouponsRepository;
  stitch_requests: StitchRequestsRepository;
  quotations: QuotationsRepository;
  addresses: AddressesRepository;
  users: UsersRepository;
  audit_logs: AuditLogsRepository;
  banners?: BannersRepository;
}

export function pickDashboardRepositories(registry: RepositoryRegistry): DashboardRepositories {
  return {
    sellers: registry.sellers,
    shops: registry.shops,
    tailors: registry.tailors,
    tailor_services: registry.tailor_services,
    bank_accounts: registry.bank_accounts,
    payouts: registry.payouts,
    products: registry.products,
    product_variants: registry.product_variants,
    orders: registry.orders,
    order_items: registry.order_items,
    coupons: registry.coupons,
    stitch_requests: registry.stitch_requests,
    quotations: registry.quotations,
    addresses: registry.addresses,
    users: registry.users,
    audit_logs: registry.audit_logs,
    banners: registry.banners,
  };
}
