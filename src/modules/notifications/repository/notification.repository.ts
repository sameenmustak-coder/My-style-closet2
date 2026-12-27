import type {
  AuditLogsRepository,
  NotificationsRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface NotificationRepositories {
  notifications: NotificationsRepository;
  users: UsersRepository;
  audit_logs: AuditLogsRepository;
}

export function pickNotificationRepositories(registry: any): NotificationRepositories {
  return {
    notifications: registry.notifications,
    users: registry.users,
    audit_logs: registry.audit_logs,
  };
}
