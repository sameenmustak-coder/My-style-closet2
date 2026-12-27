import type { Paise, UtcIsoString } from '../../../shared/types.ts';

export interface HomeCategoryTile {
  id: number;
  name: string;
  slug: string;
  product_count: number;
  image_url: string | null;
}

export interface HomeProductCard {
  id: number;
  shop_id: number;
  shop_name: string;
  category_id: number;
  category_name: string;
  title: string;
  description: string;
  price_paise: Paise;
  mrp_paise: Paise;
  stitching_available: boolean;
  primary_image_url: string | null;
  rating_avg: number | null;
  rating_count: number;
  in_stock: boolean;
  created_at: UtcIsoString;
}

export interface HomeOfferBanner {
  id: number;
  title: string;
  image_url: string;
  target_url: string | null;
  is_paid: boolean;
  active: boolean;
}

export interface HomePayload {
  categories: HomeCategoryTile[];
  featured: HomeProductCard[];
  new_arrivals: HomeProductCard[];
  offer_banners: HomeOfferBanner[];
}
