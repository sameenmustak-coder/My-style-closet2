import type {
  AuditLogsRepository,
  CategoriesRepository,
  ProductImagesRepository,
  ProductsRepository,
  ProductVariantsRepository,
  RepositoryRegistry,
  ReviewsRepository,
  SellersRepository,
  SettingsRepository,
  ShopsRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface CatalogueRepositories {
  categories: CategoriesRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  product_images: ProductImagesRepository;
  sellers: SellersRepository;
  shops: ShopsRepository;
  reviews: ReviewsRepository;
  users: UsersRepository;
  settings: SettingsRepository;
  audit_logs: AuditLogsRepository;
}

export function pickCatalogueRepositories(registry: RepositoryRegistry): CatalogueRepositories {
  return {
    categories: registry.categories,
    products: registry.products,
    product_variants: registry.product_variants,
    product_images: registry.product_images,
    sellers: registry.sellers,
    shops: registry.shops,
    reviews: registry.reviews,
    users: registry.users,
    settings: registry.settings,
    audit_logs: registry.audit_logs,
  };
}
