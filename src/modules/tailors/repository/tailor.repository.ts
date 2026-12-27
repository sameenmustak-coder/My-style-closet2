import type {
  AuditLogsRepository,
  NotificationsRepository,
  RepositoryRegistry,
  TailorsRepository,
  TailorServicesRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface TailorRepositories {
  tailors: TailorsRepository;
  tailor_services: TailorServicesRepository;
  users: UsersRepository;
  audit_logs: AuditLogsRepository;
  notifications: NotificationsRepository;
}

export function pickTailorRepositories(registry: RepositoryRegistry): TailorRepositories {
  return {
    tailors: registry.tailors,
    tailor_services: registry.tailor_services,
    users: registry.users,
    audit_logs: registry.audit_logs,
    notifications: registry.notifications,
  };
}
