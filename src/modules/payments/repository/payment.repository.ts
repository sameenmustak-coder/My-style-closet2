import type {
  NotificationsRepository,
  PaymentsRepository,
  RefundsRepository,
  RepositoryRegistry,
} from '../../../shared/repository/interfaces.ts';

export interface PaymentRepositories {
  payments: PaymentsRepository;
  refunds: RefundsRepository;
  notifications: NotificationsRepository;
}

export function pickPaymentRepositories(registry: RepositoryRegistry): PaymentRepositories {
  return {
    payments: registry.payments,
    refunds: registry.refunds,
    notifications: registry.notifications,
  };
}
