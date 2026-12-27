/**
 * Shared definitions from INDEX.md section 4 (single source of truth).
 * Do not add or rename values without updating INDEX.md first.
 */

export const USER_ROLES = ['guest', 'customer', 'seller', 'tailor', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURN_REQUESTED',
  'RETURNED',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STITCHING_STATUSES = [
  'QUOTE_REQUESTED',
  'QUOTED',
  'ACCEPTED',
  'CUTTING',
  'STITCHING',
  'QUALITY_CHECK',
  'READY',
] as const;
export type StitchingStatus = (typeof STITCHING_STATUSES)[number];

export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['upi', 'card', 'netbanking', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const QUOTATION_STATUSES = ['sent', 'accepted', 'declined', 'expired'] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const OFFER_FUNDING_PARTIES = ['platform', 'seller'] as const;
export type OfferFundingParty = (typeof OFFER_FUNDING_PARTIES)[number];

export const API_PREFIX = '/api/v1';
