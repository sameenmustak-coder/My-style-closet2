import type { ApprovalStatus, OrderStatus, Paise, PaymentStatus } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';
import type {
  AuditLog,
  Coupon,
  Order,
  Payment,
  Product,
  Refund,
  ReturnRequest,
  Review,
  Seller,
  Shipment,
  Tailor,
} from '../../../shared/repository/entities.ts';

export const commissionPercentSchema: ValidationSchema = {
  commission_percent: { type: 'number', required: true, min: 0, max: 50 },
};

export const disputeDecisionSchema: ValidationSchema = {
  decision: { type: 'string', required: true, enum: ['refund', 'rework', 'reject'] },
  reason: { type: 'string', required: false, trim: true, minLength: 2, maxLength: 500 },
  refund_amount_paise: { type: 'integer', required: false, min: 1 },
};

export const moderateProductSchema: ValidationSchema = {
  status: { type: 'string', required: true, enum: ['active', 'hidden', 'draft'] },
  reason: { type: 'string', required: false, trim: true, maxLength: 300 },
};

export const moderateReviewSchema: ValidationSchema = {
  action: { type: 'string', required: true, enum: ['approve', 'remove'] },
  reason: { type: 'string', required: false, trim: true, maxLength: 300 },
};

export const platformProductSchema: ValidationSchema = {
  category_id: { type: 'integer', required: true, min: 1 },
  title: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 160 },
  description: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 2000 },
  price_paise: { type: 'integer', required: true, min: 1 },
  mrp_paise: { type: 'integer', required: true, min: 1 },
  gst_percent: { type: 'number', required: false, min: 0, max: 28 },
  stitching_available: { type: 'boolean', required: false },
  status: { type: 'string', required: false, enum: ['draft', 'active', 'hidden'] },
  size: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 20 },
  colour: { type: 'string', required: false, trim: true, minLength: 1, maxLength: 40 },
  sku: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 60 },
  stock: { type: 'integer', required: false, min: 0 },
};

export interface PendingApprovalsView {
  sellers: Seller[];
  tailors: Tailor[];
}

export interface CommissionSettingsView {
  default_commission_percent: number;
  category_commissions: Array<{
    category_id: number;
    category_name: string;
    commission_percent: number;
  }>;
  seller_commissions: Array<{
    seller_id: number;
    legal_name: string;
    status: ApprovalStatus;
    commission_percent: number;
  }>;
}

export interface OperationsMonitorView {
  summary: {
    total_orders: number;
    total_payments: number;
    paid_payments: number;
    failed_payments: number;
    total_refunds: number;
    total_shipments: number;
    order_status_counts: Partial<Record<OrderStatus, number>>;
    payment_status_counts: Partial<Record<PaymentStatus, number>>;
  };
  orders: Order[];
  payments: Payment[];
  refunds: Refund[];
  shipments: Shipment[];
}

export interface DisputeItemView extends ReturnRequest {
  order_status: OrderStatus | null;
  order_total_paise: Paise | null;
  customer_name: string;
}

export interface TopSellerReportRow {
  seller_id: number;
  legal_name: string;
  orders_count: number;
  gross_sales_paise: Paise;
  commission_paise: Paise;
}

export interface AdminReportsView {
  sales: {
    total_orders: number;
    eligible_orders: number;
    delivered_orders: number;
    cancelled_orders: number;
    returned_or_refunded_orders: number;
    gross_sales_paise: Paise;
    platform_commission_paise: Paise;
    total_refunded_paise: Paise;
    return_rate_percent: number;
    pending_payouts_paise: Paise;
    paid_payouts_paise: Paise;
  };
  top_sellers: TopSellerReportRow[];
  offers_count: number;
  pending_seller_approvals: number;
  pending_tailor_approvals: number;
  open_disputes_count: number;
  flagged_reviews_count: number;
}

export interface AuditLogEntryView extends AuditLog {
  actor_name: string;
  actor_role: string;
}

export const customerStatusSchema: ValidationSchema = {
  status: { type: 'string', required: true, enum: ['active', 'blocked'] },
};

export interface AdminCustomerRow {
  id: number;
  name: string;
  phone: string | null;
  email: string;
  status: 'active' | 'blocked';
  orders_count: number;
  total_spent_paise: Paise;
  created_at: string;
}

export interface AdminProductRow extends Product {
  shop_name: string;
  category_name: string;
  total_stock: number;
}

export interface AdminOverviewPayload {
  approvals: PendingApprovalsView;
  commission: CommissionSettingsView;
  offers: Coupon[];
  monitor: OperationsMonitorView;
  disputes: DisputeItemView[];
  reports: AdminReportsView;
  flagged_reviews: Review[];
  platform_products: Product[];
  audit_logs: AuditLogEntryView[];
}
