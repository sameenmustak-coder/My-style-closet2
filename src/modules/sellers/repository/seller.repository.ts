import type {
  AuditLogsRepository,
  BankAccountsRepository,
  NotificationsRepository,
  ProductsRepository,
  RepositoryRegistry,
  SellersRepository,
  ShopsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface SellerRepositories {
  sellers: SellersRepository;
  shops: ShopsRepository;
  bank_accounts: BankAccountsRepository;
  audit_logs: AuditLogsRepository;
  notifications: NotificationsRepository;
  products: ProductsRepository;
}

export function pickSellerRepositories(registry: RepositoryRegistry): SellerRepositories {
  return {
    sellers: registry.sellers,
    shops: registry.shops,
    bank_accounts: registry.bank_accounts,
    audit_logs: registry.audit_logs,
    notifications: registry.notifications,
    products: registry.products,
  };
}
