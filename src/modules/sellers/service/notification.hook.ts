import type { ApprovalStatus } from '../../../shared/index.ts';
import type { NotificationsRepository } from '../../../shared/repository/interfaces.ts';

export interface SellerStatusNotificationEvent {
  userId: number;
  sellerId: number;
  status: ApprovalStatus;
  reason: string | null;
}

export interface SellerNotificationHook {
  onSellerStatusChanged(event: SellerStatusNotificationEvent): Promise<void>;
}

/**
 * Default notification hook writing to the notifications repository table (04_Database_Design.md §9).
 */
export class RepositoryNotificationHook implements SellerNotificationHook {
  private readonly notifications: NotificationsRepository;

  constructor(notifications: NotificationsRepository) {
    this.notifications = notifications;
  }

  async onSellerStatusChanged(event: SellerStatusNotificationEvent): Promise<void> {
    const reasonSuffix = event.reason ? ` Reason: ${event.reason}` : '';
    await this.notifications.create({
      user_id: event.userId,
      channel: 'sms',
      message: `Your seller account status is now ${event.status}.${reasonSuffix}`,
      delivery_status: 'sent',
    });
  }
}
