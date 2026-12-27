import { runMigrations } from '../db/migrator.ts';
import { createPgClient, type PgClient } from '../db/pgClient.ts';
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
import { registerTransactionRunner } from './transactions.ts';

type ColumnKind = 'number' | 'string' | 'boolean' | 'timestamp' | 'json';

interface ColumnDef {
  name: string;
  kind: ColumnKind;
  optional?: boolean;
}

const col = (name: string, kind: ColumnKind, optional = false): ColumnDef => ({
  name,
  kind,
  optional,
});

function formatUtcIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }
  return parsed.toISOString();
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return JSON.parse(value);
  }
  return structuredClone(value);
}

function extractPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') {
    return undefined;
  }
  const record = err as Record<string, unknown>;
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (record.cause && typeof record.cause === 'object') {
    const causeCode = (record.cause as Record<string, unknown>).code;
    if (typeof causeCode === 'string') {
      return causeCode;
    }
  }
  return undefined;
}

function extractPgConstraint(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') {
    return undefined;
  }
  const record = err as Record<string, unknown>;
  if (typeof record.constraint === 'string') {
    return record.constraint;
  }
  if (typeof record.detail === 'string') {
    return record.detail;
  }
  return undefined;
}

export class PgEntityRepository<T extends DbRecord> implements EntityRepository<T> {
  protected readonly table: string;
  protected readonly client: PgClient;
  protected readonly columns: readonly ColumnDef[];
  private readonly columnMap: Map<string, ColumnDef>;
  private readonly uniqueConflictMessage?: string;

  constructor(
    table: string,
    client: PgClient,
    columns: readonly ColumnDef[],
    uniqueConflictMessage?: string,
  ) {
    this.table = table;
    this.client = client;
    this.columns = columns;
    this.columnMap = new Map(columns.map((c) => [c.name, c]));
    this.uniqueConflictMessage = uniqueConflictMessage;
  }

  protected async ensureReady(): Promise<void> {
    await this.client.ensureReady(async (executor) => {
      await runMigrations(executor);
    });
  }

  protected mapRow(row: Record<string, unknown>): T {
    const mapped: Record<string, unknown> = {
      id: Number(row.id),
      created_at: formatUtcIso(row.created_at),
      updated_at: formatUtcIso(row.updated_at),
    };

    for (const def of this.columns) {
      const raw = row[def.name];
      if (raw === null || raw === undefined) {
        if (!def.optional) {
          mapped[def.name] = null;
        }
        continue;
      }

      switch (def.kind) {
        case 'number':
          mapped[def.name] = Number(raw);
          break;
        case 'boolean':
          mapped[def.name] = Boolean(raw);
          break;
        case 'timestamp':
          mapped[def.name] = formatUtcIso(raw);
          break;
        case 'json':
          mapped[def.name] = parseJsonValue(raw);
          break;
        case 'string':
          mapped[def.name] = String(raw);
          break;
      }
    }

    return mapped as T;
  }

  protected serializeValue(def: ColumnDef, value: unknown): unknown {
    if (value === null || value === undefined) {
      return null;
    }
    if (def.kind === 'json') {
      return JSON.stringify(value);
    }
    if (def.kind === 'timestamp') {
      return formatUtcIso(value);
    }
    return value;
  }

  protected mapError(err: unknown): never {
    const code = extractPgErrorCode(err);
    if (code === '23505') {
      const detail = extractPgConstraint(err);
      throw new ConflictError(
        this.uniqueConflictMessage ??
          `${this.table} unique constraint violation${detail ? ` (${detail})` : ''}`,
      );
    }
    if (code === '23514') {
      throw new ValidationError(`Constraint validation failed on ${this.table}`);
    }
    throw err;
  }

  async create(input: CreateInput<T>): Promise<T> {
    await this.ensureReady();
    const now = new Date().toISOString();
    const inputObj = input as Record<string, unknown>;

    const colNames: string[] = [];
    const placeholders: string[] = [];
    const values: unknown[] = [];

    for (const def of this.columns) {
      if (inputObj[def.name] !== undefined) {
        colNames.push(def.name);
        values.push(this.serializeValue(def, inputObj[def.name]));
        const idx = values.length;
        placeholders.push(def.kind === 'json' ? `$${idx}::jsonb` : `$${idx}`);
      }
    }

    colNames.push('created_at', 'updated_at');
    values.push(now, now);
    placeholders.push(`$${values.length - 1}::timestamptz`, `$${values.length}::timestamptz`);

    const sql = `INSERT INTO ${this.table} (${colNames.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`;
    try {
      const res = await this.client.query<Record<string, unknown>>(sql, values);
      return this.mapRow(res.rows[0]!);
    } catch (err) {
      this.mapError(err);
    }
  }

  async findById(id: number): Promise<T | null> {
    await this.ensureReady();
    const res = await this.client.query<Record<string, unknown>>(
      `SELECT * FROM ${this.table} WHERE id = $1 LIMIT 1`,
      [id],
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }

  async findAll(): Promise<T[]> {
    await this.ensureReady();
    const res = await this.client.query<Record<string, unknown>>(
      `SELECT * FROM ${this.table} ORDER BY id ASC`,
    );
    return res.rows.map((row) => this.mapRow(row));
  }

  async findWhere(predicate: (record: T) => boolean): Promise<T[]> {
    const all = await this.findAll();
    return all.filter(predicate);
  }

  async update(id: number, patch: UpdateInput<T>): Promise<T | null> {
    await this.ensureReady();
    const patchObj = patch as Record<string, unknown>;
    const assignments: string[] = [];
    const values: unknown[] = [];

    for (const [key, val] of Object.entries(patchObj)) {
      if (key === 'id' || key === 'created_at' || key === 'updated_at' || val === undefined) {
        continue;
      }
      const def = this.columnMap.get(key);
      if (!def) {
        continue;
      }
      values.push(this.serializeValue(def, val));
      const idx = values.length;
      assignments.push(
        def.kind === 'json' ? `${def.name} = $${idx}::jsonb` : `${def.name} = $${idx}`,
      );
    }

    const updatedAt =
      patchObj.updated_at !== undefined
        ? formatUtcIso(patchObj.updated_at)
        : new Date().toISOString();
    values.push(updatedAt);
    assignments.push(`updated_at = $${values.length}::timestamptz`);

    values.push(id);
    const idParam = `$${values.length}`;

    const sql = `UPDATE ${this.table} SET ${assignments.join(', ')} WHERE id = ${idParam} RETURNING *`;
    try {
      const res = await this.client.query<Record<string, unknown>>(sql, values);
      return res.rows[0] ? this.mapRow(res.rows[0]) : null;
    } catch (err) {
      this.mapError(err);
    }
  }

  async count(): Promise<number> {
    await this.ensureReady();
    const res = await this.client.query<{ total: string | number }>(
      `SELECT COUNT(*)::bigint AS total FROM ${this.table}`,
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  protected async deleteById(id: number): Promise<boolean> {
    await this.ensureReady();
    const res = await this.client.query(`DELETE FROM ${this.table} WHERE id = $1`, [id]);
    return res.rowCount > 0;
  }

  protected async findManyBySql(whereClause: string, params: unknown[]): Promise<T[]> {
    await this.ensureReady();
    const res = await this.client.query<Record<string, unknown>>(
      `SELECT * FROM ${this.table} WHERE ${whereClause} ORDER BY id ASC`,
      params,
    );
    return res.rows.map((row) => this.mapRow(row));
  }

  protected async findOneBySql(whereClause: string, params: unknown[]): Promise<T | null> {
    await this.ensureReady();
    const res = await this.client.query<Record<string, unknown>>(
      `SELECT * FROM ${this.table} WHERE ${whereClause} ORDER BY id ASC LIMIT 1`,
      params,
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }
}

class PgUsersRepository extends PgEntityRepository<User> implements UsersRepository {
  override async create(input: CreateInput<User>): Promise<User> {
    return super.create({
      ...input,
      email: input.email.trim().toLowerCase(),
      phone: input.phone ?? null,
    });
  }

  override async update(id: number, patch: UpdateInput<User>): Promise<User | null> {
    const normalizedPatch: UpdateInput<User> = {
      ...patch,
      ...(patch.email !== undefined ? { email: patch.email.trim().toLowerCase() } : {}),
    };
    return super.update(id, normalizedPatch);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.findOneBySql('LOWER(TRIM(email)) = LOWER(TRIM($1))', [email]);
  }

  async findByPhone(phone: string): Promise<User | null> {
    return this.findOneBySql('phone = $1', [phone]);
  }
}

class PgAddressesRepository extends PgEntityRepository<Address> implements AddressesRepository {
  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgMeasurementProfilesRepository
  extends PgEntityRepository<MeasurementProfile>
  implements MeasurementProfilesRepository
{
  async findByUserId(userId: number): Promise<MeasurementProfile[]> {
    return this.findManyBySql('user_id = $1', [userId]);
  }

  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgCartsRepository extends PgEntityRepository<Cart> implements CartsRepository {
  async findByUserId(userId: number): Promise<Cart | null> {
    return this.findOneBySql('user_id = $1', [userId]);
  }
}

class PgCartItemsRepository extends PgEntityRepository<CartItem> implements CartItemsRepository {
  async findByCartId(cartId: number): Promise<CartItem[]> {
    return this.findManyBySql('cart_id = $1', [cartId]);
  }

  async findByCartAndVariant(cartId: number, variantId: number): Promise<CartItem | null> {
    return this.findOneBySql('cart_id = $1 AND variant_id = $2', [cartId, variantId]);
  }

  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgWishlistItemsRepository
  extends PgEntityRepository<WishlistItem>
  implements WishlistItemsRepository
{
  async findByUserId(userId: number): Promise<WishlistItem[]> {
    return this.findManyBySql('user_id = $1', [userId]);
  }

  async findByUserAndProduct(userId: number, productId: number): Promise<WishlistItem | null> {
    return this.findOneBySql('user_id = $1 AND product_id = $2', [userId, productId]);
  }

  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgTailorServicesRepository
  extends PgEntityRepository<TailorService>
  implements TailorServicesRepository
{
  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgCategoriesRepository extends PgEntityRepository<Category> implements CategoriesRepository {
  async findBySlug(slug: string): Promise<Category | null> {
    return this.findOneBySql('slug = $1', [slug]);
  }

  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgProductVariantsRepository
  extends PgEntityRepository<ProductVariant>
  implements ProductVariantsRepository
{
  async findBySku(sku: string): Promise<ProductVariant | null> {
    return this.findOneBySql('sku = $1', [sku]);
  }

  async findByProductId(productId: number): Promise<ProductVariant[]> {
    return this.findManyBySql('product_id = $1', [productId]);
  }

  async decrementStock(id: number, quantity: number): Promise<ProductVariant | null> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Quantity must be a positive integer');
    }
    await this.ensureReady();
    const now = new Date().toISOString();
    const res = await this.client.query<Record<string, unknown>>(
      `UPDATE product_variants
       SET stock = stock - $2, updated_at = $3::timestamptz
       WHERE id = $1 AND stock >= $2
       RETURNING *`,
      [id, quantity, now],
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }

  async incrementStock(id: number, quantity: number): Promise<ProductVariant | null> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Quantity must be a positive integer');
    }
    await this.ensureReady();
    const now = new Date().toISOString();
    const res = await this.client.query<Record<string, unknown>>(
      `UPDATE product_variants
       SET stock = stock + $2, updated_at = $3::timestamptz
       WHERE id = $1
       RETURNING *`,
      [id, quantity, now],
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }
}

class PgProductImagesRepository
  extends PgEntityRepository<ProductImage>
  implements ProductImagesRepository
{
  async delete(id: number): Promise<boolean> {
    return this.deleteById(id);
  }
}

class PgReviewsRepository extends PgEntityRepository<Review> implements ReviewsRepository {
  async findByProduct(productId: number): Promise<Review[]> {
    return this.findManyBySql('product_id = $1', [productId]);
  }

  async findByUserAndProduct(userId: number, productId: number): Promise<Review | null> {
    return this.findOneBySql('user_id = $1 AND product_id = $2', [userId, productId]);
  }
}

class PgOrdersRepository extends PgEntityRepository<Order> implements OrdersRepository {
  async findByUserId(userId: number): Promise<Order[]> {
    return this.findManyBySql('user_id = $1', [userId]);
  }

  async findByIdempotencyKey(userId: number, key: string): Promise<Order[]> {
    return this.findManyBySql('user_id = $1 AND idempotency_key = $2', [userId, key]);
  }
}

class PgOrderItemsRepository extends PgEntityRepository<OrderItem> implements OrderItemsRepository {
  async findByOrderId(orderId: number): Promise<OrderItem[]> {
    return this.findManyBySql('order_id = $1', [orderId]);
  }
}

class PgPaymentsRepository extends PgEntityRepository<Payment> implements PaymentsRepository {
  async findByOrderId(orderId: number): Promise<Payment[]> {
    return this.findManyBySql('order_id = $1', [orderId]);
  }

  async findByGatewayRef(gatewayRef: string): Promise<Payment | null> {
    return this.findOneBySql('gateway_ref = $1', [gatewayRef]);
  }

  async findByGatewayOrderId(gatewayOrderId: string): Promise<Payment | null> {
    return this.findOneBySql('gateway_order_id = $1', [gatewayOrderId]);
  }
}

class PgCouponsRepository extends PgEntityRepository<Coupon> implements CouponsRepository {
  override async create(input: CreateInput<Coupon>): Promise<Coupon> {
    return super.create({ ...input, code: input.code.trim().toUpperCase() });
  }

  override async update(id: number, patch: UpdateInput<Coupon>): Promise<Coupon | null> {
    const normalizedPatch =
      patch.code !== undefined ? { ...patch, code: patch.code.trim().toUpperCase() } : patch;
    return super.update(id, normalizedPatch);
  }

  async findByCode(code: string): Promise<Coupon | null> {
    return this.findOneBySql('UPPER(TRIM(code)) = UPPER(TRIM($1))', [code]);
  }
}

class PgCouponRedemptionsRepository
  extends PgEntityRepository<CouponRedemption>
  implements CouponRedemptionsRepository
{
  async findByCouponId(couponId: number): Promise<CouponRedemption[]> {
    return this.findManyBySql('coupon_id = $1', [couponId]);
  }

  async findByCouponAndUser(couponId: number, userId: number): Promise<CouponRedemption[]> {
    return this.findManyBySql('coupon_id = $1 AND user_id = $2', [couponId, userId]);
  }

  async findByOrderId(orderId: number): Promise<CouponRedemption | null> {
    return this.findOneBySql('order_id = $1', [orderId]);
  }
}

class PgStitchRequestsRepository
  extends PgEntityRepository<StitchRequest>
  implements StitchRequestsRepository
{
  async findByUserId(userId: number): Promise<StitchRequest[]> {
    return this.findManyBySql('user_id = $1', [userId]);
  }

  async findByTailorId(tailorId: number): Promise<StitchRequest[]> {
    return this.findManyBySql('tailor_id = $1', [tailorId]);
  }
}

class PgQuotationsRepository extends PgEntityRepository<Quotation> implements QuotationsRepository {
  async findByStitchRequestId(stitchRequestId: number): Promise<Quotation[]> {
    return this.findManyBySql('stitch_request_id = $1', [stitchRequestId]);
  }
}

class PgStitchDesignImagesRepository
  extends PgEntityRepository<StitchDesignImage>
  implements StitchDesignImagesRepository
{
  async findByStitchRequestId(stitchRequestId: number): Promise<StitchDesignImage[]> {
    return this.findManyBySql('stitch_request_id = $1', [stitchRequestId]);
  }
}

class PgNotificationsRepository
  extends PgEntityRepository<Notification>
  implements NotificationsRepository
{
  async findByUserId(userId: number): Promise<Notification[]> {
    return this.findManyBySql('user_id = $1', [userId]);
  }
}

class PgSettingsRepository extends PgEntityRepository<Setting> implements SettingsRepository {
  async findByKey(key: string): Promise<Setting | null> {
    return this.findOneBySql('key = $1', [key]);
  }
}

export interface PostgresRepositoryOptions {
  databaseUrl?: string;
  pgliteDataDir?: string;
  client?: PgClient;
}

export interface PostgresRepositoryHandle {
  repositories: RepositoryRegistry;
  client: PgClient;
  migrate(): Promise<void>;
  close(): Promise<void>;
}

export function createPostgresRepositoriesWithClient(
  options: PostgresRepositoryOptions = {},
): PostgresRepositoryHandle {
  const client =
    options.client ??
    createPgClient({
      databaseUrl: options.databaseUrl,
      pgliteDataDir: options.pgliteDataDir,
    });

  const repositories: RepositoryRegistry = {
    users: new PgUsersRepository(
      'users',
      client,
      [
        col('role', 'string'),
        col('name', 'string'),
        col('phone', 'string'),
        col('email', 'string'),
        col('password_hash', 'string'),
        col('status', 'string'),
      ],
      'users already exists with email or phone',
    ),
    otp_codes: new PgEntityRepository('otp_codes', client, [
      col('user_id', 'number'),
      col('code_hash', 'string'),
      col('expires_at', 'timestamp'),
      col('attempts', 'number'),
    ]),
    sessions: new PgEntityRepository('sessions', client, [
      col('user_id', 'number'),
      col('device', 'string'),
      col('expires_at', 'timestamp'),
      col('revoked', 'boolean'),
    ]),
    audit_logs: new PgEntityRepository('audit_logs', client, [
      col('user_id', 'number'),
      col('action', 'string'),
      col('entity', 'string'),
      col('entity_id', 'number'),
    ]),
    customer_profiles: new PgEntityRepository('customer_profiles', client, [
      col('user_id', 'number'),
      col('birth_date', 'string'),
      col('preferred_language', 'string'),
    ]),
    addresses: new PgAddressesRepository('addresses', client, [
      col('user_id', 'number'),
      col('label', 'string'),
      col('line1', 'string'),
      col('city', 'string'),
      col('state', 'string'),
      col('pincode', 'string'),
      col('is_default', 'boolean'),
    ]),
    measurement_profiles: new PgMeasurementProfilesRepository('measurement_profiles', client, [
      col('user_id', 'number'),
      col('label', 'string'),
      col('measurements', 'json'),
      col('unit', 'string'),
    ]),
    carts: new PgCartsRepository(
      'carts',
      client,
      [col('user_id', 'number')],
      'carts already exists for user',
    ),
    cart_items: new PgCartItemsRepository(
      'cart_items',
      client,
      [col('cart_id', 'number'), col('variant_id', 'number'), col('quantity', 'number')],
      'Variant is already in your cart',
    ),
    wishlist_items: new PgWishlistItemsRepository(
      'wishlist_items',
      client,
      [col('user_id', 'number'), col('product_id', 'number')],
      'Product is already in your wishlist',
    ),
    sellers: new PgEntityRepository('sellers', client, [
      col('user_id', 'number'),
      col('legal_name', 'string'),
      col('gstin', 'string'),
      col('pan', 'string'),
      col('status', 'string'),
      col('commission_percent', 'number'),
    ]),
    shops: new PgEntityRepository('shops', client, [
      col('seller_id', 'number'),
      col('name', 'string'),
      col('city', 'string'),
      col('address', 'string'),
      col('logo_url', 'string'),
      col('active', 'boolean'),
      col('is_platform_owned', 'boolean', true),
    ]),
    tailors: new PgEntityRepository('tailors', client, [
      col('user_id', 'number'),
      col('status', 'string'),
      col('turnaround_days', 'number'),
      col('service_area', 'string'),
      col('rating_avg', 'number'),
    ]),
    tailor_services: new PgTailorServicesRepository('tailor_services', client, [
      col('tailor_id', 'number'),
      col('garment_type', 'string'),
      col('base_price_paise', 'number'),
    ]),
    bank_accounts: new PgEntityRepository('bank_accounts', client, [
      col('seller_id', 'number'),
      col('account_ref', 'string'),
      col('upi_id', 'string'),
    ]),
    payouts: new PgEntityRepository('payouts', client, [
      col('seller_id', 'number'),
      col('gross_paise', 'number'),
      col('commission_paise', 'number'),
      col('tax_deducted_paise', 'number'),
      col('net_paise', 'number'),
      col('status', 'string'),
    ]),
    categories: new PgCategoriesRepository(
      'categories',
      client,
      [col('parent_id', 'number'), col('name', 'string'), col('slug', 'string')],
      'categories already exists with slug',
    ),
    products: new PgEntityRepository('products', client, [
      col('shop_id', 'number'),
      col('category_id', 'number'),
      col('title', 'string'),
      col('description', 'string'),
      col('price_paise', 'number'),
      col('mrp_paise', 'number'),
      col('cost_paise', 'number', true),
      col('gst_percent', 'number'),
      col('stitching_available', 'boolean'),
      col('status', 'string'),
    ]),
    product_variants: new PgProductVariantsRepository(
      'product_variants',
      client,
      [
        col('product_id', 'number'),
        col('size', 'string'),
        col('colour', 'string'),
        col('sku', 'string'),
        col('stock', 'number'),
      ],
      'product_variants already exists with sku',
    ),
    product_images: new PgProductImagesRepository('product_images', client, [
      col('product_id', 'number'),
      col('url', 'string'),
      col('position', 'number'),
    ]),
    reviews: new PgReviewsRepository('reviews', client, [
      col('product_id', 'number'),
      col('user_id', 'number'),
      col('rating', 'number'),
      col('comment', 'string'),
      col('verified_buyer', 'boolean', true),
      col('abuse_reported', 'boolean', true),
      col('seller_reply', 'string', true),
      col('seller_replied_at', 'timestamp', true),
    ]),
    orders: new PgOrdersRepository('orders', client, [
      col('user_id', 'number'),
      col('address_id', 'number'),
      col('status', 'string'),
      col('subtotal_paise', 'number'),
      col('discount_paise', 'number'),
      col('delivery_paise', 'number'),
      col('tax_paise', 'number'),
      col('total_paise', 'number'),
      col('funded_by', 'string', true),
      col('order_type', 'string', true),
      col('advance_paise', 'number', true),
      col('balance_paise', 'number', true),
      col('balance_paid_paise', 'number', true),
      col('idempotency_key', 'string', true),
      col('idempotency_payload_hash', 'string', true),
      col('checkout_group_id', 'string', true),
    ]),
    order_items: new PgOrderItemsRepository('order_items', client, [
      col('order_id', 'number'),
      col('variant_id', 'number'),
      col('shop_id', 'number'),
      col('quantity', 'number'),
      col('unit_price_paise', 'number'),
      col('commission_paise', 'number'),
    ]),
    payments: new PgPaymentsRepository(
      'payments',
      client,
      [
        col('order_id', 'number'),
        col('method', 'string'),
        col('status', 'string'),
        col('gateway_ref', 'string'),
        col('amount_paise', 'number'),
        col('payment_phase', 'string', true),
        col('gateway_order_id', 'string', true),
        col('failure_reason', 'string', true),
        col('verified_at', 'timestamp', true),
      ],
      'payments already exists with gateway_ref',
    ),
    refunds: new PgEntityRepository('refunds', client, [
      col('payment_id', 'number'),
      col('amount_paise', 'number'),
      col('reason', 'string'),
      col('status', 'string'),
    ]),
    shipments: new PgEntityRepository('shipments', client, [
      col('order_id', 'number'),
      col('courier', 'string'),
      col('tracking_no', 'string'),
      col('status', 'string'),
    ]),
    shipment_events: new PgEntityRepository('shipment_events', client, [
      col('shipment_id', 'number'),
      col('status', 'string'),
      col('at', 'timestamp'),
    ]),
    coupons: new PgCouponsRepository(
      'coupons',
      client,
      [
        col('code', 'string'),
        col('type', 'string'),
        col('value', 'number'),
        col('max_discount_paise', 'number'),
        col('min_order_paise', 'number'),
        col('valid_from', 'timestamp'),
        col('valid_to', 'timestamp'),
        col('usage_limit', 'number'),
        col('funded_by', 'string'),
        col('value_kind', 'string', true),
        col('per_customer_limit', 'number', true),
        col('is_automatic', 'boolean', true),
        col('active', 'boolean', true),
        col('shop_id', 'number', true),
        col('category_ids', 'json', true),
        col('min_item_price_paise', 'number', true),
        col('description', 'string', true),
      ],
      'coupons already exists with code',
    ),
    coupon_redemptions: new PgCouponRedemptionsRepository('coupon_redemptions', client, [
      col('coupon_id', 'number'),
      col('user_id', 'number'),
      col('order_id', 'number'),
    ]),
    stitch_requests: new PgStitchRequestsRepository('stitch_requests', client, [
      col('user_id', 'number'),
      col('tailor_id', 'number'),
      col('measurement_id', 'number'),
      col('fabric_source', 'string'),
      col('status', 'string'),
      col('order_id', 'number', true),
    ]),
    quotations: new PgQuotationsRepository('quotations', client, [
      col('stitch_request_id', 'number'),
      col('price_paise', 'number'),
      col('promised_date', 'string'),
      col('expires_at', 'timestamp'),
      col('status', 'string'),
    ]),
    stitch_design_images: new PgStitchDesignImagesRepository('stitch_design_images', client, [
      col('stitch_request_id', 'number'),
      col('url', 'string'),
    ]),
    stitch_progress: new PgEntityRepository('stitch_progress', client, [
      col('stitch_request_id', 'number'),
      col('stage', 'string'),
      col('at', 'timestamp'),
    ]),
    notifications: new PgNotificationsRepository('notifications', client, [
      col('user_id', 'number'),
      col('channel', 'string'),
      col('message', 'string'),
      col('delivery_status', 'string'),
      col('title', 'string', true),
      col('recipient', 'string', true),
      col('event_type', 'string', true),
      col('error', 'string', true),
      col('metadata', 'json', true),
    ]),
    banners: new PgEntityRepository('banners', client, [
      col('title', 'string'),
      col('image_url', 'string'),
      col('target_url', 'string'),
      col('is_paid', 'boolean'),
      col('active', 'boolean'),
    ]),
    return_requests: new PgEntityRepository('return_requests', client, [
      col('order_id', 'number'),
      col('user_id', 'number'),
      col('reason', 'string'),
      col('photos', 'json'),
      col('status', 'string'),
      col('refund_id', 'number'),
    ]),
    settings: new PgSettingsRepository(
      'settings',
      client,
      [col('key', 'string'), col('value', 'string')],
      'settings already exists with key',
    ),
  };

  const migrate = async (): Promise<void> => {
    await client.ensureReady(async (executor) => {
      await runMigrations(executor);
    });
  };

  const runTx = async <T>(fn: () => Promise<T>): Promise<T> => {
    await migrate();
    return client.transaction(fn);
  };

  registerTransactionRunner(repositories, runTx);
  registerTransactionRunner(repositories.orders, runTx);
  registerTransactionRunner(repositories.product_variants, runTx);

  return {
    repositories,
    client,
    migrate,
    close: async () => {
      await client.close();
    },
  };
}

export function createPostgresRepositories(
  options: PostgresRepositoryOptions = {},
): RepositoryRegistry {
  return createPostgresRepositoriesWithClient(options).repositories;
}
