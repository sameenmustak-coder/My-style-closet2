import type { ApprovalStatus, OrderStatus } from '../../../shared/index.ts';
import type {
  Notification,
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../../../shared/repository/entities.ts';
import type { NotificationsRepository } from '../../../shared/repository/interfaces.ts';
import {
  FakeEmailProvider,
  FakePushProvider,
  FakeSmsProvider,
  type INotificationChannelProvider,
  type NotificationPayload,
} from '../provider/notification.provider.ts';
import {
  type NotificationEventType,
  NotificationTemplates,
} from '../templates/notification.templates.ts';

export interface NotificationServiceProviders {
  sms?: INotificationChannelProvider;
  email?: INotificationChannelProvider;
  push?: INotificationChannelProvider;
}

export interface NotificationServiceRepos {
  notifications: NotificationsRepository;
  users?: {
    findById(
      id: number,
    ): Promise<{ id: number; email?: string; phone?: string | null; name?: string; role?: string } | null>;
  };
  audit_logs?: {
    create(data: any): Promise<any>;
  };
}

export interface SendNotificationDto {
  userId: number;
  channel?: NotificationChannel;
  eventType?: NotificationEventType | string;
  title?: string;
  subject?: string;
  body: string;
  recipient?: string;
  metadata?: Record<string, unknown>;
}

export class NotificationService {
  private readonly notificationsRepo: NotificationsRepository;
  private readonly usersRepo?: NotificationServiceRepos['users'];
  private readonly auditLogsRepo?: NotificationServiceRepos['audit_logs'];

  public readonly smsProvider: INotificationChannelProvider;
  public readonly emailProvider: INotificationChannelProvider;
  public readonly pushProvider: INotificationChannelProvider;

  constructor(repos: NotificationServiceRepos, providers?: NotificationServiceProviders) {
    this.notificationsRepo = repos.notifications;
    this.usersRepo = repos.users;
    this.auditLogsRepo = repos.audit_logs;

    this.smsProvider = providers?.sms ?? new FakeSmsProvider();
    this.emailProvider = providers?.email ?? new FakeEmailProvider();
    this.pushProvider = providers?.push ?? new FakePushProvider();
  }

  async send(dto: SendNotificationDto): Promise<Notification> {
    const channel: NotificationChannel = dto.channel ?? 'sms';
    let recipient = dto.recipient;

    if (!recipient && this.usersRepo) {
      const user = await this.usersRepo.findById(dto.userId).catch(() => null);
      if (user) {
        if (channel === 'sms') {
          recipient = user.phone ?? user.email;
        } else if (channel === 'email') {
          recipient =
            user.email ??
            (user.phone ? `${user.phone}@mystylecloset.in` : `user-${user.id}@mystylecloset.in`);
        } else {
          recipient = `push-token-${user.id}`;
        }
      }
    }

    if (!recipient) {
      recipient = `user-${dto.userId}`;
    }

    const payload: NotificationPayload = {
      to: recipient,
      title: dto.title,
      subject: dto.subject,
      body: dto.body,
      metadata: dto.metadata,
    };

    let deliveryStatus: NotificationDeliveryStatus = 'pending';
    let errorMessage: string | null = null;

    try {
      const provider = this.getProvider(channel);
      const res = await provider.send(payload);

      if (res.success) {
        deliveryStatus = 'delivered';
      } else {
        deliveryStatus = 'failed';
        errorMessage = res.error ?? 'Provider delivery rejected';
        await this.logFailure(dto.userId, channel, errorMessage, dto.eventType);
      }
    } catch (err: unknown) {
      deliveryStatus = 'failed';
      errorMessage = err instanceof Error ? err.message : 'Unknown notification delivery error';
      await this.logFailure(dto.userId, channel, errorMessage, dto.eventType);
    }

    const record = await this.notificationsRepo.create({
      user_id: dto.userId,
      channel,
      message: dto.body,
      delivery_status: deliveryStatus,
      title: dto.title,
      recipient,
      event_type: dto.eventType,
      error: errorMessage,
      metadata: dto.metadata ?? null,
    });

    return record;
  }

  // --- Order Events ---
  async notifyOrderPlaced(params: {
    orderId: number;
    customerId: number;
    amountPaise: number;
    sellerUserId?: number;
    shopName?: string;
  }): Promise<{ customer: Notification; seller?: Notification }> {
    const amountRupees = (params.amountPaise / 100).toFixed(2);
    const custTemplate = NotificationTemplates.order.customerPlaced({
      orderId: params.orderId,
      amountRupees,
    });

    const customerNotice = await this.send({
      userId: params.customerId,
      channel: 'sms',
      eventType: 'ORDER_PLACED',
      title: custTemplate.title,
      subject: custTemplate.subject,
      body: custTemplate.body,
      metadata: { orderId: params.orderId, amountPaise: params.amountPaise },
    });

    let sellerNotice: Notification | undefined;
    if (params.sellerUserId && params.shopName) {
      const sellerTemplate = NotificationTemplates.order.sellerPlaced({
        orderId: params.orderId,
        shopName: params.shopName,
      });
      sellerNotice = await this.send({
        userId: params.sellerUserId,
        channel: 'push',
        eventType: 'ORDER_PLACED',
        title: sellerTemplate.title,
        subject: sellerTemplate.subject,
        body: sellerTemplate.body,
        metadata: { orderId: params.orderId, shopName: params.shopName },
      });
    }

    return { customer: customerNotice, seller: sellerNotice };
  }

  async notifyOrderStatus(params: {
    orderId: number;
    customerId: number;
    status: OrderStatus;
    sellerName?: string;
    courier?: string;
    trackingNo?: string;
    reason?: string;
  }): Promise<Notification | null> {
    let template: { title: string; subject?: string; body: string } | null = null;
    let eventType: NotificationEventType = 'ORDER_CONFIRMED';

    switch (params.status) {
      case 'CONFIRMED':
        eventType = 'ORDER_CONFIRMED';
        template = NotificationTemplates.order.customerConfirmed({
          orderId: params.orderId,
          sellerName: params.sellerName,
        });
        break;
      case 'PACKED':
        eventType = 'ORDER_PACKED';
        template = NotificationTemplates.order.customerPacked({ orderId: params.orderId });
        break;
      case 'SHIPPED':
        eventType = 'ORDER_SHIPPED';
        template = NotificationTemplates.order.customerShipped({
          orderId: params.orderId,
          courier: params.courier ?? 'Express Delivery',
          trackingNo: params.trackingNo ?? 'TRK-PENDING',
        });
        break;
      case 'OUT_FOR_DELIVERY':
        eventType = 'ORDER_OUT_FOR_DELIVERY';
        template = NotificationTemplates.order.customerOutForDelivery({ orderId: params.orderId });
        break;
      case 'DELIVERED':
        eventType = 'ORDER_DELIVERED';
        template = NotificationTemplates.order.customerDelivered({ orderId: params.orderId });
        break;
      case 'CANCELLED':
        eventType = 'ORDER_CANCELLED';
        template = NotificationTemplates.order.customerCancelled({
          orderId: params.orderId,
          reason: params.reason,
        });
        break;
      default:
        return null;
    }

    return this.send({
      userId: params.customerId,
      channel: 'sms',
      eventType,
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { orderId: params.orderId, status: params.status },
    });
  }

  // --- Payment Events ---
  async notifyPaymentSuccess(params: {
    orderId: number;
    customerId: number;
    amountPaise: number;
    gatewayRef: string;
  }): Promise<Notification> {
    const amountRupees = (params.amountPaise / 100).toFixed(2);
    const template = NotificationTemplates.payment.success({
      orderId: params.orderId,
      amountRupees,
      ref: params.gatewayRef,
    });

    return this.send({
      userId: params.customerId,
      channel: 'sms',
      eventType: 'PAYMENT_SUCCESS',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: {
        orderId: params.orderId,
        amountPaise: params.amountPaise,
        ref: params.gatewayRef,
      },
    });
  }

  async notifyPaymentFailed(params: {
    orderId: number;
    customerId: number;
    amountPaise: number;
    reason?: string;
  }): Promise<Notification> {
    const amountRupees = (params.amountPaise / 100).toFixed(2);
    const template = NotificationTemplates.payment.failed({
      orderId: params.orderId,
      amountRupees,
      reason: params.reason,
    });

    return this.send({
      userId: params.customerId,
      channel: 'sms',
      eventType: 'PAYMENT_FAILED',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { orderId: params.orderId, amountPaise: params.amountPaise, reason: params.reason },
    });
  }

  async notifyRefundProcessed(params: {
    orderId: number;
    customerId: number;
    amountPaise: number;
    reason?: string;
  }): Promise<Notification> {
    const amountRupees = (params.amountPaise / 100).toFixed(2);
    const template = NotificationTemplates.payment.refundProcessed({
      orderId: params.orderId,
      amountRupees,
      reason: params.reason,
    });

    return this.send({
      userId: params.customerId,
      channel: 'sms',
      eventType: 'REFUND_PROCESSED',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { orderId: params.orderId, amountPaise: params.amountPaise, reason: params.reason },
    });
  }

  // --- Quotation Events ---
  async notifyQuotationSent(params: {
    requestId: number;
    customerId: number;
    tailorName: string;
    pricePaise: number;
    days: number;
  }): Promise<Notification> {
    const priceRupees = (params.pricePaise / 100).toFixed(2);
    const template = NotificationTemplates.quotation.sent({
      requestId: params.requestId,
      tailorName: params.tailorName,
      priceRupees,
      days: params.days,
    });

    return this.send({
      userId: params.customerId,
      channel: 'push',
      eventType: 'QUOTATION_SENT',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { requestId: params.requestId, pricePaise: params.pricePaise, days: params.days },
    });
  }

  async notifyQuotationAccepted(params: {
    requestId: number;
    tailorUserId: number;
    customerName: string;
    pricePaise: number;
  }): Promise<Notification> {
    const priceRupees = (params.pricePaise / 100).toFixed(2);
    const template = NotificationTemplates.quotation.accepted({
      requestId: params.requestId,
      customerName: params.customerName,
      priceRupees,
    });

    return this.send({
      userId: params.tailorUserId,
      channel: 'push',
      eventType: 'QUOTATION_ACCEPTED',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { requestId: params.requestId, pricePaise: params.pricePaise },
    });
  }

  // --- Approval Events ---
  async notifySellerStatus(params: {
    userId: number;
    sellerName: string;
    status: ApprovalStatus;
    reason?: string;
  }): Promise<Notification> {
    const isApproved = params.status === 'approved';
    const template = isApproved
      ? NotificationTemplates.approval.sellerApproved({ sellerName: params.sellerName })
      : NotificationTemplates.approval.sellerRejected({
          sellerName: params.sellerName,
          reason: params.reason,
        });

    return this.send({
      userId: params.userId,
      channel: 'email',
      eventType: isApproved ? 'SELLER_APPROVED' : 'SELLER_REJECTED',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { status: params.status, reason: params.reason },
    });
  }

  async notifyTailorStatus(params: {
    userId: number;
    tailorName: string;
    status: ApprovalStatus;
    reason?: string;
  }): Promise<Notification> {
    const isApproved = params.status === 'approved';
    const template = isApproved
      ? NotificationTemplates.approval.tailorApproved({ tailorName: params.tailorName })
      : NotificationTemplates.approval.tailorRejected({
          tailorName: params.tailorName,
          reason: params.reason,
        });

    return this.send({
      userId: params.userId,
      channel: 'email',
      eventType: isApproved ? 'TAILOR_APPROVED' : 'TAILOR_REJECTED',
      title: template.title,
      subject: template.subject,
      body: template.body,
      metadata: { status: params.status, reason: params.reason },
    });
  }

  // --- Queries ---
  async getUserNotifications(userId: number): Promise<Notification[]> {
    const list = await this.notificationsRepo.findByUserId(userId);
    return [...list].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  async getNotificationById(id: number, userId?: number): Promise<Notification | null> {
    const item = await this.notificationsRepo.findById(id);
    if (!item) return null;
    if (userId !== undefined && item.user_id !== userId) return null;
    return item;
  }

  async listAllNotifications(): Promise<Notification[]> {
    const list = await this.notificationsRepo.findWhere(() => true);
    return [...list].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  private getProvider(channel: NotificationChannel): INotificationChannelProvider {
    switch (channel) {
      case 'sms':
        return this.smsProvider;
      case 'email':
        return this.emailProvider;
      case 'push':
        return this.pushProvider;
      default:
        return this.smsProvider;
    }
  }

  private async logFailure(
    userId: number,
    channel: string,
    error: string,
    eventType?: string,
  ): Promise<void> {
    if (this.auditLogsRepo) {
      await this.auditLogsRepo
        .create({
          user_id: userId,
          action: `NOTIFICATION_DELIVERY_FAILURE:${channel}:${eventType ?? 'general'}`,
          entity: `notifications:${error.slice(0, 64)}`,
          entity_id: 0,
        })
        .catch(() => {});
    }
  }
}
