import type {
  ProductImagesRepository,
  ProductsRepository,
  ProductVariantsRepository,
  RepositoryRegistry,
  ShopsRepository,
  WishlistItemsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface WishlistRepositories {
  wishlist_items: WishlistItemsRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  product_images: ProductImagesRepository;
  shops: ShopsRepository;
}

export function pickWishlistRepositories(registry: RepositoryRegistry): WishlistRepositories {
  return {
    wishlist_items: registry.wishlist_items,
    products: registry.products,
    product_variants: registry.product_variants,
    product_images: registry.product_images,
    shops: registry.shops,
  };
}
