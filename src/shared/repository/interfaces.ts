import type {
  Address,
  AuditLog,
  BankAccount,
  Banner,
  Cart,
  CartItem,
  Category,
  Coupon,
  CouponRedemption,
  CreateInput,
  CustomerProfile,
  DbRecord,
  MeasurementProfile,
  Notification,
  Order,
  OrderItem,
  OtpCode,
  Payment,
  Payout,
  Product,
  ProductImage,
  ProductVariant,
  Quotation,
  Refund,
  ReturnRequest,
  Review,
  Seller,
  Session,
  Setting,
  Shipment,
  ShipmentEvent,
  Shop,
  StitchDesignImage,
  StitchProgress,
  StitchRequest,
  Tailor,
  TailorService,
  UpdateInput,
  User,
  WishlistItem,
} from './entities.ts';

/**
 * Shared CRUD contract for every entity repository.
 * Business records are deactivated rather than hard-deleted (04_Database_Design.md §1).
 */
export interface EntityRepository<T extends DbRecord> {
  create(input: CreateInput<T>): Promise<T>;
  findById(id: number): Promise<T | null>;
  findAll(): Promise<T[]>;
  findWhere(predicate: (record: T) => boolean): Promise<T[]>;
  update(id: number, patch: UpdateInput<T>): Promise<T | null>;
  count(): Promise<number>;
}

export interface UsersRepository extends EntityRepository<User> {
  findByEmail(email: string): Promise<User | null>;
  findByPhone(phone: string): Promise<User | null>;
}
export type OtpCodesRepository = EntityRepository<OtpCode>;
export type SessionsRepository = EntityRepository<Session>;
export type AuditLogsRepository = EntityRepository<AuditLog>;

export type CustomerProfilesRepository = EntityRepository<CustomerProfile>;
export interface AddressesRepository extends EntityRepository<Address> {
  delete(id: number): Promise<boolean>;
}
export interface MeasurementProfilesRepository extends EntityRepository<MeasurementProfile> {
  findByUserId(userId: number): Promise<MeasurementProfile[]>;
  delete(id: number): Promise<boolean>;
}
export interface CartsRepository extends EntityRepository<Cart> {
  findByUserId(userId: number): Promise<Cart | null>;
}
export interface CartItemsRepository extends EntityRepository<CartItem> {
  findByCartId(cartId: number): Promise<CartItem[]>;
  findByCartAndVariant(cartId: number, variantId: number): Promise<CartItem | null>;
  delete(id: number): Promise<boolean>;
}
export interface WishlistItemsRepository extends EntityRepository<WishlistItem> {
  findByUserId(userId: number): Promise<WishlistItem[]>;
  findByUserAndProduct(userId: number, productId: number): Promise<WishlistItem | null>;
  delete(id: number): Promise<boolean>;
}

export type SellersRepository = EntityRepository<Seller>;
export type ShopsRepository = EntityRepository<Shop>;
export type TailorsRepository = EntityRepository<Tailor>;
export interface TailorServicesRepository extends EntityRepository<TailorService> {
  delete(id: number): Promise<boolean>;
}
export type BankAccountsRepository = EntityRepository<BankAccount>;
export type PayoutsRepository = EntityRepository<Payout>;

export interface CategoriesRepository extends EntityRepository<Category> {
  findBySlug(slug: string): Promise<Category | null>;
  delete(id: number): Promise<boolean>;
}
export type ProductsRepository = EntityRepository<Product>;
export interface ProductVariantsRepository extends EntityRepository<ProductVariant> {
  findBySku(sku: string): Promise<ProductVariant | null>;
  findByProductId(productId: number): Promise<ProductVariant[]>;
  /**
   * Atomically decrements stock if and only if stock >= quantity.
   * Returns the updated variant, or null when missing or insufficient stock.
   */
  decrementStock(id: number, quantity: number): Promise<ProductVariant | null>;
  /**
   * Atomically restores stock (used for compensation when a multi-item checkout aborts).
   */
  incrementStock(id: number, quantity: number): Promise<ProductVariant | null>;
}
export interface ProductImagesRepository extends EntityRepository<ProductImage> {
  delete(id: number): Promise<boolean>;
}
export interface ReviewsRepository extends EntityRepository<Review> {
  findByProduct(productId: number): Promise<Review[]>;
  findByUserAndProduct(userId: number, productId: number): Promise<Review | null>;
}

export interface OrdersRepository extends EntityRepository<Order> {
  findByUserId(userId: number): Promise<Order[]>;
  findByIdempotencyKey(userId: number, key: string): Promise<Order[]>;
}
export interface OrderItemsRepository extends EntityRepository<OrderItem> {
  findByOrderId(orderId: number): Promise<OrderItem[]>;
}
export interface PaymentsRepository extends EntityRepository<Payment> {
  findByOrderId(orderId: number): Promise<Payment[]>;
  findByGatewayRef(gatewayRef: string): Promise<Payment | null>;
  findByGatewayOrderId(gatewayOrderId: string): Promise<Payment | null>;
}
export type RefundsRepository = EntityRepository<Refund>;
export type ShipmentsRepository = EntityRepository<Shipment>;
export type ShipmentEventsRepository = EntityRepository<ShipmentEvent>;
export interface CouponsRepository extends EntityRepository<Coupon> {
  findByCode(code: string): Promise<Coupon | null>;
}
export interface CouponRedemptionsRepository extends EntityRepository<CouponRedemption> {
  findByCouponId(couponId: number): Promise<CouponRedemption[]>;
  findByCouponAndUser(couponId: number, userId: number): Promise<CouponRedemption[]>;
  findByOrderId(orderId: number): Promise<CouponRedemption | null>;
}

export interface StitchRequestsRepository extends EntityRepository<StitchRequest> {
  findByUserId(userId: number): Promise<StitchRequest[]>;
  findByTailorId(tailorId: number): Promise<StitchRequest[]>;
}
export interface QuotationsRepository extends EntityRepository<Quotation> {
  findByStitchRequestId(stitchRequestId: number): Promise<Quotation[]>;
}
export interface StitchDesignImagesRepository extends EntityRepository<StitchDesignImage> {
  findByStitchRequestId(stitchRequestId: number): Promise<StitchDesignImage[]>;
}
export type StitchProgressRepository = EntityRepository<StitchProgress>;

export interface NotificationsRepository extends EntityRepository<Notification> {
  findByUserId(userId: number): Promise<Notification[]>;
}
export type BannersRepository = EntityRepository<Banner>;
export type ReturnRequestsRepository = EntityRepository<ReturnRequest>;
export interface SettingsRepository extends EntityRepository<Setting> {
  findByKey(key: string): Promise<Setting | null>;
}

/**
 * Complete registry keyed by exact table names in 04_Database_Design.md.
 */
export interface RepositoryRegistry {
  users: UsersRepository;
  otp_codes: OtpCodesRepository;
  sessions: SessionsRepository;
  audit_logs: AuditLogsRepository;
  customer_profiles: CustomerProfilesRepository;
  addresses: AddressesRepository;
  measurement_profiles: MeasurementProfilesRepository;
  carts: CartsRepository;
  cart_items: CartItemsRepository;
  wishlist_items: WishlistItemsRepository;
  sellers: SellersRepository;
  shops: ShopsRepository;
  tailors: TailorsRepository;
  tailor_services: TailorServicesRepository;
  bank_accounts: BankAccountsRepository;
  payouts: PayoutsRepository;
  categories: CategoriesRepository;
  products: ProductsRepository;
  product_variants: ProductVariantsRepository;
  product_images: ProductImagesRepository;
  reviews: ReviewsRepository;
  orders: OrdersRepository;
  order_items: OrderItemsRepository;
  payments: PaymentsRepository;
  refunds: RefundsRepository;
  shipments: ShipmentsRepository;
  shipment_events: ShipmentEventsRepository;
  coupons: CouponsRepository;
  coupon_redemptions: CouponRedemptionsRepository;
  stitch_requests: StitchRequestsRepository;
  quotations: QuotationsRepository;
  stitch_design_images: StitchDesignImagesRepository;
  stitch_progress: StitchProgressRepository;
  notifications: NotificationsRepository;
  banners: BannersRepository;
  return_requests: ReturnRequestsRepository;
  settings: SettingsRepository;
}
