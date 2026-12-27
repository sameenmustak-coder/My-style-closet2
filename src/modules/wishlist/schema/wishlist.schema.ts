import type { Paise, UtcIsoString } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export interface AddWishlistItemDto {
  product_id: number;
}

export const addWishlistItemSchema: ValidationSchema = {
  product_id: { type: 'integer', required: true, min: 1 },
};

export type WishlistUnavailableReason = 'removed' | 'hidden' | 'seller_unavailable';

export interface WishlistItemView {
  id: number;
  product_id: number;
  added_at: UtcIsoString;
  available: boolean;
  unavailable_reason: WishlistUnavailableReason | null;
  in_stock: boolean;
  title: string;
  shop_name: string | null;
  price_paise: Paise | null;
  mrp_paise: Paise | null;
  primary_image_url: string | null;
  stitching_available: boolean;
}
