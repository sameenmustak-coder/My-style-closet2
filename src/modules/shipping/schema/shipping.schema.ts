import crypto from 'node:crypto';
import type { ValidationSchema } from '../../../shared/validation.ts';
import type { Shipment, ShipmentEvent } from '../../../shared/repository/entities.ts';

export interface ShippingConfig {
  webhookSecret: string;
}

export function loadShippingConfig(env: NodeJS.ProcessEnv = process.env): ShippingConfig {
  const fromEnv = env.COURIER_WEBHOOK_SECRET?.trim();
  return {
    webhookSecret:
      fromEnv && fromEnv.length >= 16 ? fromEnv : crypto.randomBytes(32).toString('hex'),
  };
}

export interface CreateShipmentDto {
  order_id: number;
  courier?: string;
  tracking_no?: string;
}

export interface IngestShipmentEventDto {
  tracking_no: string;
  status: string;
  at?: string;
}

export interface ShipmentView {
  shipment: Shipment;
  events: ShipmentEvent[];
}

export const createShipmentSchema: ValidationSchema = {
  order_id: { type: 'integer', required: true, min: 1 },
  courier: { type: 'string', required: false, trim: true, maxLength: 64 },
  tracking_no: { type: 'string', required: false, trim: true, maxLength: 64 },
};

export const ingestShipmentEventSchema: ValidationSchema = {
  tracking_no: { type: 'string', required: true, trim: true, maxLength: 64 },
  status: { type: 'string', required: true, trim: true, maxLength: 64 },
  at: { type: 'string', required: false, trim: true, maxLength: 64 },
};
