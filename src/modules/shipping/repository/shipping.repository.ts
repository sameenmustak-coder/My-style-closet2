import type {
  RepositoryRegistry,
  EntityRepository,
} from '../../../shared/repository/interfaces.ts';
import type { Shipment, ShipmentEvent } from '../../../shared/repository/entities.ts';

export interface ShippingRepositories {
  shipments: EntityRepository<Shipment>;
  shipment_events: EntityRepository<ShipmentEvent>;
}

export function pickShippingRepositories(registry: RepositoryRegistry): ShippingRepositories {
  return {
    shipments: registry.shipments,
    shipment_events: registry.shipment_events,
  };
}
