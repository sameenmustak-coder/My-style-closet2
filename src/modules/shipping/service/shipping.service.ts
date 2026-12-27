import crypto from 'node:crypto';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../../shared/index.ts';
import type { Shipment, ShipmentEvent } from '../../../shared/repository/entities.ts';
import type { OrderService } from '../../orders/service/order.service.ts';
import type { SellerService } from '../../sellers/service/seller.service.ts';
import type { CourierGateway } from '../gateway/courier.gateway.ts';
import type { ShippingRepositories } from '../repository/shipping.repository.ts';
import type {
  CreateShipmentDto,
  IngestShipmentEventDto,
  ShipmentView,
} from '../schema/shipping.schema.ts';

export interface ShippingServiceOptions {
  repos: ShippingRepositories;
  orderService: OrderService;
  sellerService: SellerService;
  courierGateway: CourierGateway;
  webhookSecret?: string;
}

export class ShippingService {
  private readonly repos: ShippingRepositories;
  private readonly orderService: OrderService;
  private readonly sellerService: SellerService;
  private readonly courierGateway: CourierGateway;
  private readonly webhookSecret: string;

  constructor(options: ShippingServiceOptions) {
    this.repos = options.repos;
    this.orderService = options.orderService;
    this.sellerService = options.sellerService;
    this.courierGateway = options.courierGateway;
    this.webhookSecret = options.webhookSecret ?? crypto.randomBytes(32).toString('hex');
  }

  verifyWebhookSignature(rawPayload: string, providedSignature: string | undefined): void {
    const trimmed = providedSignature?.trim();
    if (!trimmed) {
      throw new UnauthorizedError('Missing courier webhook signature');
    }
    const expected = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawPayload)
      .digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(trimmed, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new UnauthorizedError('Invalid courier webhook signature');
    }
  }

  async createShipment(
    userId: number,
    userRole: string,
    dto: CreateShipmentDto,
  ): Promise<ShipmentView> {
    const order = await this.orderService.getOrderRecordById(dto.order_id);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (userRole === 'seller') {
      let authorized = false;
      const orderDetail = await this.orderService
        .getCustomerOrder(order.user_id, order.id)
        .catch(() => null);
      if (orderDetail) {
        for (const item of orderDetail.items) {
          const sInfo = await this.sellerService.getShopSellerInfo(item.shop_id).catch(() => null);
          if (sInfo && sInfo.seller_user_id === userId) {
            authorized = true;
            break;
          }
        }
      }
      if (!authorized) {
        throw new ForbiddenError('You do not own a shop in this order');
      }
    } else if (userRole !== 'admin') {
      throw new ForbiddenError('Access denied');
    }

    const existing = await this.repos.shipments.findWhere((s) => s.order_id === order.id);
    if (existing.length > 0) {
      const s = existing[0]!;
      const events = await this.repos.shipment_events.findWhere((e) => e.shipment_id === s.id);
      return { shipment: s, events };
    }

    const gatewayResult = await this.courierGateway.createShipment({
      orderId: order.id,
      courier: dto.courier,
      trackingNo: dto.tracking_no,
    });

    const shipment = await this.repos.shipments.create({
      order_id: order.id,
      courier: gatewayResult.courier,
      tracking_no: gatewayResult.trackingNo,
      status: 'SHIPPED',
    });

    const nowIso = new Date().toISOString();
    const event = await this.repos.shipment_events.create({
      shipment_id: shipment.id,
      status: 'SHIPPED',
      at: nowIso,
    });

    try {
      await this.orderService.updateOrderStatus(order.user_id, 'admin', order.id, {
        status: 'SHIPPED',
        reason: `Dispatched via ${shipment.courier} (${shipment.tracking_no})`,
      });
    } catch {
      // Ignore transition restriction
    }

    return {
      shipment,
      events: [event],
    };
  }

  async ingestShipmentEvent(dto: IngestShipmentEventDto): Promise<ShipmentView> {
    const shipments = await this.repos.shipments.findWhere(
      (s) => s.tracking_no === dto.tracking_no,
    );
    if (shipments.length === 0) {
      throw new NotFoundError(`Shipment with tracking number ${dto.tracking_no} not found`);
    }
    const shipment = shipments[0]!;
    const existingEvents = await this.repos.shipment_events.findWhere(
      (e) => e.shipment_id === shipment.id,
    );

    const normalizedStatus = dto.status.trim().toUpperCase();

    const isDuplicate = existingEvents.some((e) => e.status.toUpperCase() === normalizedStatus);
    if (isDuplicate) {
      return { shipment, events: existingEvents };
    }

    const atTime = dto.at ? new Date(dto.at).toISOString() : new Date().toISOString();

    const newEvent = await this.repos.shipment_events.create({
      shipment_id: shipment.id,
      status: normalizedStatus,
      at: atTime,
    });

    const updatedShipment = (await this.repos.shipments.update(shipment.id, {
      status: normalizedStatus,
    })) ?? { ...shipment, status: normalizedStatus };

    const order = await this.orderService.getOrderRecordById(shipment.order_id);
    if (order) {
      let targetOrderStatus: string | null = null;
      if (normalizedStatus === 'SHIPPED') {
        targetOrderStatus = 'SHIPPED';
      } else if (normalizedStatus === 'OUT_FOR_DELIVERY') {
        targetOrderStatus = 'OUT_FOR_DELIVERY';
      } else if (normalizedStatus === 'DELIVERED') {
        targetOrderStatus = 'DELIVERED';
      } else if (normalizedStatus === 'FAILED' || normalizedStatus === 'RETRY') {
        targetOrderStatus = 'SHIPPED';
      }

      if (targetOrderStatus && targetOrderStatus !== order.status) {
        try {
          await this.orderService.updateOrderStatus(order.user_id, 'admin', order.id, {
            status: targetOrderStatus as any,
            reason: `Courier event: ${normalizedStatus}`,
          });
        } catch {
          await this.repos.shipments.update(shipment.id, { status: normalizedStatus });
        }
      }
    }

    const allEvents = [...existingEvents, newEvent];
    return {
      shipment: updatedShipment,
      events: allEvents,
    };
  }

  async getShipmentForOrder(
    orderId: number,
    requesterUserId?: number,
    requesterRole?: string,
  ): Promise<ShipmentView | null> {
    if (requesterUserId !== undefined && requesterRole !== undefined && requesterRole !== 'admin') {
      const order = await this.orderService.getOrderRecordById(orderId);
      if (!order) {
        return null;
      }
      if (requesterRole === 'customer') {
        if (order.user_id !== requesterUserId) {
          throw new ForbiddenError('You do not have access to this shipment');
        }
      } else if (requesterRole === 'seller') {
        let ownsShop = false;
        const orderDetail = await this.orderService
          .getCustomerOrder(order.user_id, order.id)
          .catch(() => null);
        if (orderDetail) {
          for (const item of orderDetail.items) {
            const sInfo = await this.sellerService
              .getShopSellerInfo(item.shop_id)
              .catch(() => null);
            if (sInfo && sInfo.seller_user_id === requesterUserId) {
              ownsShop = true;
              break;
            }
          }
        }
        if (!ownsShop) {
          throw new ForbiddenError('You do not have access to this shipment');
        }
      } else {
        throw new ForbiddenError('You do not have access to this shipment');
      }
    }

    const shipments = await this.repos.shipments.findWhere((s) => s.order_id === orderId);
    if (shipments.length === 0) {
      return null;
    }
    const shipment = shipments[0]!;
    const events = await this.repos.shipment_events.findWhere((e) => e.shipment_id === shipment.id);
    return { shipment, events };
  }
}
