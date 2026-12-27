import type {
  BannersRepository,
  CategoriesRepository,
  ProductImagesRepository,
  ProductVariantsRepository,
  RepositoryRegistry,
  ReviewsRepository,
  ShopsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface StorefrontRepositories {
  categories: CategoriesRepository;
  product_variants: ProductVariantsRepository;
  product_images: ProductImagesRepository;
  shops: ShopsRepository;
  reviews: ReviewsRepository;
  banners: BannersRepository;
}

export function pickStorefrontRepositories(registry: RepositoryRegistry): StorefrontRepositories {
  return {
    categories: registry.categories,
    product_variants: registry.product_variants,
    product_images: registry.product_images,
    shops: registry.shops,
    reviews: registry.reviews,
    banners: registry.banners,
  };
}
