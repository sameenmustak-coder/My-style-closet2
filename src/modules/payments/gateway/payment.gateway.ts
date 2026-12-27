import crypto from 'node:crypto';
import type { PaymentMethod, Paise } from '../../../shared/index.ts';
import type { PaymentPhase } from '../../../shared/repository/entities.ts';

export interface GatewayOrderLine {
  order_id: number;
  amount_paise: Paise;
  phase: PaymentPhase;
}

export interface GatewayCreateOrderInput {
  method: Exclude<PaymentMethod, 'cod'>;
  total_amount_paise: Paise;
  lines: GatewayOrderLine[];
}

export interface GatewayOrderResult {
  provider: string;
  gateway_order_id: string;
  gateway_refs: Map<number, string>;
}

export interface PaymentGateway {
  readonly providerName: string;
  createOrder(input: GatewayCreateOrderInput): Promise<GatewayOrderResult>;
  signCallback(rawPayload: string): string;
  verifyCallbackSignature(rawPayload: string, signatureHeader: string | undefined): boolean;
}

export class SandboxPaymentGateway implements PaymentGateway {
  readonly providerName = 'sandbox';
  private readonly webhookSecret: string;

  constructor(webhookSecret: string) {
    if (!webhookSecret || webhookSecret.length < 16) {
      throw new Error('SandboxPaymentGateway requires a webhook secret of at least 16 characters');
    }
    this.webhookSecret = webhookSecret;
  }

  async createOrder(input: GatewayCreateOrderInput): Promise<GatewayOrderResult> {
    const gatewayOrderId = `gw_ord_${crypto.randomUUID()}`;
    const gatewayRefs = new Map<number, string>();
    for (const line of input.lines) {
      gatewayRefs.set(line.order_id, `pay_sbx_${crypto.randomUUID()}`);
    }
    return {
      provider: this.providerName,
      gateway_order_id: gatewayOrderId,
      gateway_refs: gatewayRefs,
    };
  }

  signCallback(rawPayload: string): string {
    return crypto.createHmac('sha256', this.webhookSecret).update(rawPayload, 'utf8').digest('hex');
  }

  verifyCallbackSignature(rawPayload: string, signatureHeader: string | undefined): boolean {
    if (!signatureHeader || typeof signatureHeader !== 'string') {
      return false;
    }
    const provided = signatureHeader
      .trim()
      .replace(/^sha256=/i, '')
      .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(provided)) {
      return false;
    }
    const expected = this.signCallback(rawPayload);
    const providedBuf = Buffer.from(provided, 'hex');
    const expectedBuf = Buffer.from(expected, 'hex');
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }
}
