import {
  type ApprovalStatus,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../shared/index.ts';
import type { BankAccount, Product, Seller, Shop } from '../../../shared/repository/entities.ts';
import type { SellerRepositories } from '../repository/seller.repository.ts';
import type {
  CreateShopDto,
  MaskedBankAccount,
  SellerOnboardingDto,
  SellerStatusHistoryEntry,
} from '../schema/seller.schema.ts';
import type { SellerNotificationHook } from './notification.hook.ts';

export interface SellerOverview {
  seller: Seller;
  shops: Shop[];
  bank_account: MaskedBankAccount | null;
}

export interface ShopSellerInfo {
  shop_id: number;
  shop_name: string;
  seller_id: number;
  seller_user_id: number;
  commission_percent: number;
  is_platform_owned?: boolean;
}

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  pending: ['approved', 'rejected'],
  approved: ['suspended'],
  rejected: ['approved'],
  suspended: ['approved'],
};

function maskBankAccount(account: BankAccount): MaskedBankAccount {
  const last4 = account.account_ref.slice(-4);
  return {
    id: account.id,
    seller_id: account.seller_id,
    account_ref_masked: `****${last4}`,
    upi_id: account.upi_id,
    created_at: account.created_at,
    updated_at: account.updated_at,
  };
}

export class SellerService {
  private readonly repos: SellerRepositories;
  private readonly notificationHook: SellerNotificationHook;
  private readonly statusHistory = new Map<number, SellerStatusHistoryEntry[]>();

  constructor(options: { repos: SellerRepositories; notificationHook: SellerNotificationHook }) {
    this.repos = options.repos;
    this.notificationHook = options.notificationHook;
  }

  private recordHistory(entry: SellerStatusHistoryEntry): void {
    const existing = this.statusHistory.get(entry.seller_id) ?? [];
    existing.push(entry);
    this.statusHistory.set(entry.seller_id, existing);
  }

  private async getSellerByUserId(userId: number): Promise<Seller | null> {
    const records = await this.repos.sellers.findWhere((s) => s.user_id === userId);
    return records[0] ?? null;
  }

  private async buildOverview(seller: Seller): Promise<SellerOverview> {
    const shops = await this.repos.shops.findWhere((s) => s.seller_id === seller.id);
    const banks = await this.repos.bank_accounts.findWhere((b) => b.seller_id === seller.id);
    return {
      seller,
      shops,
      bank_account: banks[0] ? maskBankAccount(banks[0]) : null,
    };
  }

  private async setShopsActive(sellerId: number, active: boolean): Promise<void> {
    const shops = await this.repos.shops.findWhere((s) => s.seller_id === sellerId);
    for (const shop of shops) {
      await this.repos.shops.update(shop.id, { active });
    }
  }

  private async transitionSellerStatus(options: {
    sellerId: number;
    targetStatus: ApprovalStatus;
    adminUserId: number;
    reason: string | null;
    auditAction: string;
  }): Promise<SellerOverview> {
    const seller = await this.repos.sellers.findById(options.sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }

    const allowed = ALLOWED_TRANSITIONS[seller.status];
    if (!allowed.includes(options.targetStatus)) {
      throw new ConflictError(
        `Cannot transition seller status from ${seller.status} to ${options.targetStatus}`,
      );
    }

    const previousStatus = seller.status;
    const updated = await this.repos.sellers.update(seller.id, { status: options.targetStatus });
    if (!updated) {
      throw new NotFoundError('Seller not found');
    }

    // DB §10 rule 1: shop visibility mirrors seller approval status.
    await this.setShopsActive(seller.id, options.targetStatus === 'approved');

    await this.repos.audit_logs.create({
      user_id: options.adminUserId,
      action: options.auditAction,
      entity: 'sellers',
      entity_id: seller.id,
    });

    this.recordHistory({
      seller_id: seller.id,
      from_status: previousStatus,
      to_status: options.targetStatus,
      reason: options.reason,
      changed_by_user_id: options.adminUserId,
      at: new Date().toISOString(),
    });

    await this.notificationHook.onSellerStatusChanged({
      userId: seller.user_id,
      sellerId: seller.id,
      status: options.targetStatus,
      reason: options.reason,
    });

    return this.buildOverview(updated);
  }

  async onboardSeller(userId: number, input: SellerOnboardingDto): Promise<SellerOverview> {
    let seller = await this.getSellerByUserId(userId);
    if (!seller) {
      seller = await this.repos.sellers.create({
        user_id: userId,
        legal_name: input.legal_name,
        gstin: input.gstin ?? null,
        pan: input.pan ?? null,
        status: 'pending',
        commission_percent: 0,
      });
      this.recordHistory({
        seller_id: seller.id,
        from_status: null,
        to_status: 'pending',
        reason: 'Initial seller onboarding submitted',
        changed_by_user_id: userId,
        at: new Date().toISOString(),
      });
    } else {
      const updated = await this.repos.sellers.update(seller.id, {
        legal_name: input.legal_name,
        gstin: input.gstin ?? seller.gstin,
        pan: input.pan ?? seller.pan,
        ...(seller.status === 'rejected' ? { status: 'pending' as ApprovalStatus } : {}),
      });
      if (updated) {
        if (seller.status === 'rejected') {
          this.recordHistory({
            seller_id: seller.id,
            from_status: 'rejected',
            to_status: 'pending',
            reason: 'Seller resubmitted onboarding details',
            changed_by_user_id: userId,
            at: new Date().toISOString(),
          });
        }
        seller = updated;
      }
    }

    const existingShops = await this.repos.shops.findWhere((s) => s.seller_id === seller.id);
    if (existingShops.length === 0) {
      await this.repos.shops.create({
        seller_id: seller.id,
        name: input.shop_name,
        city: input.city,
        address: input.address,
        logo_url: input.logo_url ?? null,
        active: seller.status === 'approved',
      });
    }

    if (input.account_ref || input.upi_id) {
      const existingBanks = await this.repos.bank_accounts.findWhere(
        (b) => b.seller_id === seller.id,
      );
      if (existingBanks[0]) {
        await this.repos.bank_accounts.update(existingBanks[0].id, {
          account_ref: input.account_ref ?? existingBanks[0].account_ref,
          upi_id: input.upi_id ?? existingBanks[0].upi_id,
        });
      } else {
        await this.repos.bank_accounts.create({
          seller_id: seller.id,
          account_ref: input.account_ref ?? '',
          upi_id: input.upi_id ?? '',
        });
      }
    }

    return this.buildOverview(seller);
  }

  async addShop(userId: number, input: CreateShopDto): Promise<Shop> {
    const seller = await this.getSellerByUserId(userId);
    if (!seller) {
      throw new NotFoundError('Seller profile not found. Complete onboarding first.');
    }
    return this.repos.shops.create({
      seller_id: seller.id,
      name: input.name,
      city: input.city,
      address: input.address,
      logo_url: input.logo_url ?? null,
      active: seller.status === 'approved',
    });
  }

  async getMySellerOverview(userId: number): Promise<SellerOverview> {
    const seller = await this.getSellerByUserId(userId);
    if (!seller) {
      throw new NotFoundError('Seller profile not found');
    }
    return this.buildOverview(seller);
  }

  async getMyStatusHistory(userId: number): Promise<SellerStatusHistoryEntry[]> {
    const seller = await this.getSellerByUserId(userId);
    if (!seller) {
      throw new NotFoundError('Seller profile not found');
    }
    return this.getStatusHistory(seller.id);
  }

  async getStatusHistory(sellerId: number): Promise<SellerStatusHistoryEntry[]> {
    const seller = await this.repos.sellers.findById(sellerId);
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }
    const entries = this.statusHistory.get(sellerId) ?? [];
    if (entries.length === 0) {
      return [
        {
          seller_id: seller.id,
          from_status: null,
          to_status: seller.status,
          reason: null,
          changed_by_user_id: seller.user_id,
          at: seller.created_at,
        },
      ];
    }
    return entries.map((e) => ({ ...e }));
  }

  async listSellersForAdmin(statusFilter?: ApprovalStatus): Promise<SellerOverview[]> {
    const sellers = statusFilter
      ? await this.repos.sellers.findWhere((s) => s.status === statusFilter)
      : await this.repos.sellers.findAll();
    return Promise.all(sellers.map((seller) => this.buildOverview(seller)));
  }

  async approveSeller(sellerId: number, adminUserId: number): Promise<SellerOverview> {
    return this.transitionSellerStatus({
      sellerId,
      targetStatus: 'approved',
      adminUserId,
      reason: null,
      auditAction: 'seller_approved',
    });
  }

  async rejectSeller(
    sellerId: number,
    adminUserId: number,
    reason: string,
  ): Promise<SellerOverview> {
    return this.transitionSellerStatus({
      sellerId,
      targetStatus: 'rejected',
      adminUserId,
      reason,
      auditAction: 'seller_rejected',
    });
  }

  async suspendSeller(
    sellerId: number,
    adminUserId: number,
    reason: string,
  ): Promise<SellerOverview> {
    return this.transitionSellerStatus({
      sellerId,
      targetStatus: 'suspended',
      adminUserId,
      reason,
      auditAction: 'seller_suspended',
    });
  }

  /**
   * Reusable cross-module guard for catalogue/product listing (04_Database_Design.md §10 rule 1).
   */
  async assertCanListProducts(userId: number, shopId: number): Promise<Shop> {
    const seller = await this.getSellerByUserId(userId);
    if (!seller) {
      throw new ForbiddenError('Seller profile required to list products');
    }
    if (seller.status !== 'approved') {
      throw new ForbiddenError(
        `Seller account must be approved before listing products (current status: ${seller.status})`,
      );
    }
    const shop = await this.repos.shops.findById(shopId);
    if (!shop || shop.seller_id !== seller.id) {
      throw new NotFoundError('Shop not found');
    }
    if (!shop.active) {
      throw new ForbiddenError('Shop is not active for product listings');
    }
    return shop;
  }

  /**
   * Reusable public visibility predicate (04_Database_Design.md §10 rule 1).
   */
  async isShopPubliclyVisible(shopId: number): Promise<boolean> {
    const shop = await this.repos.shops.findById(shopId);
    if (!shop || !shop.active) {
      return false;
    }
    const seller = await this.repos.sellers.findById(shop.seller_id);
    return seller?.status === 'approved';
  }

  /**
   * Filters active products to only those belonging to approved sellers and active shops
   * using 3 batched queries instead of 2N+1 per-product round trips.
   */
  async listPubliclyVisibleProducts(): Promise<Product[]> {
    const [activeProducts, activeShops, approvedSellers] = await Promise.all([
      this.repos.products.findWhere((p) => p.status === 'active'),
      this.repos.shops.findWhere((s) => s.active),
      this.repos.sellers.findWhere((s) => s.status === 'approved'),
    ]);
    const approvedSellerIds = new Set(approvedSellers.map((s) => s.id));
    const visibleShopIds = new Set(
      activeShops.filter((s) => approvedSellerIds.has(s.seller_id)).map((s) => s.id),
    );
    return activeProducts.filter((product) => visibleShopIds.has(product.shop_id));
  }

  /**
   * Resolves verified shop + seller + commission rate for checkout order placement (02_Technical_Specification.md §2.3).
   */
  async getShopSellerInfo(shopId: number): Promise<ShopSellerInfo> {
    const shop = await this.repos.shops.findById(shopId);
    if (!shop || !shop.active) {
      throw new ConflictError('Shop is currently unavailable for ordering');
    }
    const seller = await this.repos.sellers.findById(shop.seller_id);
    if (!seller || seller.status !== 'approved') {
      throw new ConflictError('Seller is currently unavailable for ordering');
    }
    return {
      shop_id: shop.id,
      shop_name: shop.name,
      seller_id: seller.id,
      seller_user_id: seller.user_id,
      commission_percent: seller.commission_percent,
      is_platform_owned: Boolean(shop.is_platform_owned),
    };
  }

  /**
   * Hydrates shop names concurrently for placed order views without cross-module repository reads.
   */
  async getShopSummariesByIds(
    shopIds: number[],
  ): Promise<Map<number, { shop_id: number; shop_name: string }>> {
    const map = new Map<number, { shop_id: number; shop_name: string }>();
    const uniqueIds = Array.from(new Set(shopIds));
    const shops = await Promise.all(uniqueIds.map((shopId) => this.repos.shops.findById(shopId)));
    for (const shop of shops) {
      if (shop) {
        map.set(shop.id, { shop_id: shop.id, shop_name: shop.name });
      }
    }
    return map;
  }

  async listApprovedDirectory(filters?: {
    q?: string;
    city?: string;
  }): Promise<import('../schema/seller.schema.ts').PublicSellerDirectoryItem[]> {
    const [approvedSellers, activeShops, activeProducts] = await Promise.all([
      this.repos.sellers.findWhere((s) => s.status === 'approved'),
      this.repos.shops.findWhere((sh) => sh.active),
      this.repos.products.findWhere((p) => p.status === 'active'),
    ]);

    const productCountByShop = new Map<number, number>();
    for (const product of activeProducts) {
      productCountByShop.set(product.shop_id, (productCountByShop.get(product.shop_id) ?? 0) + 1);
    }

    const q = filters?.q?.trim().toLowerCase() ?? '';
    const city = filters?.city?.trim().toLowerCase() ?? '';

    const items: import('../schema/seller.schema.ts').PublicSellerDirectoryItem[] = [];
    for (const seller of approvedSellers) {
      const sellerShops = activeShops
        .filter((sh) => sh.seller_id === seller.id)
        .filter((sh) => {
          if (city && !sh.city.toLowerCase().includes(city)) {
            return false;
          }
          if (q) {
            const haystack =
              `${seller.legal_name} ${sh.name} ${sh.city} ${sh.address}`.toLowerCase();
            if (!haystack.includes(q)) {
              return false;
            }
          }
          return true;
        })
        .map((sh) => ({
          id: sh.id,
          name: sh.name,
          city: sh.city,
          address: sh.address,
          logo_url: sh.logo_url,
          active_product_count: productCountByShop.get(sh.id) ?? 0,
        }));

      if (sellerShops.length > 0) {
        items.push({
          seller_id: seller.id,
          legal_name: seller.legal_name,
          shops: sellerShops,
        });
      }
    }
    return items;
  }
}
