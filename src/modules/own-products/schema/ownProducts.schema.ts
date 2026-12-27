import type { OrderStatus, Paise } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const createOwnProductSchema: ValidationSchema = {
  category_id: { type: 'integer', required: true, min: 1 },
  title: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 160 },
  description: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 2000 },
  price_paise: { type: 'integer', required: true, min: 1 },
  mrp_paise: { type: 'integer', required: true, min: 1 },
  cost_paise: { type: 'integer', required: true, min: 0 },
  gst_percent: { type: 'number', required: false, min: 0, max: 28 },
  stitching_available: { type: 'boolean', required: false },
  status: { type: 'string', required: false, enum: ['draft', 'active', 'hidden'] },
  size: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 20 },
  colour: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 40 },
  sku: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 60 },
  stock: { type: 'integer', required: false, min: 0 },
};

export const updateOwnProductCostSchema: ValidationSchema = {
  cost_paise: { type: 'integer', required: true, min: 0 },
};

export interface CreateOwnProductDto {
  category_id: number;
  title: string;
  description: string;
  price_paise: number;
  mrp_paise: number;
  cost_paise: number;
  gst_percent?: number;
  stitching_available?: boolean;
  status?: 'draft' | 'active' | 'hidden';
  size?: string;
  colour?: string;
  sku: string;
  stock?: number;
}

export interface OwnProductView {
  product_id: number;
  shop_id: number;
  category_id: number;
  title: string;
  description: string;
  price_paise: Paise;
  mrp_paise: Paise;
  cost_paise: Paise;
  unit_margin_paise: Paise;
  margin_percent: number;
  gst_percent: number;
  status: 'draft' | 'active' | 'hidden';
  commission_percent: 0;
}

export interface OwnProductOrderMarginView {
  order_id: number;
  status: OrderStatus;
  created_at: string;
  units_sold: number;
  revenue_paise: Paise;
  cost_of_goods_paise: Paise;
  margin_paise: Paise;
  margin_percent: number;
  commission_paise: Paise;
}

export interface OwnProductMarginReportView {
  shop_id: number | null;
  shop_name: string;
  summary: {
    total_orders: number;
    eligible_orders: number;
    units_sold: number;
    revenue_paise: Paise;
    cost_of_goods_paise: Paise;
    margin_paise: Paise;
    margin_percent: number;
    total_commission_paise: Paise;
  };
  orders: OwnProductOrderMarginView[];
}
