import crypto from 'node:crypto';
import {
  PAYMENT_METHODS,
  type OrderStatus,
  type PaymentMethod,
  type PaymentPhase,
  type PaymentStatus,
  type Paise,
  ValidationError,
} from '../../../shared/index.ts';
import type { Payment } from '../../../shared/repository/entities.ts';
import type { ValidationSchema } from '../../../shared/validation.ts';

export const PAYMENT_PHASES = ['full', 'advance', 'balance'] as const;

export interface PaymentConfig {
  webhookSecret: string;
  sandboxMode: boolean;
}

export function loadPaymentConfig(env: NodeJS.ProcessEnv = process.env): PaymentConfig {
  const secretFromEnv = env.PAYMENT_WEBHOOK_SECRET?.trim();
  return {
    // Ephemeral per-process HMAC secret when unset; never hardcode a literal secret.
    webhookSecret:
      secretFromEnv && secretFromEnv.length >= 16
        ? secretFromEnv
        : crypto.randomBytes(32).toString('hex'),
    sandboxMode: env.NODE_ENV !== 'production' || env.PAYMENT_SANDBOX !== 'false',
  };
}

export interface InitiatePaymentDto {
  order_id?: number;
  order_ids?: number[];
  method: PaymentMethod;
  phase?: PaymentPhase;
  upi_handle?: string;
}

export interface PaymentCallbackDto {
  gateway_ref?: string;
  gateway_order_id?: string;
  status: 'paid' | 'failed';
  amount_paise?: Paise;
  failure_reason?: string;
  event_id?: string;
  timestamp?: string;
}

export interface SandboxCompletePaymentDto {
  outcome: 'paid' | 'failed';
  failure_reason?: string;
}

export interface PaymentAttemptResult {
  payment: Payment;
  order_status: OrderStatus;
  phase: PaymentPhase;
}

export interface InitiatePaymentResult {
  gateway_order_id: string | null;
  provider: string;
  method: PaymentMethod;
  phase: PaymentPhase;
  total_amount_paise: Paise;
  requires_gateway_confirmation: boolean;
  payments: PaymentAttemptResult[];
}

export interface HandlePaymentCallbackResult {
  processed: boolean;
  idempotent_replay: boolean;
  late_callback: boolean;
  outcome: 'paid' | 'failed' | 'refunded_late' | 'ignored_late_failure' | 'replayed';
  message: string;
  payments: Payment[];
  order_statuses: Array<{ order_id: number; status: OrderStatus }>;
  refund_ids: number[];
}

export interface OrderPaymentSummary {
  order_id: number;
  latest_method: PaymentMethod | null;
  latest_status: PaymentStatus | null;
  latest_phase: PaymentPhase | null;
  paid_paise: Paise;
  remaining_balance_paise: Paise;
  advance_paid: boolean;
  balance_paid: boolean;
  cod_confirmed: boolean;
  can_retry_payment: boolean;
  can_pay_balance: boolean;
  payments: Payment[];
}

export const initiatePaymentSchema: ValidationSchema = {
  order_id: { type: 'integer', required: false, min: 1 },
  order_ids: { type: 'array', required: false, minLength: 1, maxLength: 20 },
  method: { type: 'string', required: true, enum: PAYMENT_METHODS },
  phase: { type: 'string', required: false, enum: PAYMENT_PHASES },
  upi_handle: {
    type: 'string',
    required: false,
    trim: true,
    minLength: 3,
    maxLength: 80,
    pattern: /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/,
  },
};

export const paymentCallbackSchema: ValidationSchema = {
  gateway_ref: { type: 'string', required: false, trim: true, minLength: 3, maxLength: 128 },
  gateway_order_id: { type: 'string', required: false, trim: true, minLength: 3, maxLength: 128 },
  status: { type: 'string', required: true, enum: ['paid', 'failed'] },
  amount_paise: { type: 'integer', required: false, min: 0 },
  failure_reason: { type: 'string', required: false, trim: true, maxLength: 240 },
  event_id: { type: 'string', required: false, trim: true, maxLength: 128 },
  timestamp: { type: 'string', required: false, trim: true, maxLength: 64 },
};

export const sandboxCompletePaymentSchema: ValidationSchema = {
  outcome: { type: 'string', required: true, enum: ['paid', 'failed'] },
  failure_reason: { type: 'string', required: false, trim: true, maxLength: 240 },
};

export function normalizePaymentOrderIds(
  dto: Pick<InitiatePaymentDto, 'order_id' | 'order_ids'>,
): number[] {
  const combined: number[] = [];
  if (dto.order_id !== undefined) {
    combined.push(dto.order_id);
  }
  if (dto.order_ids !== undefined) {
    for (let i = 0; i < dto.order_ids.length; i += 1) {
      const val = dto.order_ids[i];
      if (typeof val !== 'number' || !Number.isInteger(val) || val <= 0) {
        throw new ValidationError('Invalid order_ids', [
          { field: `order_ids[${i}]`, message: 'order_ids must contain positive integers' },
        ]);
      }
      combined.push(val);
    }
  }

  const unique = Array.from(new Set(combined));
  if (unique.length === 0) {
    throw new ValidationError('Order ID is required', [
      { field: 'order_id', message: 'Provide order_id or order_ids to initiate payment' },
    ]);
  }
  return unique;
}
