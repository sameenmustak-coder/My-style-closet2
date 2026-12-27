import type { OrderStatus, Paise, StitchingStatus } from '../../../shared/index.ts';
import type {
  Address,
  Coupon,
  Payout,
  Shop,
  Tailor,
  TailorService,
} from '../../../shared/repository/entities.ts';

export const TDS_RATE_PERCENT = 0.1; // Section 194-O per 01_PRD.md §6.1
export const TDS_SECTION = '194-O';
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

export interface SellerDashboardOrderItem {
  id: number;
  variant_id: number;
  product_id: number | null;
  title: string;
  size: string | null;
  colour: string | null;
  sku: string | null;
  quantity: number;
  unit_price_paise: Paise;
  line_total_paise: Paise;
  commission_paise: Paise;
}

export interface SellerDashboardOrderView {
  order_id: number;
  status: OrderStatus;
  order_type: 'ready_made' | 'stitching';
  shop_id: number;
  shop_name: string;
  customer_name: string;
  created_at: string;
  gross_paise: Paise;
  commission_paise: Paise;
  seller_discount_paise: Paise;
  tds_paise: Paise;
  net_paise: Paise;
  funded_by: 'platform' | 'seller' | null;
  items: SellerDashboardOrderItem[];
}

export interface StockAlertItem {
  variant_id: number;
  product_id: number;
  product_title: string;
  shop_id: number;
  shop_name: string;
  size: string;
  colour: string;
  sku: string;
  stock: number;
  severity: 'out_of_stock' | 'low_stock';
}

export interface SellerEarningsSummary {
  total_orders: number;
  eligible_orders_count: number;
  delivered_orders_count: number;
  cancelled_orders_count: number;
  returned_or_refunded_orders_count: number;
  gross_sales_paise: Paise;
  commission_percent: number;
  commission_paise: Paise;
  seller_discount_paise: Paise;
  tds_rate_percent: number;
  tds_section: string;
  tds_deducted_paise: Paise;
  net_earnings_paise: Paise;
}

export interface SellerDashboardView {
  seller: {
    id: number;
    legal_name: string;
    gstin: string | null;
    status: string;
    commission_percent: number;
  };
  shops: Shop[];
  bank_account_masked: {
    account_ref_masked: string;
    upi_id: string;
  } | null;
  earnings: SellerEarningsSummary;
  orders: SellerDashboardOrderView[];
  stock_alerts: StockAlertItem[];
  low_stock_threshold: number;
  payouts: Payout[];
  shop_offers: Coupon[];
}

export interface PackingSlipView {
  order_id: number;
  order_status: OrderStatus;
  generated_at: string;
  shop_name: string;
  shop_address: string;
  shop_city: string;
  seller_legal_name: string;
  seller_gstin: string | null;
  customer_name: string;
  shipping_address: Address | null;
  items: Array<{
    title: string;
    sku: string | null;
    size: string | null;
    colour: string | null;
    quantity: number;
    unit_price_paise: Paise;
    line_total_paise: Paise;
  }>;
  total_items_qty: number;
  subtotal_paise: Paise;
}

export interface TailorDashboardRequestItem {
  stitch_request_id: number;
  customer_name: string;
  fabric_source: 'customer' | 'seller';
  status: StitchingStatus;
  notes?: string;
  latest_quotation_id: number | null;
  latest_quotation_status: string | null;
  quoted_price_paise: Paise | null;
  advance_paise: Paise | null;
  balance_paise: Paise | null;
  promised_date: string | null;
  created_at: string;
}

export interface TailorEarningsSummary {
  total_requests: number;
  pending_quotes_count: number;
  active_jobs_count: number;
  completed_jobs_count: number;
  gross_earnings_paise: Paise;
  commission_percent: number;
  commission_paise: Paise;
  tds_rate_percent: number;
  tds_section: string;
  tds_deducted_paise: Paise;
  net_earnings_paise: Paise;
}

export interface TailorDashboardView {
  tailor: Tailor;
  name: string;
  services: TailorService[];
  earnings: TailorEarningsSummary;
  requests: TailorDashboardRequestItem[];
  status_counts: Record<string, number>;
}
