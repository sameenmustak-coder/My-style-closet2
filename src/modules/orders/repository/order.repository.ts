import type {
  NotificationsRepository,
  OrderItemsRepository,
  OrdersRepository,
  PaymentsRepository,
  RefundsRepository,
  RepositoryRegistry,
  ReturnRequestsRepository,
  SettingsRepository,
  ShipmentEventsRepository,
  ShipmentsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface OrderRepositories {
  orders: OrdersRepository;
  order_items: OrderItemsRepository;
  notifications: NotificationsRepository;
  payments: PaymentsRepository;
  refunds: RefundsRepository;
  return_requests: ReturnRequestsRepository;
  shipments: ShipmentsRepository;
  shipment_events: ShipmentEventsRepository;
  settings: SettingsRepository;
}

export function pickOrderRepositories(registry: RepositoryRegistry): OrderRepositories {
  return {
    orders: registry.orders,
    order_items: registry.order_items,
    notifications: registry.notifications,
    payments: registry.payments,
    refunds: registry.refunds,
    return_requests: registry.return_requests,
    shipments: registry.shipments,
    shipment_events: registry.shipment_events,
    settings: registry.settings,
  };
}
