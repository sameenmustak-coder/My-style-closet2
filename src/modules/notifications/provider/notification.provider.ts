import type { NotificationChannel } from '../../../shared/repository/entities.ts';

export interface NotificationPayload {
  to: string; // phone number, email address, or device/push token
  subject?: string;
  title?: string;
  body: string;
  metadata?: Record<string, unknown>;
}

export interface ProviderSendResult {
  success: boolean;
  providerRef?: string;
  error?: string;
}

export interface INotificationChannelProvider {
  readonly channel: NotificationChannel;
  send(payload: NotificationPayload): Promise<ProviderSendResult>;
}

export class FakeSmsProvider implements INotificationChannelProvider {
  readonly channel: NotificationChannel = 'sms';
  public sentMessages: Array<NotificationPayload & { timestamp: string; ref: string }> = [];
  public shouldFail = false;
  public failureFilter?: (payload: NotificationPayload) => boolean;

  async send(payload: NotificationPayload): Promise<ProviderSendResult> {
    if (this.shouldFail || (this.failureFilter && this.failureFilter(payload))) {
      return {
        success: false,
        error: 'FakeSmsProvider: Delivery failed (simulated network or carrier error)',
      };
    }

    if (!payload.to || payload.to.trim().length === 0) {
      return {
        success: false,
        error: 'FakeSmsProvider: Missing recipient phone number',
      };
    }

    const ref = `SMS-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.sentMessages.push({
      ...payload,
      timestamp: new Date().toISOString(),
      ref,
    });

    return {
      success: true,
      providerRef: ref,
    };
  }

  clear(): void {
    this.sentMessages = [];
    this.shouldFail = false;
    this.failureFilter = undefined;
  }
}

export class FakeEmailProvider implements INotificationChannelProvider {
  readonly channel: NotificationChannel = 'email';
  public sentEmails: Array<NotificationPayload & { timestamp: string; ref: string }> = [];
  public shouldFail = false;
  public failureFilter?: (payload: NotificationPayload) => boolean;

  async send(payload: NotificationPayload): Promise<ProviderSendResult> {
    if (this.shouldFail || (this.failureFilter && this.failureFilter(payload))) {
      return {
        success: false,
        error: 'FakeEmailProvider: Delivery failed (simulated SMTP server error)',
      };
    }

    if (!payload.to || !payload.to.includes('@')) {
      return {
        success: false,
        error: 'FakeEmailProvider: Invalid email address',
      };
    }

    const ref = `EML-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.sentEmails.push({
      ...payload,
      timestamp: new Date().toISOString(),
      ref,
    });

    return {
      success: true,
      providerRef: ref,
    };
  }

  clear(): void {
    this.sentEmails = [];
    this.shouldFail = false;
    this.failureFilter = undefined;
  }
}

export class FakePushProvider implements INotificationChannelProvider {
  readonly channel: NotificationChannel = 'push';
  public sentPushes: Array<NotificationPayload & { timestamp: string; ref: string }> = [];
  public shouldFail = false;
  public failureFilter?: (payload: NotificationPayload) => boolean;

  async send(payload: NotificationPayload): Promise<ProviderSendResult> {
    if (this.shouldFail || (this.failureFilter && this.failureFilter(payload))) {
      return {
        success: false,
        error: 'FakePushProvider: Delivery failed (simulated FCM/APNS push error)',
      };
    }

    if (!payload.to || payload.to.trim().length === 0) {
      return {
        success: false,
        error: 'FakePushProvider: Missing push target token/device',
      };
    }

    const ref = `PSH-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.sentPushes.push({
      ...payload,
      timestamp: new Date().toISOString(),
      ref,
    });

    return {
      success: true,
      providerRef: ref,
    };
  }

  clear(): void {
    this.sentPushes = [];
    this.shouldFail = false;
    this.failureFilter = undefined;
  }
}
