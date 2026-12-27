import type { Paise } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export interface AddCartItemDto {
  variant_id: number;
  quantity: number;
}

export interface UpdateCartItemDto {
  quantity: number;
}

export const addCartItemSchema: ValidationSchema = {
  variant_id: { type: 'integer', required: true, min: 1 },
  quantity: { type: 'integer', required: true, min: 1 },
};

export const updateCartItemSchema: ValidationSchema = {
  quantity: { type: 'integer', required: true, min: 1 },
};

export type CartItemIssue =
  'removed' | 'hidden' | 'seller_unavailable' | 'out_of_stock' | 'insufficient_stock';

export interface CartItemView {
  id: number;
  variant_id: number;
  product_id: number | null;
  shop_id: number | null;
  shop_name: string | null;
  title: string;
  size: string | null;
  colour: string | null;
  sku: string | null;
  quantity: number;
  current_stock: number;
  unit_price_paise: Paise | null;
  mrp_paise: Paise | null;
  line_total_paise: Paise | null;
  primary_image_url: string | null;
  stitching_available: boolean;
  available: boolean;
  exceeds_stock: boolean;
  issue: CartItemIssue | null;
}

export interface CartSellerGroup {
  shop_id: number | null;
  shop_name: string;
  subtotal_paise: Paise;
  items: CartItemView[];
}

export interface CartView {
  cart_id: number | null;
  items: CartItemView[];
  seller_groups: CartSellerGroup[];
  distinct_item_count: number;
  item_count: number;
  subtotal_paise: Paise;
  mrp_total_paise: Paise;
  savings_paise: Paise;
  has_issues: boolean;
  can_checkout: boolean;
}
