import type { ApprovalStatus } from '../../../shared/index.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;
export const HTTP_URL_PATTERN = /^https?:\/\/[^\s]+$/;

export interface SellerOnboardingDto {
  legal_name: string;
  shop_name: string;
  city: string;
  address: string;
  gstin?: string;
  pan?: string;
  account_ref?: string;
  upi_id?: string;
  logo_url?: string;
}

export interface CreateShopDto {
  name: string;
  city: string;
  address: string;
  logo_url?: string;
}

export interface AdminDecisionReasonDto {
  reason: string;
}

export interface SellerStatusHistoryEntry {
  seller_id: number;
  from_status: ApprovalStatus | null;
  to_status: ApprovalStatus;
  reason: string | null;
  changed_by_user_id: number;
  at: string;
}

export interface MaskedBankAccount {
  id: number;
  seller_id: number;
  account_ref_masked: string;
  upi_id: string;
  created_at: string;
  updated_at: string;
}

export interface PublicSellerDirectoryShop {
  id: number;
  name: string;
  city: string;
  address: string;
  logo_url: string | null;
  active_product_count: number;
}

export interface PublicSellerDirectoryItem {
  seller_id: number;
  legal_name: string;
  shops: PublicSellerDirectoryShop[];
}

export const sellerOnboardingSchema: ValidationSchema = {
  legal_name: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 120 },
  shop_name: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 120 },
  city: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 80 },
  address: { type: 'string', required: true, trim: true, minLength: 5, maxLength: 250 },
  gstin: { type: 'string', required: false, trim: true, pattern: GSTIN_PATTERN },
  pan: { type: 'string', required: false, trim: true, pattern: PAN_PATTERN },
  account_ref: { type: 'string', required: false, trim: true, minLength: 4, maxLength: 64 },
  upi_id: { type: 'string', required: false, trim: true, pattern: UPI_ID_PATTERN },
  logo_url: {
    type: 'string',
    required: false,
    trim: true,
    maxLength: 500,
    pattern: HTTP_URL_PATTERN,
  },
};

export const createShopSchema: ValidationSchema = {
  name: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 120 },
  city: { type: 'string', required: true, trim: true, minLength: 2, maxLength: 80 },
  address: { type: 'string', required: true, trim: true, minLength: 5, maxLength: 250 },
  logo_url: {
    type: 'string',
    required: false,
    trim: true,
    maxLength: 500,
    pattern: HTTP_URL_PATTERN,
  },
};

export const adminDecisionReasonSchema: ValidationSchema = {
  reason: { type: 'string', required: true, trim: true, minLength: 3, maxLength: 300 },
};
