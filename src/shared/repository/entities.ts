import type {
  ApprovalStatus,
  OfferFundingParty,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  QuotationStatus,
  StitchingStatus,
  UserRole,
} from '../constants.ts';
import type { Paise, UtcIsoString } from '../types.ts';

/**
 * Exact entity definitions matching 04_Database_Design.md sections 3–9.
 * Money fields are whole paise integers; timestamps are UTC ISO strings.
 */
export interface DbRecord {
  id: number;
  created_at: UtcIsoString;
  updated_at: UtcIsoString;
}

export type CreateInput<T extends DbRecord> = Omit<T, 'id' | 'created_at' | 'updated_at'>;
export type UpdateInput<T extends DbRecord> = Partial<CreateInput<T>> & {
  updated_at?: UtcIsoString;
};

// Section 3: User Management
export interface User extends DbRecord {
  role: Exclude<UserRole, 'guest'>;
  name: string;
  email: string;
  phone?: string | null;
  password_hash: string;
  status: 'active' | 'blocked';
}

export interface OtpCode extends DbRecord {
  user_id: number;
  code_hash: string;
  expires_at: UtcIsoString;
  attempts: number;
}

export interface Session extends DbRecord {
  user_id: number;
  device: string;
  expires_at: UtcIsoString;
  revoked: boolean;
}

export interface AuditLog extends DbRecord {
  user_id: number;
  action: string;
  entity: string;
  entity_id: number;
}

// Section 4: Customer Management
export interface CustomerProfile extends DbRecord {
  user_id: number;
  birth_date: string | null;
  preferred_language: string;
}

export interface Address extends DbRecord {
  user_id: number;
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

export interface MeasurementProfile extends DbRecord {
  user_id: number;
  label: string;
  measurements: Record<string, number>;
  unit: 'inch' | 'cm';
}

export interface Cart extends DbRecord {
  user_id: number;
}

export interface CartItem extends DbRecord {
  cart_id: number;
  variant_id: number;
  quantity: number;
}

export interface WishlistItem extends DbRecord {
  user_id: number;
  product_id: number;
}

// Section 5: Seller and Shop Management
export interface Seller extends DbRecord {
  user_id: number;
  legal_name: string;
  gstin: string | null;
  pan: string | null;
  status: ApprovalStatus;
  commission_percent: number;
}

export interface Shop extends DbRecord {
  seller_id: number;
  name: string;
  city: string;
  address: string;
  logo_url: string | null;
  active: boolean;
  is_platform_owned?: boolean;
}

export interface Tailor extends DbRecord {
  user_id: number;
  status: ApprovalStatus;
  turnaround_days: number;
  service_area: string;
  rating_avg: number;
}

export interface TailorService extends DbRecord {
  tailor_id: number;
  garment_type: string;
  base_price_paise: Paise;
}

export interface BankAccount extends DbRecord {
  seller_id: number;
  account_ref: string;
  upi_id: string;
}

export interface Payout extends DbRecord {
  seller_id: number;
  gross_paise: Paise;
  commission_paise: Paise;
  tax_deducted_paise: Paise;
  net_paise: Paise;
  status: 'pending' | 'paid';
}

// Section 6: Product Management
export interface Category extends DbRecord {
  parent_id: number | null;
  name: string;
  slug: string;
}

export interface Product extends DbRecord {
  shop_id: number;
  category_id: number;
  title: string;
  description: string;
  price_paise: Paise;
  mrp_paise: Paise;
  cost_paise?: Paise | null;
  gst_percent: number;
  stitching_available: boolean;
  status: 'draft' | 'active' | 'hidden';
}

export interface ProductVariant extends DbRecord {
  product_id: number;
  size: string;
  colour: string;
  sku: string;
  stock: number;
}

export interface ProductImage extends DbRecord {
  product_id: number;
  url: string;
  position: number;
}

export interface Review extends DbRecord {
  product_id: number;
  user_id: number;
  rating: number;
  comment: string;
  verified_buyer?: boolean;
  abuse_reported?: boolean;
  seller_reply?: string | null;
  seller_replied_at?: UtcIsoString | null;
}

// Section 7: Orders, Payments, Offers and Delivery
export interface Order extends DbRecord {
  user_id: number;
  address_id: number;
  status: OrderStatus;
  subtotal_paise: Paise;
  discount_paise: Paise;
  delivery_paise: Paise;
  tax_paise: Paise;
  total_paise: Paise;
  funded_by?: OfferFundingParty | null;
  order_type?: 'ready_made' | 'stitching';
  advance_paise?: Paise | null;
  balance_paise?: Paise | null;
  balance_paid_paise?: Paise | null;
  idempotency_key?: string | null;
  idempotency_payload_hash?: string | null;
  checkout_group_id?: string | null;
}

export interface OrderItem extends DbRecord {
  order_id: number;
  variant_id: number;
  shop_id: number;
  quantity: number;
  unit_price_paise: Paise;
  commission_paise: Paise;
}

export type PaymentPhase = 'full' | 'advance' | 'balance';

export interface Payment extends DbRecord {
  order_id: number;
  method: PaymentMethod;
  status: PaymentStatus;
  gateway_ref: string;
  amount_paise: Paise;
  payment_phase?: PaymentPhase;
  gateway_order_id?: string | null;
  failure_reason?: string | null;
  verified_at?: UtcIsoString | null;
}

export interface Refund extends DbRecord {
  payment_id: number;
  amount_paise: Paise;
  reason: string;
  status: string;
}

export interface Shipment extends DbRecord {
  order_id: number;
  courier: string;
  tracking_no: string;
  status: string;
}

export interface ShipmentEvent extends DbRecord {
  shipment_id: number;
  status: string;
  at: UtcIsoString;
}

export type OfferType =
  'percent' | 'flat' | 'first_order' | 'free_delivery' | 'seasonal' | 'stitching';

export interface Coupon extends DbRecord {
  code: string;
  type: OfferType;
  value: number;
  max_discount_paise: Paise;
  min_order_paise: Paise;
  valid_from: UtcIsoString;
  valid_to: UtcIsoString;
  usage_limit: number;
  funded_by: OfferFundingParty;
  value_kind?: 'percent' | 'flat';
  per_customer_limit?: number | null;
  is_automatic?: boolean;
  active?: boolean;
  shop_id?: number | null;
  category_ids?: number[];
  min_item_price_paise?: Paise | null;
  description?: string;
}

export interface CouponRedemption extends DbRecord {
  coupon_id: number;
  user_id: number;
  order_id: number;
}

// Section 8: Custom Stitching
export interface StitchRequest extends DbRecord {
  user_id: number;
  tailor_id: number;
  measurement_id: number;
  fabric_source: 'customer' | 'seller';
  status: StitchingStatus;
  order_id?: number | null;
}

export interface Quotation extends DbRecord {
  stitch_request_id: number;
  price_paise: Paise;
  promised_date: string;
  expires_at: UtcIsoString;
  status: QuotationStatus;
}

export interface StitchDesignImage extends DbRecord {
  stitch_request_id: number;
  url: string;
}

export interface StitchProgress extends DbRecord {
  stitch_request_id: number;
  stage: string;
  at: UtcIsoString;
}

export type NotificationChannel = 'sms' | 'email' | 'push';
export type NotificationDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'failed';

export interface Notification extends DbRecord {
  user_id: number;
  channel: string;
  message: string;
  delivery_status: string;
  title?: string;
  recipient?: string;
  event_type?: string;
  error?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface Banner extends DbRecord {
  title: string;
  image_url: string;
  target_url: string | null;
  is_paid: boolean;
  active: boolean;
}

export interface ReturnRequest extends DbRecord {
  order_id: number;
  user_id: number;
  reason: string;
  photos: string[];
  status: string;
  refund_id: number | null;
}

export interface Setting extends DbRecord {
  key: string;
  value: string;
}
