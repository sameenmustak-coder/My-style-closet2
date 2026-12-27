import type {
  AuditLogsRepository,
  ProductsRepository,
  RepositoryRegistry,
  SettingsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface PricingRepositories {
  products: ProductsRepository;
  settings: SettingsRepository;
  audit_logs: AuditLogsRepository;
}

export function pickPricingRepositories(registry: RepositoryRegistry): PricingRepositories {
  return {
    products: registry.products,
    settings: registry.settings,
    audit_logs: registry.audit_logs,
  };
}
