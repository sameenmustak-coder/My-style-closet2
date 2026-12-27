import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createRepositories, loadConfig } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import {
  FakeEmailProvider,
  FakePushProvider,
  FakeSmsProvider,
} from '../provider/notification.provider.ts';
import { pickNotificationRepositories } from '../repository/notification.repository.ts';
import { NotificationService } from '../service/notification.service.ts';

async function setupNotificationEnv() {
  const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '500' });
  const repositories = createRepositories(config);
  const authService = new AuthService({
    repos: pickAuthRepositories(repositories),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'stage-30-notification-test-secret',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });

  const smsProvider = new FakeSmsProvider();
  const emailProvider = new FakeEmailProvider();
  const pushProvider = new FakePushProvider();

  const notificationService = new NotificationService(pickNotificationRepositories(repositories), {
    sms: smsProvider,
    email: emailProvider,
    push: pushProvider,
  });

  const app = createApp({
    config,
    repositories,
    authService,
    notificationService,
  });

  const customer = await authService.register({
    name: 'Ananya Rao',
    email: 'ananya-notif@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  const seller = await authService.register({
    name: 'Silk Looms',
    email: 'seller-notif@example.com',
    password: 'Password123!',
    role: 'seller',
    device: 'web',
  });
  const tailor = await authService.register({
    name: 'Master Ravi',
    email: 'tailor-notif@example.com',
    password: 'Password123!',
    role: 'tailor',
    device: 'web',
  });
  const adminReg = await authService.register({
    name: 'Admin User',
    email: 'admin-notif@example.com',
    password: 'Password123!',
    role: 'customer',
    device: 'web',
  });
  await repositories.users.update(adminReg.user.id, { role: 'admin' });
  const admin = await authService.loginWithPassword({
    email: 'admin-notif@example.com',
    password: 'Password123!',
    device: 'web',
  });

  return {
    app,
    repositories,
    notificationService,
    smsProvider,
    emailProvider,
    pushProvider,
    customer,
    seller,
    tailor,
    admin,
  };
}

describe('Stage 30: Notifications (WF 1, 6; DB 9)', () => {
  it('UNIT-NOT-01: sends correct templates to the right recipients across order, payment, quotation, and approval events', async () => {
    const {
      notificationService,
      smsProvider,
      emailProvider,
      pushProvider,
      customer,
      seller,
      tailor,
    } = await setupNotificationEnv();

    // Order placed -> customer SMS + seller push
    const placed = await notificationService.notifyOrderPlaced({
      orderId: 42,
      customerId: customer.user.id,
      amountPaise: 249_000,
      sellerUserId: seller.user.id,
      shopName: 'Gokak Looms',
    });
    expect(placed.customer.delivery_status).toBe('delivered');
    expect(placed.customer.channel).toBe('sms');
    expect(placed.customer.message.toLowerCase()).toContain('order #42');
    expect(placed.customer.message).toContain('2490.00');
    expect(placed.seller?.channel).toBe('push');
    expect(placed.seller?.user_id).toBe(seller.user.id);
    expect(placed.seller?.message).toContain('Gokak Looms');
    expect(smsProvider.sentMessages).toHaveLength(1);
    expect(pushProvider.sentPushes).toHaveLength(1);

    // Order tracking status updates (WF 6)
    const packed = await notificationService.notifyOrderStatus({
      orderId: 42,
      customerId: customer.user.id,
      status: 'PACKED',
    });
    expect(packed?.event_type).toBe('ORDER_PACKED');

    const shipped = await notificationService.notifyOrderStatus({
      orderId: 42,
      customerId: customer.user.id,
      status: 'SHIPPED',
      courier: 'Delhivery',
      trackingNo: 'DLV-9988',
    });
    expect(shipped?.message).toContain('Delhivery');
    expect(shipped?.message).toContain('DLV-9988');

    const delivered = await notificationService.notifyOrderStatus({
      orderId: 42,
      customerId: customer.user.id,
      status: 'DELIVERED',
    });
    expect(delivered?.message).toContain('rate and review');

    // Payment & refund events
    const paid = await notificationService.notifyPaymentSuccess({
      orderId: 42,
      customerId: customer.user.id,
      amountPaise: 249_000,
      gatewayRef: 'PAY-REF-1',
    });
    expect(paid.message).toContain('PAY-REF-1');

    const failed = await notificationService.notifyPaymentFailed({
      orderId: 42,
      customerId: customer.user.id,
      amountPaise: 249_000,
      reason: 'Bank timeout',
    });
    expect(failed.message).toContain('Bank timeout');

    const refunded = await notificationService.notifyRefundProcessed({
      orderId: 42,
      customerId: customer.user.id,
      amountPaise: 249_000,
      reason: 'cancellation',
    });
    expect(refunded.event_type).toBe('REFUND_PROCESSED');

    // Quotation events -> customer push & tailor push
    const quoteSent = await notificationService.notifyQuotationSent({
      requestId: 7,
      customerId: customer.user.id,
      tailorName: 'Master Ravi',
      pricePaise: 150_000,
      days: 5,
    });
    expect(quoteSent.user_id).toBe(customer.user.id);
    expect(quoteSent.channel).toBe('push');
    expect(quoteSent.message).toContain('1500.00');

    const quoteAccepted = await notificationService.notifyQuotationAccepted({
      requestId: 7,
      tailorUserId: tailor.user.id,
      customerName: 'Ananya Rao',
      pricePaise: 150_000,
    });
    expect(quoteAccepted.user_id).toBe(tailor.user.id);
    expect(quoteAccepted.message).toContain('Ananya Rao');

    // Approval events -> seller email & tailor email
    const sellerApproved = await notificationService.notifySellerStatus({
      userId: seller.user.id,
      sellerName: 'Silk Looms',
      status: 'approved',
    });
    expect(sellerApproved.channel).toBe('email');
    expect(sellerApproved.event_type).toBe('SELLER_APPROVED');

    const tailorRejected = await notificationService.notifyTailorStatus({
      userId: tailor.user.id,
      tailorName: 'Master Ravi',
      status: 'rejected',
      reason: 'Incomplete portfolio',
    });
    expect(tailorRejected.event_type).toBe('TAILOR_REJECTED');
    expect(tailorRejected.message).toContain('Incomplete portfolio');
    expect(emailProvider.sentEmails).toHaveLength(2);
  });

  it('UNIT-NOT-02: logs delivery failures and marks notification as failed without throwing', async () => {
    const { repositories, notificationService, smsProvider, customer } =
      await setupNotificationEnv();

    smsProvider.shouldFail = true;
    const failedRecord = await notificationService.send({
      userId: customer.user.id,
      channel: 'sms',
      eventType: 'ORDER_PLACED',
      title: 'Order Placed',
      body: 'Your order was placed.',
    });

    expect(failedRecord.delivery_status).toBe('failed');
    expect(failedRecord.error).toContain('Delivery failed');

    const logs = await repositories.audit_logs.findWhere((l) =>
      l.action.startsWith('NOTIFICATION_DELIVERY_FAILURE'),
    );
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0]!.user_id).toBe(customer.user.id);
  });

  it('API-NOT-01: enforces user isolation and admin access on notification endpoints', async () => {
    const { app, notificationService, customer, seller, admin } = await setupNotificationEnv();

    const n1 = await notificationService.notifyOrderPlaced({
      orderId: 99,
      customerId: customer.user.id,
      amountPaise: 100_000,
      sellerUserId: seller.user.id,
      shopName: 'Silk Looms',
    });

    const custList = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(200);
    expect(custList.body.success).toBe(true);
    expect(custList.body.data).toHaveLength(1);
    expect(custList.body.data[0].id).toBe(n1.customer.id);

    // Seller cannot fetch customer's notification by ID
    await request(app)
      .get(`/api/v1/notifications/${n1.customer.id}`)
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .expect(404);

    // Non-admin cannot list all notifications
    await request(app)
      .get('/api/v1/notifications/admin/all')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403);

    // Admin can list all notifications
    const adminList = await request(app)
      .get('/api/v1/notifications/admin/all')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(adminList.body.data).toHaveLength(2);
  });

  it('UNIT-NOT-03: covers remaining order statuses, approval variants, fallback recipients, and thrown errors', async () => {
    const { repositories, notificationService, smsProvider, customer, seller, tailor } =
      await setupNotificationEnv();

    // Cover remaining notifyOrderStatus cases + default null
    for (const status of [
      'CONFIRMED',
      'PACKED',
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
    ] as const) {
      const n = await notificationService.notifyOrderStatus({
        orderId: 50,
        customerId: customer.user.id,
        status,
        reason: 'Changed mind',
      });
      expect(n?.delivery_status).toBe('delivered');
    }
    const ignored = await notificationService.notifyOrderStatus({
      orderId: 50,
      customerId: customer.user.id,
      status: 'PLACED',
    });
    expect(ignored).toBeNull();

    // Cover seller rejected & tailor approved + notifyOrderPlaced without seller
    const sellerRej = await notificationService.notifySellerStatus({
      userId: seller.user.id,
      sellerName: 'Silk Looms',
      status: 'rejected',
      reason: 'Missing GSTIN',
    });
    expect(sellerRej.event_type).toBe('SELLER_REJECTED');

    const tailorApp = await notificationService.notifyTailorStatus({
      userId: tailor.user.id,
      tailorName: 'Master Ravi',
      status: 'approved',
    });
    expect(tailorApp.event_type).toBe('TAILOR_APPROVED');

    const placedOnlyCust = await notificationService.notifyOrderPlaced({
      orderId: 51,
      customerId: customer.user.id,
      amountPaise: 50_000,
    });
    expect(placedOnlyCust.seller).toBeUndefined();

    // Cover fallback recipient when user doesn't exist
    const fallbackNotice = await notificationService.send({
      userId: 99999,
      channel: 'email',
      body: 'Fallback email test',
    });
    expect(fallbackNotice.recipient).toBe('user-99999');

    // Cover thrown error in provider
    smsProvider.send = async () => {
      throw new Error('Network timeout');
    };
    const threwNotice = await notificationService.send({
      userId: customer.user.id,
      channel: 'sms',
      body: 'Timeout test',
    });
    expect(threwNotice.delivery_status).toBe('failed');
    expect(threwNotice.error).toBe('Network timeout');

    // Cover missing notification lookup
    const missing = await notificationService.getNotificationById(999999);
    expect(missing).toBeNull();

    const logs = await repositories.audit_logs.findWhere((l) =>
      l.action.startsWith('NOTIFICATION_DELIVERY_FAILURE:sms'),
    );
    expect(logs.length).toBeGreaterThanOrEqual(1);
  });
});
