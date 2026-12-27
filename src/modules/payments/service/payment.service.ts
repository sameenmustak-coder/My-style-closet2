import crypto from 'node:crypto';
import {
  ConflictError,
  NotFoundError,
  type OrderStatus,
  type PaymentMethod,
  UnauthorizedError,
  ValidationError,
} from '../../../shared/index.ts';
import type { Order, Payment, PaymentPhase } from '../../../shared/repository/entities.ts';
import type { OrderPaymentReader, OrderService } from '../../orders/service/order.service.ts';
import type { PricingService } from '../../pricing/service/pricing.service.ts';
import type { PaymentGateway } from '../gateway/payment.gateway.ts';
import type { PaymentRepositories } from '../repository/payment.repository.ts';
import {
  type HandlePaymentCallbackResult,
  type InitiatePaymentDto,
  type InitiatePaymentResult,
  normalizePaymentOrderIds,
  type OrderPaymentSummary,
  type PaymentAttemptResult,
  type PaymentCallbackDto,
  type SandboxCompletePaymentDto,
} from '../schema/payment.schema.ts';

export interface PaymentServiceOptions {
  repos: PaymentRepositories;
  orderService: OrderService;
  pricingService: PricingService;
  gateway: PaymentGateway;
}

interface PlannedOrderCharge {
  order: Order;
  phase: PaymentPhase;
  amountPaise: number;
}

export class PaymentService implements OrderPaymentReader {
  private readonly repos: PaymentRepositories;
  private readonly orderService: OrderService;
  private readonly pricingService: PricingService;
  private readonly gateway: PaymentGateway;

  constructor(options: PaymentServiceOptions) {
    this.repos = options.repos;
    this.orderService = options.orderService;
    this.pricingService = options.pricingService;
    this.gateway = options.gateway;
  }

  private async resolveChargePlan(
    order: Order,
    requestedPhase?: PaymentPhase,
  ): Promise<PlannedOrderCharge> {
    if (
      order.status === 'CANCELLED' ||
      order.status === 'RETURNED' ||
      order.status === 'REFUNDED'
    ) {
      throw new ConflictError(`Order #${order.id} cannot be paid in status ${order.status}`);
    }

    const existingPayments = await this.repos.payments.findByOrderId(order.id);
    const isStitching = order.order_type === 'stitching';

    let phase: PaymentPhase;
    if (requestedPhase) {
      phase = requestedPhase;
    } else if (isStitching) {
      phase = order.status === 'PLACED' ? 'advance' : 'balance';
    } else {
      phase = 'full';
    }

    if (isStitching && phase === 'full') {
      throw new ValidationError('Custom stitching orders use 50% advance and balance payments', [
        { field: 'phase', message: 'Use advance or balance phase for custom stitching orders' },
      ]);
    }
    if (!isStitching && (phase === 'advance' || phase === 'balance')) {
      throw new ValidationError('Ready-made orders do not support split stitching phases', [
        { field: 'phase', message: 'Use full phase for ready-made orders' },
      ]);
    }

    if (phase === 'full' || phase === 'advance') {
      if (order.status !== 'PLACED') {
        throw new ConflictError(`Order #${order.id} is already ${order.status}`);
      }
      const alreadyPaidOrCod = existingPayments.some(
        (p) =>
          (p.payment_phase ?? (isStitching ? 'advance' : 'full')) === phase &&
          (p.status === 'paid' || p.method === 'cod'),
      );
      if (alreadyPaidOrCod) {
        throw new ConflictError(`Order #${order.id} already has a settled ${phase} payment`);
      }

      const amountPaise =
        phase === 'advance'
          ? (order.advance_paise ?? Math.round(order.total_paise * 0.5))
          : order.total_paise;

      return { order, phase, amountPaise };
    }

    // phase === 'balance'
    if (order.status === 'PLACED') {
      throw new ConflictError(
        `Pay the 50% advance for stitching order #${order.id} before settling the balance`,
      );
    }
    if (order.status === 'DELIVERED') {
      throw new ConflictError(`Order #${order.id} has already been delivered`);
    }

    const totalBalance = order.balance_paise ?? 0;
    const paidBalance = order.balance_paid_paise ?? 0;
    const remaining = Math.max(0, totalBalance - paidBalance);
    const alreadyPaidBalance = existingPayments.some(
      (p) => p.payment_phase === 'balance' && p.status === 'paid',
    );
    if (remaining <= 0 || alreadyPaidBalance) {
      throw new ConflictError(`Remaining balance for order #${order.id} is already paid`);
    }

    return { order, phase: 'balance', amountPaise: remaining };
  }

  async initiatePayment(userId: number, dto: InitiatePaymentDto): Promise<InitiatePaymentResult> {
    const orderIds = normalizePaymentOrderIds(dto);
    const orders = await this.orderService.getOrdersForPayment(userId, orderIds);

    const plans: PlannedOrderCharge[] = [];
    for (const order of orders) {
      plans.push(await this.resolveChargePlan(order, dto.phase));
    }

    const totalAmountPaise = plans.reduce((sum, p) => sum + p.amountPaise, 0);
    const summaryPhase: PaymentPhase = plans[0]!.phase;

    if (dto.method === 'cod') {
      if (plans.some((p) => p.order.order_type === 'stitching' || p.phase !== 'full')) {
        throw new ValidationError('Cash on Delivery is not available for custom stitching orders', [
          {
            field: 'method',
            message: 'Custom stitching orders require online payment for advance and balance',
          },
        ]);
      }
      const settings = await this.pricingService.getSettings();
      if (totalAmountPaise > settings.cod_limit_paise) {
        throw new ValidationError(
          `Cash on Delivery is allowed only up to ₹${(settings.cod_limit_paise / 100).toFixed(
            2,
          )} (order total ₹${(totalAmountPaise / 100).toFixed(2)})`,
          [
            {
              field: 'method',
              message: `Order total exceeds the COD limit of ₹${(
                settings.cod_limit_paise / 100
              ).toFixed(2)}`,
            },
          ],
        );
      }

      const results: PaymentAttemptResult[] = [];
      for (const plan of plans) {
        const payment = await this.repos.payments.create({
          order_id: plan.order.id,
          method: 'cod',
          status: 'pending',
          gateway_ref: `cod_${crypto.randomUUID()}`,
          gateway_order_id: null,
          amount_paise: plan.amountPaise,
          payment_phase: plan.phase,
          failure_reason: null,
          verified_at: null,
        });

        const confirmed = await this.orderService.confirmOrderAfterPayment(plan.order.id, {
          phase: plan.phase,
          method: 'cod',
          amountPaise: plan.amountPaise,
        });

        results.push({
          payment,
          order_status: confirmed.order.status,
          phase: plan.phase,
        });
      }

      return {
        gateway_order_id: null,
        provider: 'cod',
        method: 'cod',
        phase: summaryPhase,
        total_amount_paise: totalAmountPaise,
        requires_gateway_confirmation: false,
        payments: results,
      };
    }

    const gatewayOrder = await this.gateway.createOrder({
      method: dto.method,
      total_amount_paise: totalAmountPaise,
      lines: plans.map((p) => ({
        order_id: p.order.id,
        amount_paise: p.amountPaise,
        phase: p.phase,
      })),
    });

    const results: PaymentAttemptResult[] = [];
    for (const plan of plans) {
      const gatewayRef = gatewayOrder.gateway_refs.get(plan.order.id)!;
      const payment = await this.repos.payments.create({
        order_id: plan.order.id,
        method: dto.method,
        status: 'pending',
        gateway_ref: gatewayRef,
        gateway_order_id: gatewayOrder.gateway_order_id,
        amount_paise: plan.amountPaise,
        payment_phase: plan.phase,
        failure_reason: null,
        verified_at: null,
      });

      results.push({
        payment,
        order_status: plan.order.status,
        phase: plan.phase,
      });
    }

    return {
      gateway_order_id: gatewayOrder.gateway_order_id,
      provider: gatewayOrder.provider,
      method: dto.method,
      phase: summaryPhase,
      total_amount_paise: totalAmountPaise,
      requires_gateway_confirmation: true,
      payments: results,
    };
  }

  async handleCallback(
    rawPayload: string,
    signatureHeader: string | undefined,
    dto: PaymentCallbackDto,
  ): Promise<HandlePaymentCallbackResult> {
    if (!this.gateway.verifyCallbackSignature(rawPayload, signatureHeader)) {
      throw new UnauthorizedError('Invalid or missing payment callback signature');
    }

    if (!dto.gateway_ref && !dto.gateway_order_id) {
      throw new ValidationError('Missing gateway payment identifier', [
        { field: 'gateway_ref', message: 'Provide gateway_ref or gateway_order_id' },
      ]);
    }

    let targets: Payment[] = [];
    if (dto.gateway_ref) {
      const single = await this.repos.payments.findByGatewayRef(dto.gateway_ref);
      if (!single) {
        throw new NotFoundError('Payment reference not found');
      }
      if (
        dto.gateway_order_id &&
        single.gateway_order_id &&
        single.gateway_order_id !== dto.gateway_order_id
      ) {
        throw new ValidationError('Mismatched gateway_ref and gateway_order_id');
      }
      targets = [single];
    } else if (dto.gateway_order_id) {
      targets = await this.repos.payments.findWhere(
        (p) => p.gateway_order_id === dto.gateway_order_id,
      );
      if (targets.length === 0) {
        throw new NotFoundError('Gateway order reference not found');
      }
    }

    if (targets.some((p) => p.method === 'cod')) {
      throw new ConflictError('Cash on Delivery payments are not settled via online callbacks');
    }

    const expectedTotalPaise = targets.reduce((sum, p) => sum + p.amount_paise, 0);
    if (dto.amount_paise !== undefined && dto.amount_paise !== expectedTotalPaise) {
      throw new ConflictError(
        `Callback amount mismatch (expected ${expectedTotalPaise} paise, got ${dto.amount_paise} paise)`,
      );
    }

    // Duplicate callback check: all targets already share exact terminal state.
    if (targets.every((p) => p.status === dto.status)) {
      const orderStatuses: Array<{ order_id: number; status: OrderStatus }> = [];
      for (const p of targets) {
        const order = await this.orderService.getOrderRecordById(p.order_id);
        if (order) {
          orderStatuses.push({ order_id: order.id, status: order.status });
        }
      }
      return {
        processed: false,
        idempotent_replay: true,
        late_callback: false,
        outcome: 'replayed',
        message: 'Duplicate callback ignored (already processed).',
        payments: targets,
        order_statuses: orderStatuses,
        refund_ids: [],
      };
    }

    const nowIso = new Date().toISOString();
    const updatedPayments: Payment[] = [];
    const orderStatuses: Array<{ order_id: number; status: OrderStatus }> = [];
    const refundIds: number[] = [];
    let anyLateRefund = false;
    let anyLateIgnoredFailure = false;

    for (const payment of targets) {
      const order = await this.orderService.getOrderRecordById(payment.order_id);
      if (!order) {
        throw new NotFoundError(`Order #${payment.order_id} not found`);
      }
      const phase: PaymentPhase =
        payment.payment_phase ?? (order.order_type === 'stitching' ? 'advance' : 'full');

      // Duplicate per-item terminal match inside multi-payment callback.
      if (payment.status === dto.status) {
        updatedPayments.push(payment);
        orderStatuses.push({ order_id: order.id, status: order.status });
        continue;
      }

      if (dto.status === 'failed') {
        // Late failed callback arriving after this payment or order already succeeded.
        if (payment.status === 'paid' || payment.status === 'refunded') {
          anyLateIgnoredFailure = true;
          updatedPayments.push(payment);
          orderStatuses.push({ order_id: order.id, status: order.status });
          continue;
        }

        const updated = (await this.repos.payments.update(payment.id, {
          status: 'failed',
          failure_reason: dto.failure_reason ?? 'Payment declined at gateway',
          verified_at: nowIso,
        })) ?? {
          ...payment,
          status: 'failed' as const,
          failure_reason: dto.failure_reason ?? 'Payment declined at gateway',
          verified_at: nowIso,
        };
        updatedPayments.push(updated);
        orderStatuses.push({ order_id: order.id, status: order.status });

        const orderAlreadyPaid =
          (phase === 'balance' && (order.balance_paid_paise ?? 0) >= (order.balance_paise ?? 0)) ||
          (phase !== 'balance' && order.status !== 'PLACED');

        if (orderAlreadyPaid) {
          anyLateIgnoredFailure = true;
        } else {
          await this.repos.notifications.create({
            user_id: order.user_id,
            channel: 'sms',
            message: `Payment failed for order #${order.id}. You can retry online payment or choose an eligible method.`,
            delivery_status: 'sent',
          });
        }
        continue;
      }

      // dto.status === 'paid'
      // Late paid callback after this attempt already failed/refunded OR order is cancelled/already settled.
      const attemptPreviouslyFailed = payment.status === 'failed' || payment.status === 'refunded';
      const existingPaidSamePhase = (await this.repos.payments.findByOrderId(order.id)).some(
        (other) =>
          other.id !== payment.id &&
          (other.payment_phase ?? (order.order_type === 'stitching' ? 'advance' : 'full')) ===
            phase &&
          other.status === 'paid',
      );

      let conflictReason: 'cancelled_or_refunded' | 'already_settled' | null = null;
      let latestOrder = order;

      if (
        order.status === 'CANCELLED' ||
        order.status === 'RETURNED' ||
        order.status === 'REFUNDED'
      ) {
        conflictReason = 'cancelled_or_refunded';
      } else if (attemptPreviouslyFailed || existingPaidSamePhase) {
        conflictReason = 'already_settled';
      } else {
        const confirmation = await this.orderService.confirmOrderAfterPayment(order.id, {
          phase,
          method: payment.method,
          amountPaise: payment.amount_paise,
        });
        latestOrder = confirmation.order;
        conflictReason = confirmation.conflictReason;
      }

      if (conflictReason !== null) {
        anyLateRefund = true;
        const refundReason =
          conflictReason === 'cancelled_or_refunded'
            ? 'Late payment callback received after order cancellation'
            : attemptPreviouslyFailed
              ? 'Late payment callback received for previously failed attempt'
              : 'Late payment callback received after order was already settled';

        const refund = await this.repos.refunds.create({
          payment_id: payment.id,
          amount_paise: payment.amount_paise,
          reason: refundReason,
          status: 'pending',
        });
        refundIds.push(refund.id);

        const refundedPayment = (await this.repos.payments.update(payment.id, {
          status: 'refunded',
          failure_reason: refundReason,
          verified_at: nowIso,
        })) ?? {
          ...payment,
          status: 'refunded' as const,
          failure_reason: refundReason,
          verified_at: nowIso,
        };
        updatedPayments.push(refundedPayment);
        orderStatuses.push({ order_id: latestOrder.id, status: latestOrder.status });

        await this.repos.notifications.create({
          user_id: latestOrder.user_id,
          channel: 'sms',
          message: `Late payment ₹${(payment.amount_paise / 100).toFixed(2)} for order #${latestOrder.id} was auto-queued for refund (#${refund.id}).`,
          delivery_status: 'sent',
        });
        continue;
      }

      const paidPayment = (await this.repos.payments.update(payment.id, {
        status: 'paid',
        failure_reason: null,
        verified_at: nowIso,
      })) ?? {
        ...payment,
        status: 'paid' as const,
        failure_reason: null,
        verified_at: nowIso,
      };
      updatedPayments.push(paidPayment);
      orderStatuses.push({ order_id: latestOrder.id, status: latestOrder.status });
    }

    if (anyLateRefund) {
      return {
        processed: true,
        idempotent_replay: false,
        late_callback: true,
        outcome: 'refunded_late',
        message: 'Late callback detected; payment queued for refund without altering order state.',
        payments: updatedPayments,
        order_statuses: orderStatuses,
        refund_ids: refundIds,
      };
    }

    if (anyLateIgnoredFailure) {
      return {
        processed: true,
        idempotent_replay: false,
        late_callback: true,
        outcome: 'ignored_late_failure',
        message: 'Late failure callback recorded; settled order state preserved.',
        payments: updatedPayments,
        order_statuses: orderStatuses,
        refund_ids: refundIds,
      };
    }

    return {
      processed: true,
      idempotent_replay: false,
      late_callback: false,
      outcome: dto.status,
      message:
        dto.status === 'paid'
          ? 'Payment verified and order confirmed.'
          : 'Payment failed; order kept pending for retry.',
      payments: updatedPayments,
      order_statuses: orderStatuses,
      refund_ids: refundIds,
    };
  }

  async sandboxCompletePayment(
    userId: number,
    paymentId: number,
    dto: SandboxCompletePaymentDto,
  ): Promise<HandlePaymentCallbackResult> {
    const payment = await this.repos.payments.findById(paymentId);
    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    await this.orderService.getOrdersForPayment(userId, [payment.order_id]);

    if (payment.method === 'cod') {
      throw new ValidationError('Cash on Delivery does not require online gateway confirmation');
    }

    // Settle sibling pending payments in the same gateway checkout group when applicable.
    let targets: Payment[] = [payment];
    if (payment.gateway_order_id) {
      const groupPayments = await this.repos.payments.findWhere(
        (p) => p.gateway_order_id === payment.gateway_order_id && p.status === 'pending',
      );
      if (groupPayments.length > 1) {
        targets = groupPayments;
      }
    }

    const totalAmountPaise = targets.reduce((sum, p) => sum + p.amount_paise, 0);
    const payload: PaymentCallbackDto =
      targets.length > 1 && payment.gateway_order_id
        ? {
            gateway_order_id: payment.gateway_order_id,
            status: dto.outcome,
            amount_paise: totalAmountPaise,
            ...(dto.failure_reason ? { failure_reason: dto.failure_reason } : {}),
            timestamp: new Date().toISOString(),
          }
        : {
            gateway_ref: payment.gateway_ref,
            status: dto.outcome,
            amount_paise: payment.amount_paise,
            ...(dto.failure_reason ? { failure_reason: dto.failure_reason } : {}),
            timestamp: new Date().toISOString(),
          };

    const rawPayload = JSON.stringify(payload);
    const signature = this.gateway.signCallback(rawPayload);
    return this.handleCallback(rawPayload, signature, payload);
  }

  async listOrderPayments(userId: number, orderId: number): Promise<Payment[]> {
    await this.orderService.getOrdersForPayment(userId, [orderId]);
    const list = await this.repos.payments.findByOrderId(orderId);
    return [...list].sort((a, b) => b.id - a.id);
  }

  async getPaymentSummaryForOrder(orderId: number): Promise<OrderPaymentSummary | null> {
    const order = await this.orderService.getOrderRecordById(orderId);
    if (!order) {
      return null;
    }

    const rawPayments = await this.repos.payments.findByOrderId(orderId);
    const payments = [...rawPayments].sort((a, b) => b.id - a.id);
    const latest = payments[0] ?? null;
    const isStitching = order.order_type === 'stitching';

    const paidPaise = payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount_paise, 0);

    const advancePaid =
      isStitching &&
      ((order.status !== 'PLACED' && order.status !== 'CANCELLED') ||
        payments.some((p) => p.payment_phase === 'advance' && p.status === 'paid'));

    const totalBalance = isStitching ? (order.balance_paise ?? 0) : 0;
    const paidBalance = isStitching ? (order.balance_paid_paise ?? 0) : 0;
    const remainingBalancePaise = isStitching
      ? Math.max(0, totalBalance - paidBalance)
      : order.status === 'PLACED'
        ? Math.max(0, order.total_paise - paidPaise)
        : 0;

    const balancePaid = isStitching && totalBalance > 0 && remainingBalancePaise === 0;
    const codConfirmed =
      order.status !== 'PLACED' &&
      order.status !== 'CANCELLED' &&
      payments.some((p) => p.method === 'cod');

    const canRetryPayment =
      order.status === 'PLACED' &&
      !codConfirmed &&
      !payments.some(
        (p) =>
          p.status === 'paid' &&
          (p.payment_phase ?? (isStitching ? 'advance' : 'full')) !== 'balance',
      );

    const canPayBalance =
      isStitching &&
      order.status !== 'PLACED' &&
      order.status !== 'CANCELLED' &&
      order.status !== 'RETURNED' &&
      order.status !== 'REFUNDED' &&
      order.status !== 'DELIVERED' &&
      remainingBalancePaise > 0;

    return {
      order_id: order.id,
      latest_method: latest?.method ?? null,
      latest_status: latest?.status ?? null,
      latest_phase: latest?.payment_phase ?? null,
      paid_paise: paidPaise,
      remaining_balance_paise: remainingBalancePaise,
      advance_paid: advancePaid,
      balance_paid: balancePaid,
      cod_confirmed: codConfirmed,
      can_retry_payment: canRetryPayment,
      can_pay_balance: canPayBalance,
      payments,
    };
  }
}
