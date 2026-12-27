import type {
  CartItemsRepository,
  CartsRepository,
  ProductImagesRepository,
  ProductsRepository,
  ProductVariantsRepository,
  RepositoryRegistry,
  ShopsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface CartRepositories {
  carts: CartsRepository;
  cart_items: CartItemsRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  product_images: ProductImagesRepository;
  shops: ShopsRepository;
}

export function pickCartRepositories(registry: RepositoryRegistry): CartRepositories {
  return {
    carts: registry.carts,
    cart_items: registry.cart_items,
    products: registry.products,
    product_variants: registry.product_variants,
    product_images: registry.product_images,
    shops: registry.shops,
  };
}
