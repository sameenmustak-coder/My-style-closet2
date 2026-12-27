import { ConflictError, ValidationError } from '../errors.ts';
import type {
  Address,
  Cart,
  CartItem,
  Category,
  Coupon,
  CouponRedemption,
  CreateInput,
  DbRecord,
  MeasurementProfile,
  Notification,
  Order,
  OrderItem,
  Payment,
  ProductImage,
  ProductVariant,
  Quotation,
  Review,
  Setting,
  StitchDesignImage,
  StitchRequest,
  TailorService,
  UpdateInput,
  User,
  WishlistItem,
} from './entities.ts';
import type {
  AddressesRepository,
  CartItemsRepository,
  CartsRepository,
  CategoriesRepository,
  CouponRedemptionsRepository,
  CouponsRepository,
  EntityRepository,
  MeasurementProfilesRepository,
  NotificationsRepository,
  OrderItemsRepository,
  OrdersRepository,
  PaymentsRepository,
  ProductImagesRepository,
  ProductVariantsRepository,
  QuotationsRepository,
  RepositoryRegistry,
  ReviewsRepository,
  SettingsRepository,
  StitchDesignImagesRepository,
  StitchRequestsRepository,
  TailorServicesRepository,
  UsersRepository,
  WishlistItemsRepository,
} from './interfaces.ts';

function cloneRecord<T>(value: T): T {
  return structuredClone(value);
}

export class InMemoryEntityRepository<T extends DbRecord> implements EntityRepository<T> {
  protected readonly store = new Map<number, T>();
  private nextId = 1;
  private readonly uniqueKey?: keyof CreateInput<T> & keyof T;
  private readonly entityName: string;

  constructor(entityName: string, uniqueKey?: keyof CreateInput<T> & keyof T) {
    this.entityName = entityName;
    this.uniqueKey = uniqueKey;
  }

  private assertUnique(value: unknown, excludeId?: number): void {
    if (!this.uniqueKey) {
      return;
    }
    for (const record of this.store.values()) {
      if (excludeId !== undefined && record.id === excludeId) {
        continue;
      }
      if (record[this.uniqueKey] === value) {
        throw new ConflictError(
          `${this.entityName} already exists with ${String(this.uniqueKey)} "${String(value)}"`,
        );
      }
    }
  }

  async create(input: CreateInput<T>): Promise<T> {
    if (this.uniqueKey) {
      this.assertUnique(input[this.uniqueKey]);
    }
    const now = new Date().toISOString();
    const id = this.nextId++;
    const record = cloneRecord({
      ...input,
      id,
      created_at: now,
      updated_at: now,
    }) as T;
    this.store.set(id, record);
    return cloneRecord(record);
  }

  async findById(id: number): Promise<T | null> {
    const record = this.store.get(id);
    return record ? cloneRecord(record) : null;
  }

  async findAll(): Promise<T[]> {
    return Array.from(this.store.values(), (record) => cloneRecord(record));
  }

  async findWhere(predicate: (record: T) => boolean): Promise<T[]> {
    const matches: T[] = [];
    for (const record of this.store.values()) {
      if (predicate(record)) {
        matches.push(cloneRecord(record));
      }
    }
    return matches;
  }

  async update(id: number, patch: UpdateInput<T>): Promise<T | null> {
    const existing = this.store.get(id);
    if (!existing) {
      return null;
    }
    if (this.uniqueKey && this.uniqueKey in patch) {
      this.assertUnique(patch[this.uniqueKey], id);
    }
    const updated = cloneRecord({
      ...existing,
      ...patch,
      id: existing.id,
      created_at: existing.created_at,
      updated_at:
        (patch as Record<string, unknown>).updated_at !== undefined
          ? String((patch as Record<string, unknown>).updated_at)
          : new Date().toISOString(),
    }) as T;
    this.store.set(id, updated);
    return cloneRecord(updated);
  }

  async count(): Promise<number> {
    return this.store.size;
  }
}

class InMemoryUsersRepository extends InMemoryEntityRepository<User> implements UsersRepository {
  constructor() {
    super('users');
  }

  private assertUniqueIdentity(email: string, phone: string | null, excludeId?: number): void {
    const normalizedEmail = email.trim().toLowerCase();
    for (const record of this.store.values()) {
      if (excludeId !== undefined && record.id === excludeId) {
        continue;
      }
      if (record.email.trim().toLowerCase() === normalizedEmail) {
        throw new ConflictError(`users already exists with email "${normalizedEmail}"`);
      }
      if (phone !== null && record.phone === phone) {
        throw new ConflictError(`users already exists with phone "${phone}"`);
      }
    }
  }

  override async create(input: CreateInput<User>): Promise<User> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedPhone = input.phone ?? null;
    this.assertUniqueIdentity(normalizedEmail, normalizedPhone);
    return super.create({
      ...input,
      email: normalizedEmail,
      phone: normalizedPhone,
    });
  }

  override async update(id: number, patch: UpdateInput<User>): Promise<User | null> {
    const existing = this.store.get(id);
    if (!existing) {
      return null;
    }
    const nextEmail =
      patch.email !== undefined ? patch.email.trim().toLowerCase() : existing.email;
    const nextPhone = patch.phone !== undefined ? (patch.phone ?? null) : (existing.phone ?? null);
    this.assertUniqueIdentity(nextEmail, nextPhone, id);
    return super.update(id, {
      ...patch,
      ...(patch.email !== undefined ? { email: nextEmail } : {}),
      ...(patch.phone !== undefined ? { phone: nextPhone } : {}),
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    const matches = await this.findWhere((u) => u.email.trim().toLowerCase() === normalized);
    return matches[0] ?? null;
  }

  async findByPhone(phone: string): Promise<User | null> {
    const matches = await this.findWhere((u) => u.phone === phone);
    return matches[0] ?? null;
  }
}

class InMemoryAddressesRepository
  extends InMemoryEntityRepository<Address>
  implements AddressesRepository
{
  constructor() {
    super('addresses');
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryMeasurementProfilesRepository
  extends InMemoryEntityRepository<MeasurementProfile>
  implements MeasurementProfilesRepository
{
  constructor() {
    super('measurement_profiles');
  }

  async findByUserId(userId: number): Promise<MeasurementProfile[]> {
    return this.findWhere((m) => m.user_id === userId);
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryCartsRepository extends InMemoryEntityRepository<Cart> implements CartsRepository {
  constructor() {
    super('carts', 'user_id');
  }

  async findByUserId(userId: number): Promise<Cart | null> {
    const matches = await this.findWhere((c) => c.user_id === userId);
    return matches[0] ?? null;
  }
}

class InMemoryCartItemsRepository
  extends InMemoryEntityRepository<CartItem>
  implements CartItemsRepository
{
  constructor() {
    super('cart_items');
  }

  private assertUniquePair(cartId: number, variantId: number, excludeId?: number): void {
    for (const record of this.store.values()) {
      if (excludeId !== undefined && record.id === excludeId) {
        continue;
      }
      if (record.cart_id === cartId && record.variant_id === variantId) {
        throw new ConflictError('Variant is already in your cart');
      }
    }
  }

  override async create(input: CreateInput<CartItem>): Promise<CartItem> {
    this.assertUniquePair(input.cart_id, input.variant_id);
    return super.create(input);
  }

  override async update(id: number, patch: UpdateInput<CartItem>): Promise<CartItem | null> {
    const existing = this.store.get(id);
    if (!existing) {
      return null;
    }
    const nextCartId = patch.cart_id ?? existing.cart_id;
    const nextVariantId = patch.variant_id ?? existing.variant_id;
    this.assertUniquePair(nextCartId, nextVariantId, id);
    return super.update(id, patch);
  }

  async findByCartId(cartId: number): Promise<CartItem[]> {
    return this.findWhere((item) => item.cart_id === cartId);
  }

  async findByCartAndVariant(cartId: number, variantId: number): Promise<CartItem | null> {
    const matches = await this.findWhere(
      (item) => item.cart_id === cartId && item.variant_id === variantId,
    );
    return matches[0] ?? null;
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryWishlistItemsRepository
  extends InMemoryEntityRepository<WishlistItem>
  implements WishlistItemsRepository
{
  constructor() {
    super('wishlist_items');
  }

  private assertUniquePair(userId: number, productId: number, excludeId?: number): void {
    for (const record of this.store.values()) {
      if (excludeId !== undefined && record.id === excludeId) {
        continue;
      }
      if (record.user_id === userId && record.product_id === productId) {
        throw new ConflictError('Product is already in your wishlist');
      }
    }
  }

  override async create(input: CreateInput<WishlistItem>): Promise<WishlistItem> {
    // Synchronous check before delegating keeps (user_id, product_id) atomic under Promise.all.
    this.assertUniquePair(input.user_id, input.product_id);
    return super.create(input);
  }

  override async update(
    id: number,
    patch: UpdateInput<WishlistItem>,
  ): Promise<WishlistItem | null> {
    const existing = this.store.get(id);
    if (!existing) {
      return null;
    }
    const nextUserId = patch.user_id ?? existing.user_id;
    const nextProductId = patch.product_id ?? existing.product_id;
    this.assertUniquePair(nextUserId, nextProductId, id);
    return super.update(id, patch);
  }

  async findByUserId(userId: number): Promise<WishlistItem[]> {
    return this.findWhere((item) => item.user_id === userId);
  }

  async findByUserAndProduct(userId: number, productId: number): Promise<WishlistItem | null> {
    const matches = await this.findWhere(
      (item) => item.user_id === userId && item.product_id === productId,
    );
    return matches[0] ?? null;
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryTailorServicesRepository
  extends InMemoryEntityRepository<TailorService>
  implements TailorServicesRepository
{
  constructor() {
    super('tailor_services');
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryCategoriesRepository
  extends InMemoryEntityRepository<Category>
  implements CategoriesRepository
{
  constructor() {
    super('categories', 'slug');
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const matches = await this.findWhere((c) => c.slug === slug);
    return matches[0] ?? null;
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryProductVariantsRepository
  extends InMemoryEntityRepository<ProductVariant>
  implements ProductVariantsRepository
{
  constructor() {
    super('product_variants', 'sku');
  }

  async findBySku(sku: string): Promise<ProductVariant | null> {
    const matches = await this.findWhere((v) => v.sku === sku);
    return matches[0] ?? null;
  }

  async findByProductId(productId: number): Promise<ProductVariant[]> {
    return this.findWhere((v) => v.product_id === productId);
  }

  async decrementStock(id: number, quantity: number): Promise<ProductVariant | null> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Quantity must be a positive integer');
    }

    // Synchronous read-check-write inside one event-loop turn guarantees atomicity
    // across concurrent Promise.all callers, matching SELECT ... FOR UPDATE / atomic UPDATE in SQL.
    const existing = this.store.get(id);
    if (!existing || existing.stock < quantity) {
      return null;
    }

    const updated: ProductVariant = {
      ...existing,
      stock: existing.stock - quantity,
      updated_at: new Date().toISOString(),
    };
    this.store.set(id, updated);
    return cloneRecord(updated);
  }

  async incrementStock(id: number, quantity: number): Promise<ProductVariant | null> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Quantity must be a positive integer');
    }
    const existing = this.store.get(id);
    if (!existing) {
      return null;
    }
    const updated: ProductVariant = {
      ...existing,
      stock: existing.stock + quantity,
      updated_at: new Date().toISOString(),
    };
    this.store.set(id, updated);
    return cloneRecord(updated);
  }
}

class InMemoryProductImagesRepository
  extends InMemoryEntityRepository<ProductImage>
  implements ProductImagesRepository
{
  constructor() {
    super('product_images');
  }

  async delete(id: number): Promise<boolean> {
    return this.store.delete(id);
  }
}

class InMemoryReviewsRepository
  extends InMemoryEntityRepository<Review>
  implements ReviewsRepository
{
  constructor() {
    super('reviews');
  }

  async findByProduct(productId: number): Promise<Review[]> {
    return this.findWhere((r) => r.product_id === productId);
  }

  async findByUserAndProduct(userId: number, productId: number): Promise<Review | null> {
    const matches = await this.findWhere((r) => r.user_id === userId && r.product_id === productId);
    return matches[0] ?? null;
  }
}

class InMemoryOrdersRepository extends InMemoryEntityRepository<Order> implements OrdersRepository {
  constructor() {
    super('orders');
  }

  async findByUserId(userId: number): Promise<Order[]> {
    return this.findWhere((o) => o.user_id === userId);
  }

  async findByIdempotencyKey(userId: number, key: string): Promise<Order[]> {
    return this.findWhere((o) => o.user_id === userId && o.idempotency_key === key);
  }
}

class InMemoryOrderItemsRepository
  extends InMemoryEntityRepository<OrderItem>
  implements OrderItemsRepository
{
  constructor() {
    super('order_items');
  }

  async findByOrderId(orderId: number): Promise<OrderItem[]> {
    return this.findWhere((item) => item.order_id === orderId);
  }
}

class InMemoryPaymentsRepository
  extends InMemoryEntityRepository<Payment>
  implements PaymentsRepository
{
  constructor() {
    super('payments', 'gateway_ref');
  }

  async findByOrderId(orderId: number): Promise<Payment[]> {
    return this.findWhere((p) => p.order_id === orderId);
  }

  async findByGatewayRef(gatewayRef: string): Promise<Payment | null> {
    const matches = await this.findWhere((p) => p.gateway_ref === gatewayRef);
    return matches[0] ?? null;
  }

  async findByGatewayOrderId(gatewayOrderId: string): Promise<Payment | null> {
    const matches = await this.findWhere((p) => p.gateway_order_id === gatewayOrderId);
    return matches[0] ?? null;
  }
}

class InMemoryCouponsRepository
  extends InMemoryEntityRepository<Coupon>
  implements CouponsRepository
{
  constructor() {
    super('coupons', 'code');
  }

  private assertCodeUniqueCaseInsensitive(code: string, excludeId?: number): void {
    const normalized = code.trim().toUpperCase();
    for (const record of this.store.values()) {
      if (excludeId !== undefined && record.id === excludeId) {
        continue;
      }
      if (record.code.trim().toUpperCase() === normalized) {
        throw new ConflictError(`coupons already exists with code "${code}"`);
      }
    }
  }

  override async create(input: CreateInput<Coupon>): Promise<Coupon> {
    this.assertCodeUniqueCaseInsensitive(input.code);
    return super.create({ ...input, code: input.code.trim().toUpperCase() });
  }

  override async update(id: number, patch: UpdateInput<Coupon>): Promise<Coupon | null> {
    if (patch.code !== undefined) {
      this.assertCodeUniqueCaseInsensitive(patch.code, id);
      patch = { ...patch, code: patch.code.trim().toUpperCase() };
    }
    return super.update(id, patch);
  }

  async findByCode(code: string): Promise<Coupon | null> {
    const normalized = code.trim().toUpperCase();
    const matches = await this.findWhere((c) => c.code.trim().toUpperCase() === normalized);
    return matches[0] ?? null;
  }
}

class InMemoryCouponRedemptionsRepository
  extends InMemoryEntityRepository<CouponRedemption>
  implements CouponRedemptionsRepository
{
  constructor() {
    super('coupon_redemptions');
  }

  async findByCouponId(couponId: number): Promise<CouponRedemption[]> {
    return this.findWhere((r) => r.coupon_id === couponId);
  }

  async findByCouponAndUser(couponId: number, userId: number): Promise<CouponRedemption[]> {
    return this.findWhere((r) => r.coupon_id === couponId && r.user_id === userId);
  }

  async findByOrderId(orderId: number): Promise<CouponRedemption | null> {
    const matches = await this.findWhere((r) => r.order_id === orderId);
    return matches[0] ?? null;
  }
}

class InMemorySettingsRepository
  extends InMemoryEntityRepository<Setting>
  implements SettingsRepository
{
  constructor() {
    super('settings', 'key');
  }

  async findByKey(key: string): Promise<Setting | null> {
    const matches = await this.findWhere((s) => s.key === key);
    return matches[0] ?? null;
  }
}

class InMemoryStitchRequestsRepository
  extends InMemoryEntityRepository<StitchRequest>
  implements StitchRequestsRepository
{
  constructor() {
    super('stitch_requests');
  }

  async findByUserId(userId: number): Promise<StitchRequest[]> {
    return this.findWhere((req) => req.user_id === userId);
  }

  async findByTailorId(tailorId: number): Promise<StitchRequest[]> {
    return this.findWhere((req) => req.tailor_id === tailorId);
  }
}

class InMemoryStitchDesignImagesRepository
  extends InMemoryEntityRepository<StitchDesignImage>
  implements StitchDesignImagesRepository
{
  constructor() {
    super('stitch_design_images');
  }

  async findByStitchRequestId(stitchRequestId: number): Promise<StitchDesignImage[]> {
    return this.findWhere((img) => img.stitch_request_id === stitchRequestId);
  }
}

class InMemoryQuotationsRepository
  extends InMemoryEntityRepository<Quotation>
  implements QuotationsRepository
{
  constructor() {
    super('quotations');
  }

  async findByStitchRequestId(stitchRequestId: number): Promise<Quotation[]> {
    return this.findWhere((quotation) => quotation.stitch_request_id === stitchRequestId);
  }
}

class InMemoryNotificationsRepository
  extends InMemoryEntityRepository<Notification>
  implements NotificationsRepository
{
  constructor() {
    super('notifications');
  }

  async findByUserId(userId: number): Promise<Notification[]> {
    return this.findWhere((n) => n.user_id === userId);
  }
}

export function createInMemoryRepositories(): RepositoryRegistry {
  return {
    users: new InMemoryUsersRepository(),
    otp_codes: new InMemoryEntityRepository('otp_codes'),
    sessions: new InMemoryEntityRepository('sessions'),
    audit_logs: new InMemoryEntityRepository('audit_logs'),
    customer_profiles: new InMemoryEntityRepository('customer_profiles'),
    addresses: new InMemoryAddressesRepository(),
    measurement_profiles: new InMemoryMeasurementProfilesRepository(),
    carts: new InMemoryCartsRepository(),
    cart_items: new InMemoryCartItemsRepository(),
    wishlist_items: new InMemoryWishlistItemsRepository(),
    sellers: new InMemoryEntityRepository('sellers'),
    shops: new InMemoryEntityRepository('shops'),
    tailors: new InMemoryEntityRepository('tailors'),
    tailor_services: new InMemoryTailorServicesRepository(),
    bank_accounts: new InMemoryEntityRepository('bank_accounts'),
    payouts: new InMemoryEntityRepository('payouts'),
    categories: new InMemoryCategoriesRepository(),
    products: new InMemoryEntityRepository('products'),
    product_variants: new InMemoryProductVariantsRepository(),
    product_images: new InMemoryProductImagesRepository(),
    reviews: new InMemoryReviewsRepository(),
    orders: new InMemoryOrdersRepository(),
    order_items: new InMemoryOrderItemsRepository(),
    payments: new InMemoryPaymentsRepository(),
    refunds: new InMemoryEntityRepository('refunds'),
    shipments: new InMemoryEntityRepository('shipments'),
    shipment_events: new InMemoryEntityRepository('shipment_events'),
    coupons: new InMemoryCouponsRepository(),
    coupon_redemptions: new InMemoryCouponRedemptionsRepository(),
    stitch_requests: new InMemoryStitchRequestsRepository(),
    quotations: new InMemoryQuotationsRepository(),
    stitch_design_images: new InMemoryStitchDesignImagesRepository(),
    stitch_progress: new InMemoryEntityRepository('stitch_progress'),
    notifications: new InMemoryNotificationsRepository(),
    banners: new InMemoryEntityRepository('banners'),
    return_requests: new InMemoryEntityRepository('return_requests'),
    settings: new InMemorySettingsRepository(),
  };
}
