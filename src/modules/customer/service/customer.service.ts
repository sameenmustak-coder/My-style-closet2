import { NotFoundError, ValidationError } from '../../../shared/index.ts';
import type { Address, CustomerProfile, User } from '../../../shared/repository/entities.ts';
import type { SafeUser } from '../../auth/schema/auth.schema.ts';
import type { CustomerRepositories } from '../repository/customer.repository.ts';
import type {
  CreateAddressDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from '../schema/customer.schema.ts';

export interface CustomerProfileView {
  user: SafeUser;
  profile: CustomerProfile;
}

function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    phone: user.phone ?? null,
    email: user.email,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

function assertValidCalendarDate(dateStr: string): void {
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    throw new ValidationError('Invalid birth_date', [
      { field: 'birth_date', message: 'birth_date must be a valid YYYY-MM-DD date' },
    ]);
  }
}

export class CustomerService {
  private readonly repos: CustomerRepositories;

  constructor(repos: CustomerRepositories) {
    this.repos = repos;
  }

  private async ensureProfile(userId: number): Promise<CustomerProfile> {
    const existing = await this.repos.customer_profiles.findWhere((p) => p.user_id === userId);
    if (existing[0]) {
      return existing[0];
    }
    return this.repos.customer_profiles.create({
      user_id: userId,
      birth_date: null,
      preferred_language: 'en',
    });
  }

  private async getOwnedAddressOrThrow(userId: number, addressId: number): Promise<Address> {
    const address = await this.repos.addresses.findById(addressId);
    if (!address || address.user_id !== userId) {
      // Return 404 for both missing and non-owned records to prevent ID probing.
      throw new NotFoundError('Address not found');
    }
    return address;
  }

  private async clearOtherDefaults(userId: number, keepAddressId: number): Promise<void> {
    const userAddresses = await this.repos.addresses.findWhere((a) => a.user_id === userId);
    for (const addr of userAddresses) {
      if (addr.id !== keepAddressId && addr.is_default) {
        await this.repos.addresses.update(addr.id, { is_default: false });
      }
    }
  }

  async getProfile(userId: number): Promise<CustomerProfileView> {
    const user = await this.repos.users.findById(userId);
    if (!user) {
      throw new NotFoundError('Customer not found');
    }
    const profile = await this.ensureProfile(userId);
    return { user: toSafeUser(user), profile };
  }

  async updateProfile(userId: number, input: UpdateProfileDto): Promise<CustomerProfileView> {
    let user = await this.repos.users.findById(userId);
    if (!user) {
      throw new NotFoundError('Customer not found');
    }

    if (input.birth_date !== undefined) {
      assertValidCalendarDate(input.birth_date);
    }

    if (input.name !== undefined || input.email !== undefined) {
      const updatedUser = await this.repos.users.update(userId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
      });
      if (updatedUser) {
        user = updatedUser;
      }
    }

    let profile = await this.ensureProfile(userId);
    if (input.birth_date !== undefined || input.preferred_language !== undefined) {
      const updatedProfile = await this.repos.customer_profiles.update(profile.id, {
        ...(input.birth_date !== undefined ? { birth_date: input.birth_date } : {}),
        ...(input.preferred_language !== undefined
          ? { preferred_language: input.preferred_language }
          : {}),
      });
      if (updatedProfile) {
        profile = updatedProfile;
      }
    }

    return { user: toSafeUser(user), profile };
  }

  async listAddresses(userId: number): Promise<Address[]> {
    const addresses = await this.repos.addresses.findWhere((a) => a.user_id === userId);
    return addresses.sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.id - b.id);
  }

  async getAddress(userId: number, addressId: number): Promise<Address> {
    return this.getOwnedAddressOrThrow(userId, addressId);
  }

  async addAddress(userId: number, input: CreateAddressDto): Promise<Address> {
    const existing = await this.repos.addresses.findWhere((a) => a.user_id === userId);
    const shouldBeDefault = existing.length === 0 ? true : (input.is_default ?? false);

    const created = await this.repos.addresses.create({
      user_id: userId,
      label: input.label,
      line1: input.line1,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      is_default: shouldBeDefault,
    });

    if (shouldBeDefault) {
      await this.clearOtherDefaults(userId, created.id);
    }

    return created;
  }

  async updateAddress(
    userId: number,
    addressId: number,
    input: UpdateAddressDto,
  ): Promise<Address> {
    const current = await this.getOwnedAddressOrThrow(userId, addressId);

    if (input.is_default === false && current.is_default) {
      throw new ValidationError('At least one default address is required', [
        { field: 'is_default', message: 'Set another address as default instead of unsetting' },
      ]);
    }

    const updated = await this.repos.addresses.update(addressId, input);
    if (!updated) {
      throw new NotFoundError('Address not found');
    }

    if (input.is_default === true) {
      await this.clearOtherDefaults(userId, addressId);
    }

    return updated;
  }

  async setDefaultAddress(userId: number, addressId: number): Promise<Address> {
    await this.getOwnedAddressOrThrow(userId, addressId);
    await this.clearOtherDefaults(userId, addressId);
    const updated = await this.repos.addresses.update(addressId, { is_default: true });
    if (!updated) {
      throw new NotFoundError('Address not found');
    }
    return updated;
  }

  async deleteAddress(userId: number, addressId: number): Promise<{ deleted: true }> {
    const target = await this.getOwnedAddressOrThrow(userId, addressId);
    await this.repos.addresses.delete(target.id);

    if (target.is_default) {
      const remaining = await this.repos.addresses.findWhere((a) => a.user_id === userId);
      if (remaining.length > 0) {
        const nextDefault = remaining.sort((a, b) => a.id - b.id)[0];
        await this.repos.addresses.update(nextDefault.id, { is_default: true });
      }
    }

    return { deleted: true };
  }
}
