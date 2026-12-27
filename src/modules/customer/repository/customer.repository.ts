import type {
  AddressesRepository,
  CustomerProfilesRepository,
  RepositoryRegistry,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface CustomerRepositories {
  users: UsersRepository;
  customer_profiles: CustomerProfilesRepository;
  addresses: AddressesRepository;
}

export function pickCustomerRepositories(registry: RepositoryRegistry): CustomerRepositories {
  return {
    users: registry.users,
    customer_profiles: registry.customer_profiles,
    addresses: registry.addresses,
  };
}
