import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Modal, type NavItem } from '../../../shared/ui/index.ts';
import { AccountApp } from '../../account/components/AccountApp.tsx';
import type { AccountTab } from '../../account/components/AccountDashboard.tsx';
import type { AuthMode, AuthRoleTab } from '../../account/components/AuthPages.tsx';
import {
  AdminWorkspace,
  type AdminWorkspaceSection,
} from '../../admin/components/AdminWorkspace.tsx';
import { TailorDashboardView } from '../../dashboard/components/TailorDashboardPage.tsx';
import {
  SellerWorkspace,
  type SellerWorkspaceSection,
} from '../../dashboard/components/SellerWorkspace.tsx';
import type { TailorDashboardView as TailorDashboardData } from '../../dashboard/schema/dashboard.schema.ts';
import type { PublicSellerDirectoryItem } from '../../sellers/schema/seller.schema.ts';
import {
  AccountApiClient,
  AccountApiError,
  SessionExpiredError,
} from '../../account/services/accountApi.ts';
import {
  clearSession,
  loadSession,
  type StoredSession,
} from '../../account/services/sessionStore.ts';
import { CartPageView, EMPTY_CART_VIEW } from '../../cart/components/CartPage.tsx';
import type { CartView } from '../../cart/schema/cart.schema.ts';
import type { PublicProductDetail } from '../../catalogue/schema/product.schema.ts';
import type { SearchPaginationMeta } from '../../catalogue/schema/search.schema.ts';
import type { PaymentMethod } from '../../../shared/index.ts';
import type { Address, MeasurementProfile } from '../../../shared/repository/entities.ts';
import type { OfferEvaluationResult } from '../../offers/schema/offer.schema.ts';
import type { OrderPlacementResult, OrderPreviewResult } from '../../orders/schema/order.schema.ts';
import type {
  HandlePaymentCallbackResult,
  InitiatePaymentResult,
} from '../../payments/schema/payment.schema.ts';
import type { PriceCalculationResult } from '../../pricing/schema/pricing.schema.ts';
import { StitchRequestPageView } from '../../stitching/components/StitchRequestPage.tsx';
import { TailorQuotesPageView } from '../../stitching/components/TailorQuotesPage.tsx';
import type {
  CreateQuotationDto,
  FabricSource,
  StitchRequestView,
} from '../../stitching/schema/stitching.schema.ts';
import type { TailorProfileView } from '../../tailors/service/tailor.service.ts';
import { WishlistPageView } from '../../wishlist/components/WishlistPage.tsx';
import type { WishlistItemView } from '../../wishlist/schema/wishlist.schema.ts';
import type { HomePayload, HomeProductCard } from '../schema/home.schema.ts';
import { EMPTY_HOME_DATA, HomePageView } from './HomePage.tsx';
import {
  type ListingCategoryOption,
  type ListingFilterState,
  ProductListingView,
} from './ProductListingPage.tsx';
import { ProductDetailView } from './ProductDetailPage.tsx';
import { CategoriesPageView } from './CategoriesPage.tsx';
import { FindTailorsPageView } from './FindTailorsPage.tsx';
import { AiChatbotWidget } from '../../ai/components/AiChatbotWidget.tsx';
import {
  CommerceWebMcpAbortError,
  type CommerceWebMcpRegistration,
  defineCommerceSeoConfig,
  registerCommerceWebMcp,
} from '../../ai/webmcp/index.ts';

type ActiveRoute =
  | { view: 'home' }
  | { view: 'categories' }
  | { view: 'tailors' }
  | { view: 'listing' }
  | { view: 'detail'; productId: number }
  | { view: 'wishlist' }
  | { view: 'cart' }
  | { view: 'studio' }
  | { view: 'tailor' }
  | { view: 'tailor-dashboard' }
  | { view: 'seller'; section: SellerWorkspaceSection }
  | { view: 'admin'; section: AdminWorkspaceSection }
  | { view: 'account'; authMode: AuthMode; tab: AccountTab; roleTab?: AuthRoleTab };

const GUEST_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'categories', label: 'Categories', href: '#categories' },
  { id: 'studio', label: 'Customised Dresses', href: '#studio' },
  { id: 'products', label: 'New Arrivals', href: '#products' },
  { id: 'tailors', label: 'Find Tailors', href: '#tailors' },
  { id: 'seller-dashboard', label: 'Seller', href: '#seller' },
  { id: 'wishlist', label: 'Wishlist', href: '#wishlist' },
];

const CUSTOMER_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'categories', label: 'Categories', href: '#categories' },
  { id: 'studio', label: 'Customised Dresses', href: '#studio' },
  { id: 'products', label: 'New Arrivals', href: '#products' },
  { id: 'tailors', label: 'Find Tailors', href: '#tailors' },
  { id: 'account-orders', label: 'My Orders', href: '#account/orders' },
  { id: 'wishlist', label: 'Wishlist', href: '#wishlist' },
];

const SELLER_NAV_ITEMS: NavItem[] = [
  { id: 'seller-dashboard', label: 'Dashboard', href: '#seller' },
  { id: 'seller-shop', label: 'Manage Shop', href: '#seller/shop' },
  { id: 'seller-upload', label: 'Upload Products', href: '#seller/upload' },
  { id: 'seller-profile', label: 'Seller Profile', href: '#seller/profile' },
];

const TAILOR_NAV_ITEMS: NavItem[] = [
  { id: 'tailor-dashboard', label: 'Dashboard', href: '#tailor-dashboard' },
  { id: 'tailor', label: 'Requests', href: '#tailor' },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { id: 'admin', label: 'Dashboard', href: '#admin' },
  { id: 'admin-customers', label: 'Customers', href: '#admin/customers' },
  { id: 'admin-sellers', label: 'Sellers', href: '#admin/sellers' },
  { id: 'admin-products', label: 'Products', href: '#admin/products' },
  { id: 'admin-orders', label: 'Orders', href: '#admin/orders' },
  { id: 'admin-commissions', label: 'Commissions', href: '#admin/commissions' },
];

const INITIAL_FILTERS: ListingFilterState = {
  q: '',
  categoryId: null,
  minPriceRupees: '',
  maxPriceRupees: '',
  size: '',
  colour: '',
  stitchingOnly: false,
  sort: 'newest',
  page: 1,
};

const EMPTY_META: SearchPaginationMeta = {
  page: 1,
  limit: 12,
  total: 0,
  totalPages: 0,
  hasNext: false,
  hasPrev: false,
};

interface SearchApiItem {
  id: number;
  shop_id: number;
  category_id: number;
  title: string;
  description: string;
  price_paise: number;
  mrp_paise: number;
  stitching_available: boolean;
  created_at: string;
  variants: Array<{ stock: number }>;
  images: Array<{ url: string; position: number }>;
}

function parseHashRoute(hash: string): ActiveRoute {
  const detailMatch = /^#products\/(\d+)$/.exec(hash);
  if (detailMatch) {
    return { view: 'detail', productId: Number(detailMatch[1]) };
  }
  if (hash === '#tailors') {
    return { view: 'tailors' };
  }
  if (hash === '#categories') {
    return { view: 'categories' };
  }
  if (hash === '#seller' || hash === '#seller/dashboard') {
    return { view: 'seller', section: 'dashboard' };
  }
  if (hash === '#seller/shop') {
    return { view: 'seller', section: 'shop' };
  }
  if (hash === '#seller/upload') {
    return { view: 'seller', section: 'upload' };
  }
  if (hash === '#seller/profile') {
    return { view: 'seller', section: 'profile' };
  }
  if (hash === '#tailor-dashboard') {
    return { view: 'tailor-dashboard' };
  }
  if (hash === '#admin' || hash === '#admin/dashboard') {
    return { view: 'admin', section: 'dashboard' };
  }
  if (hash === '#admin/customers') {
    return { view: 'admin', section: 'customers' };
  }
  if (hash === '#admin/sellers') {
    return { view: 'admin', section: 'sellers' };
  }
  if (hash === '#admin/products') {
    return { view: 'admin', section: 'products' };
  }
  if (hash === '#admin/orders') {
    return { view: 'admin', section: 'orders' };
  }
  if (hash === '#admin/commissions') {
    return { view: 'admin', section: 'commissions' };
  }
  if (
    hash === '#products' ||
    hash === '#collections' ||
    hash === '#new' ||
    hash === '#new-arrivals'
  ) {
    return { view: 'listing' };
  }
  if (hash === '#wishlist') {
    return { view: 'wishlist' };
  }
  if (hash === '#cart') {
    return { view: 'cart' };
  }
  if (hash === '#studio') {
    return { view: 'studio' };
  }
  if (hash === '#tailor') {
    return { view: 'tailor' };
  }
  if (hash === '#account/seller-signup') {
    return { view: 'account', authMode: 'register', tab: 'profile', roleTab: 'seller' };
  }
  if (hash === '#account/register') {
    return { view: 'account', authMode: 'register', tab: 'profile' };
  }
  if (hash === '#account/otp') {
    return { view: 'account', authMode: 'otp', tab: 'profile' };
  }
  if (hash === '#account/login') {
    return { view: 'account', authMode: 'login', tab: 'profile' };
  }
  if (hash === '#account/addresses') {
    return { view: 'account', authMode: 'login', tab: 'addresses' };
  }
  if (hash === '#account/measurements') {
    return { view: 'account', authMode: 'login', tab: 'measurements' };
  }
  if (hash === '#account/orders') {
    return { view: 'account', authMode: 'login', tab: 'orders' };
  }
  if (hash === '#account' || hash === '#account/profile') {
    return { view: 'account', authMode: 'login', tab: 'profile' };
  }
  return { view: 'home' };
}

function toPaiseString(rupeesRaw: string): string | null {
  const trimmed = rupeesRaw.trim();
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return String(Math.round(value * 100));
}

function generateCheckoutKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function StorefrontApp() {
  const [route, setRoute] = useState<ActiveRoute>(() =>
    typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : { view: 'home' },
  );
  const [homeData, setHomeData] = useState<HomePayload>(EMPTY_HOME_DATA);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [categories, setCategories] = useState<ListingCategoryOption[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [colours, setColours] = useState<string[]>([]);

  const [filters, setFilters] = useState<ListingFilterState>(INITIAL_FILTERS);
  const [appliedQuery, setAppliedQuery] = useState('');
  const [listingProducts, setListingProducts] = useState<HomeProductCard[]>([]);
  const [listingMeta, setListingMeta] = useState<SearchPaginationMeta>(EMPTY_META);
  const [listingLoading, setListingLoading] = useState(false);
  const [listingError, setListingError] = useState<string | null>(null);

  const [detailProduct, setDetailProduct] = useState<PublicProductDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [detailColour, setDetailColour] = useState<string | null>(null);
  const [detailSize, setDetailSize] = useState<string | null>(null);

  const [wishlistItems, setWishlistItems] = useState<WishlistItemView[]>([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [wishlistBusyId, setWishlistBusyId] = useState<number | null>(null);
  const [cartView, setCartView] = useState<CartView>(EMPTY_CART_VIEW);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [cartBusyVariantId, setCartBusyVariantId] = useState<number | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [offerEvaluation, setOfferEvaluation] = useState<OfferEvaluationResult | null>(null);
  const [priceBreakdown, setPriceBreakdown] = useState<PriceCalculationResult | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioStatus, setStudioStatus] = useState<string | null>(null);
  const [studioUploading, setStudioUploading] = useState(false);
  const [studioSubmitting, setStudioSubmitting] = useState(false);
  const [studioDesignUrls, setStudioDesignUrls] = useState<string[]>([]);
  const [studioMeasurements, setStudioMeasurements] = useState<MeasurementProfile[]>([]);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<number | null>(null);
  const [fabricSource, setFabricSource] = useState<FabricSource>('customer');
  const [approvedTailors, setApprovedTailors] = useState<TailorProfileView[]>([]);
  const [selectedTailorId, setSelectedTailorId] = useState<number | null>(null);
  const [stitchRequests, setStitchRequests] = useState<StitchRequestView[]>([]);
  const [busyQuotationId, setBusyQuotationId] = useState<number | null>(null);
  const [tailorRequests, setTailorRequests] = useState<StitchRequestView[]>([]);
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailorBusyRequestId, setTailorBusyRequestId] = useState<number | null>(null);
  const [tailorExpiringBusy, setTailorExpiringBusy] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [tailorStatus, setTailorStatus] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutAddresses, setCheckoutAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [acceptedStitchRequests, setAcceptedStitchRequests] = useState<StitchRequestView[]>([]);
  const [selectedStitchRequestIds, setSelectedStitchRequestIds] = useState<number[]>([]);
  const [orderPreview, setOrderPreview] = useState<OrderPreviewResult | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [placedOrdersResult, setPlacedOrdersResult] = useState<OrderPlacementResult | null>(null);
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState<string | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('upi');
  const [upiHandle, setUpiHandle] = useState('');
  const [activePaymentSession, setActivePaymentSession] = useState<InitiatePaymentResult | null>(
    null,
  );
  const [paymentSettlement, setPaymentSettlement] = useState<HandlePaymentCallbackResult | null>(
    null,
  );
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [stitchModalProduct, setStitchModalProduct] = useState<PublicProductDetail | null>(null);
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [sellerDirectory, setSellerDirectory] = useState<PublicSellerDirectoryItem[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [tailorDashboard, setTailorDashboard] = useState<TailorDashboardData | null>(null);
  const [tailorDashboardLoading, setTailorDashboardLoading] = useState(false);
  const [tailorDashboardError, setTailorDashboardError] = useState<string | null>(null);

  const activeNavItems = useMemo(() => {
    const role = session?.user.role;
    if (role === 'admin') return ADMIN_NAV_ITEMS;
    if (role === 'seller') return SELLER_NAV_ITEMS;
    if (role === 'tailor') return TAILOR_NAV_ITEMS;
    if (role === 'customer') return CUSTOMER_NAV_ITEMS;
    return GUEST_NAV_ITEMS;
  }, [session?.user.role]);

  const cartCount = cartView.item_count;
  const wishlistIds = useMemo(() => wishlistItems.map((item) => item.product_id), [wishlistItems]);

  const handleSessionExpired = useCallback(() => {
    clearSession();
    setSession(null);
    setWishlistItems([]);
    setCartView(EMPTY_CART_VIEW);
    setCouponInput('');
    setAppliedCouponCode('');
    setOfferEvaluation(null);
    setPriceBreakdown(null);
    setOfferError(null);
    setCheckoutOpen(false);
    setCheckoutAddresses([]);
    setSelectedAddressId(null);
    setAcceptedStitchRequests([]);
    setSelectedStitchRequestIds([]);
    setOrderPreview(null);
    setCheckoutError(null);
    setPlacedOrdersResult(null);
    setCheckoutIdempotencyKey(null);
    setNotice('Your session expired. Please sign in again.');
    window.location.hash = '#account/login';
    setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
  }, []);

  const customerApi = useMemo(
    () =>
      new AccountApiClient({
        onSessionUpdate: (next) => setSession(next),
        onSessionExpired: handleSessionExpired,
      }),
    [handleSessionExpired],
  );

  // Verify any hydrated session against the backend on startup so stale sessions after a restart clear cleanly.
  const initialSessionCheckedRef = useRef(false);
  useEffect(() => {
    if (initialSessionCheckedRef.current) {
      return;
    }
    initialSessionCheckedRef.current = true;
    const hydrated = loadSession();
    if (!hydrated) {
      return;
    }
    customerApi
      .getCurrentUser(hydrated)
      .then((res) => {
        setSession((prev) => (prev ? { ...prev, user: res.user } : prev));
      })
      .catch(() => {
        clearSession();
        setSession(null);
      });
  }, [customerApi]);

  const refreshWishlist = useCallback(
    async (activeSession: StoredSession | null) => {
      if (!activeSession) {
        setWishlistItems([]);
        setWishlistError(null);
        return;
      }
      setWishlistLoading(true);
      setWishlistError(null);
      try {
        const items = await customerApi.listWishlist(activeSession);
        setWishlistItems(items);
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setWishlistError(err instanceof Error ? err.message : 'Unable to load wishlist.');
      } finally {
        setWishlistLoading(false);
      }
    },
    [customerApi],
  );

  const refreshCart = useCallback(
    async (activeSession: StoredSession | null) => {
      if (!activeSession) {
        setCartView(EMPTY_CART_VIEW);
        setCartError(null);
        return;
      }
      setCartLoading(true);
      setCartError(null);
      try {
        const cart = await customerApi.getCart(activeSession);
        setCartView(cart);
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setCartError(err instanceof Error ? err.message : 'Unable to load shopping bag.');
      } finally {
        setCartLoading(false);
      }
    },
    [customerApi],
  );

  const refreshCheckoutData = useCallback(
    async (activeSession: StoredSession | null) => {
      if (!activeSession || activeSession.user.role !== 'customer') {
        setCheckoutAddresses([]);
        setAcceptedStitchRequests([]);
        return;
      }
      try {
        const [addrList, stitchList] = await Promise.all([
          customerApi.listAddresses(activeSession),
          customerApi.listStitchRequests(activeSession),
        ]);
        setCheckoutAddresses(addrList);
        const defaultAddr = addrList.find((a) => a.is_default) ?? addrList[0] ?? null;
        setSelectedAddressId((prev) =>
          prev !== null && addrList.some((a) => a.id === prev) ? prev : (defaultAddr?.id ?? null),
        );
        const readyAccepted = stitchList.filter(
          (entry) =>
            entry.stitch_request.status === 'ACCEPTED' && entry.stitch_request.order_id == null,
        );
        setAcceptedStitchRequests(readyAccepted);
        setSelectedStitchRequestIds((prev) =>
          prev.filter((id) => readyAccepted.some((entry) => entry.stitch_request.id === id)),
        );
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setCheckoutError(err instanceof Error ? err.message : 'Unable to load checkout details.');
      }
    },
    [customerApi],
  );

  const refreshOrderPreview = useCallback(
    async (
      activeSession: StoredSession | null,
      stitchIds: number[],
      couponCode: string,
      addressId: number | null,
    ): Promise<OrderPreviewResult | null> => {
      if (!activeSession || activeSession.user.role !== 'customer') {
        setOrderPreview(null);
        return null;
      }
      const includeCart = cartView.items.length > 0 && cartView.can_checkout;
      if (!includeCart && stitchIds.length === 0) {
        setOrderPreview(null);
        return null;
      }
      try {
        const preview = await customerApi.previewOrder(activeSession, {
          ...(addressId !== null ? { address_id: addressId } : {}),
          ...(couponCode.trim() ? { coupon_code: couponCode.trim() } : {}),
          include_cart: includeCart,
          ...(stitchIds.length > 0 ? { stitch_request_ids: stitchIds } : {}),
        });
        setOrderPreview(preview);
        return preview;
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return null;
        }
        setCheckoutError(
          err instanceof Error ? err.message : 'Unable to prepare checkout split summary.',
        );
        return null;
      }
    },
    [cartView.can_checkout, cartView.items.length, customerApi],
  );

  useEffect(() => {
    if (!session || session.user.role !== 'customer') {
      setWishlistItems([]);
      setWishlistError(null);
      setCartView(EMPTY_CART_VIEW);
      setCartError(null);
      setCouponInput('');
      setAppliedCouponCode('');
      setOfferEvaluation(null);
      setPriceBreakdown(null);
      setOfferError(null);
      setCheckoutOpen(false);
      setCheckoutAddresses([]);
      setSelectedAddressId(null);
      setAcceptedStitchRequests([]);
      setSelectedStitchRequestIds([]);
      setOrderPreview(null);
      setCheckoutError(null);
      setPlacedOrdersResult(null);
      setCheckoutIdempotencyKey(null);
      setSelectedPaymentMethod('upi');
      setUpiHandle('');
      setActivePaymentSession(null);
      setPaymentSettlement(null);
      setPaymentError(null);
      return;
    }
    void refreshWishlist(session);
    void refreshCart(session);
  }, [session?.accessToken, session?.user.role, refreshWishlist, refreshCart]);

  const refreshStudio = useCallback(
    async (activeSession: StoredSession | null) => {
      setStudioLoading(true);
      setStudioError(null);
      try {
        const tailorsList = await customerApi.listApprovedTailors();
        setApprovedTailors(tailorsList);
        if (tailorsList.length > 0 && selectedTailorId === null) {
          setSelectedTailorId(tailorsList[0].tailor.id);
        }
        if (!activeSession || activeSession.user.role !== 'customer') {
          setStudioMeasurements([]);
          setStitchRequests([]);
          return;
        }
        const [profilesList, requestsList] = await Promise.all([
          customerApi.listMeasurementProfiles(activeSession),
          customerApi.listStitchRequests(activeSession),
        ]);
        setStudioMeasurements(profilesList);
        setStitchRequests(requestsList);
        if (profilesList.length > 0 && selectedMeasurementId === null) {
          setSelectedMeasurementId(profilesList[0].id);
        }
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setStudioError(
          err instanceof Error ? err.message : 'Unable to load custom stitching studio.',
        );
      } finally {
        setStudioLoading(false);
      }
    },
    [customerApi, selectedMeasurementId, selectedTailorId],
  );

  const refreshTailorWorkbench = useCallback(
    async (activeSession: StoredSession | null) => {
      if (!activeSession || activeSession.user.role !== 'tailor') {
        setTailorRequests([]);
        setTailorError(null);
        return;
      }
      setTailorLoading(true);
      setTailorError(null);
      try {
        const list = await customerApi.listTailorStitchRequests(activeSession);
        setTailorRequests(list);
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setTailorError(
          err instanceof Error ? err.message : 'Unable to load assigned stitching requests.',
        );
      } finally {
        setTailorLoading(false);
      }
    },
    [customerApi],
  );

  const refreshTailorDashboard = useCallback(
    async (activeSession: StoredSession | null) => {
      if (!activeSession || activeSession.user.role !== 'tailor') {
        setTailorDashboard(null);
        return;
      }
      setTailorDashboardLoading(true);
      setTailorDashboardError(null);
      try {
        const res = await customerApi.getTailorDashboard(activeSession);
        setTailorDashboard(res);
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) return;
        setTailorDashboardError(
          err instanceof Error ? err.message : 'Unable to load tailor dashboard.',
        );
      } finally {
        setTailorDashboardLoading(false);
      }
    },
    [customerApi],
  );

  useEffect(() => {
    setDirectoryLoading(true);
    setDirectoryError(null);
    Promise.all([
      customerApi.listApprovedTailors().catch(() => []),
      customerApi.listSellerDirectory().catch(() => []),
    ])
      .then(([tailorsRes, sellersRes]) => {
        setApprovedTailors(tailorsRes);
        setSellerDirectory(sellersRes);
      })
      .catch((err: unknown) => {
        setDirectoryError(err instanceof Error ? err.message : 'Unable to load directory.');
      })
      .finally(() => {
        setDirectoryLoading(false);
      });
  }, [customerApi]);

  useEffect(() => {
    if (route.view === 'wishlist' && session?.user.role === 'customer') {
      void refreshWishlist(session);
    }
    if (route.view === 'cart' && session?.user.role === 'customer') {
      void refreshCart(session);
      void refreshCheckoutData(session);
    }
    if (route.view === 'studio') {
      void refreshStudio(session);
    }
    if (route.view === 'tailor') {
      void refreshTailorWorkbench(session);
    }
    if (route.view === 'tailor-dashboard') {
      void refreshTailorDashboard(session);
    }
  }, [
    route.view,
    session?.accessToken,
    session?.user.role,
    refreshWishlist,
    refreshCart,
    refreshCheckoutData,
    refreshStudio,
    refreshTailorWorkbench,
    refreshTailorDashboard,
  ]);

  useEffect(() => {
    if (route.view !== 'cart' || !checkoutOpen || !session || session.user.role !== 'customer') {
      return;
    }
    void refreshOrderPreview(
      session,
      selectedStitchRequestIds,
      appliedCouponCode,
      selectedAddressId,
    );
  }, [
    route.view,
    checkoutOpen,
    session,
    selectedStitchRequestIds,
    appliedCouponCode,
    selectedAddressId,
    refreshOrderPreview,
  ]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch('/api/v1/home', { signal: controller.signal }),
      fetch('/api/v1/categories/flat', { signal: controller.signal }),
      fetch('/api/v1/catalogue/attributes', { signal: controller.signal }),
    ])
      .then(async ([homeRes, catRes, attrRes]) => {
        if (!homeRes.ok) {
          throw new Error('Failed to load storefront');
        }
        const homePayload = (await homeRes.json()) as { data: HomePayload };
        setHomeData(homePayload.data);
        setHomeError(null);

        if (catRes.ok) {
          const catPayload = (await catRes.json()) as { data: ListingCategoryOption[] };
          setCategories(catPayload.data);
        }
        if (attrRes.ok) {
          const attrPayload = (await attrRes.json()) as {
            data: { sizes: string[]; colours: string[] };
          };
          setSizes(attrPayload.data.sizes);
          setColours(attrPayload.data.colours);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setHomeError('Unable to load the storefront right now. Please refresh and try again.');
      })
      .finally(() => {
        setHomeLoading(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (route.view !== 'listing') {
      return;
    }
    const controller = new AbortController();
    setListingLoading(true);
    setListingError(null);

    const params = new URLSearchParams();
    if (appliedQuery) {
      params.set('q', appliedQuery);
    }
    if (filters.categoryId !== null) {
      params.set('category_id', String(filters.categoryId));
    }
    const minPaise = toPaiseString(filters.minPriceRupees);
    const maxPaise = toPaiseString(filters.maxPriceRupees);
    if (minPaise !== null) {
      params.set('min_price_paise', minPaise);
    }
    if (maxPaise !== null) {
      params.set('max_price_paise', maxPaise);
    }
    if (filters.size) {
      params.set('size', filters.size);
    }
    if (filters.colour) {
      params.set('colour', filters.colour);
    }
    if (filters.stitchingOnly) {
      params.set('stitching_available', 'true');
    }
    params.set('sort', filters.sort);
    params.set('page', String(filters.page));
    params.set('limit', '12');

    fetch(`/api/v1/products/search?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json()) as {
          data?: SearchApiItem[];
          meta?: SearchPaginationMeta;
          error?: { message?: string };
        };
        if (!res.ok || !body.data) {
          throw new Error(body.error?.message ?? 'Unable to load products.');
        }

        const shopLookup = new Map<number, string>();
        const knownById = new Map<number, HomeProductCard>();
        for (const item of [...homeData.featured, ...homeData.new_arrivals]) {
          shopLookup.set(item.shop_id, item.shop_name);
          knownById.set(item.id, item);
        }
        const categoryLookup = new Map(categories.map((c) => [c.id, c.name]));

        const mapped: HomeProductCard[] = body.data.map((item) => {
          const sortedImages = [...item.images].sort((a, b) => a.position - b.position);
          const known = knownById.get(item.id);
          return {
            id: item.id,
            shop_id: item.shop_id,
            shop_name: shopLookup.get(item.shop_id) ?? 'Approved Boutique',
            category_id: item.category_id,
            category_name: categoryLookup.get(item.category_id) ?? 'Collection',
            title: item.title,
            description: item.description,
            price_paise: item.price_paise,
            mrp_paise: item.mrp_paise,
            stitching_available: item.stitching_available,
            primary_image_url: sortedImages[0]?.url ?? null,
            rating_avg: known?.rating_avg ?? null,
            rating_count: known?.rating_count ?? 0,
            in_stock: item.variants.some((v) => v.stock > 0),
            created_at: item.created_at,
          };
        });

        setListingProducts(mapped);
        setListingMeta(body.meta ?? EMPTY_META);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setListingError(err instanceof Error ? err.message : 'Unable to load products.');
      })
      .finally(() => {
        setListingLoading(false);
      });

    return () => controller.abort();
  }, [
    route.view,
    appliedQuery,
    filters.categoryId,
    filters.minPriceRupees,
    filters.maxPriceRupees,
    filters.size,
    filters.colour,
    filters.stitchingOnly,
    filters.sort,
    filters.page,
    homeData.featured,
    homeData.new_arrivals,
    categories,
  ]);

  useEffect(() => {
    if (route.view !== 'detail') {
      return;
    }
    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);
    setDetailImageIndex(0);
    setDetailColour(null);
    setDetailSize(null);

    fetch(`/api/v1/products/${route.productId}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json()) as {
          data?: PublicProductDetail;
          error?: { message?: string };
        };
        if (!res.ok || !body.data) {
          throw new Error(body.error?.message ?? 'Product not found.');
        }
        setDetailProduct(body.data);
        const firstInStock = body.data.variants.find((v) => v.stock > 0) ?? body.data.variants[0];
        if (firstInStock) {
          setDetailColour(firstInStock.colour);
          setDetailSize(firstInStock.size);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setDetailProduct(null);
        setDetailError(err instanceof Error ? err.message : 'Product not found.');
      })
      .finally(() => {
        setDetailLoading(false);
      });

    return () => controller.abort();
  }, [route]);

  const handleGlobalLogout = useCallback(() => {
    void customerApi.logout(session).finally(() => {
      clearSession();
      setSession(null);
      setNotice('You have been signed out.');
      window.location.hash = '#account/login';
      setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
    });
  }, [customerApi, session]);

  const navigateTo = useCallback(
    (id: string) => {
      if (id === 'tailors') {
        window.location.hash = '#tailors';
        setRoute({ view: 'tailors' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'seller-signup') {
        window.location.hash = '#account/seller-signup';
        setRoute({ view: 'account', authMode: 'register', tab: 'profile', roleTab: 'seller' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'seller-dashboard') {
        window.location.hash = '#seller';
        setRoute({ view: 'seller', section: 'dashboard' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'seller-shop') {
        window.location.hash = '#seller/shop';
        setRoute({ view: 'seller', section: 'shop' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'seller-upload') {
        window.location.hash = '#seller/upload';
        setRoute({ view: 'seller', section: 'upload' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'seller-profile') {
        window.location.hash = '#seller/profile';
        setRoute({ view: 'seller', section: 'profile' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'tailor-dashboard') {
        window.location.hash = '#tailor-dashboard';
        setRoute({ view: 'tailor-dashboard' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin') {
        window.location.hash = '#admin';
        setRoute({ view: 'admin', section: 'dashboard' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin-customers') {
        window.location.hash = '#admin/customers';
        setRoute({ view: 'admin', section: 'customers' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin-sellers') {
        window.location.hash = '#admin/sellers';
        setRoute({ view: 'admin', section: 'sellers' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin-products') {
        window.location.hash = '#admin/products';
        setRoute({ view: 'admin', section: 'products' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin-orders') {
        window.location.hash = '#admin/orders';
        setRoute({ view: 'admin', section: 'orders' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'admin-commissions') {
        window.location.hash = '#admin/commissions';
        setRoute({ view: 'admin', section: 'commissions' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'account') {
        const nextHash = session ? '#account/profile' : '#account/login';
        window.location.hash = nextHash;
        setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'wishlist') {
        window.location.hash = '#wishlist';
        setRoute({ view: 'wishlist' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'cart') {
        window.location.hash = '#cart';
        setRoute({ view: 'cart' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'studio') {
        window.location.hash = '#studio';
        setRoute({ view: 'studio' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'tailor') {
        window.location.hash = '#tailor';
        setRoute({ view: 'tailor' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'account-measurements') {
        const nextHash = session ? '#account/measurements' : '#account/login';
        window.location.hash = nextHash;
        setRoute({ view: 'account', authMode: 'login', tab: 'measurements' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'account-orders') {
        const nextHash = session ? '#account/orders' : '#account/login';
        window.location.hash = nextHash;
        setRoute({ view: 'account', authMode: 'login', tab: 'orders' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'categories') {
        window.location.hash = '#categories';
        setRoute({ view: 'categories' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (
        id === 'products' ||
        id === 'featured' ||
        id === 'collections' ||
        id === 'new' ||
        id === 'new-arrivals'
      ) {
        window.location.hash = '#products';
        setRoute({ view: 'listing' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (id === 'home') {
        window.location.hash = '#home';
        setRoute({ view: 'home' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      window.location.hash = `#${id}`;
      setRoute({ view: 'home' });
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    },
    [session],
  );

  const openProduct = useCallback((productId: number) => {
    window.location.hash = `#products/${productId}`;
    setRoute({ view: 'detail', productId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toggleWishlist = (id: number | string) => {
    const numericId = Number(id);
    if (!session) {
      setNotice('Please sign in to save items to your wishlist.');
      window.location.hash = '#account/login';
      setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
      return;
    }

    const exists = wishlistIds.includes(numericId);
    setWishlistBusyId(numericId);
    setWishlistError(null);

    if (exists) {
      customerApi
        .removeFromWishlist(session, numericId)
        .then(() => {
          setWishlistItems((prev) => prev.filter((item) => item.product_id !== numericId));
          setNotice('Removed from wishlist.');
        })
        .catch((err: unknown) => {
          if (err instanceof SessionExpiredError) {
            return;
          }
          setWishlistError(
            err instanceof Error ? err.message : 'Unable to remove item from wishlist.',
          );
        })
        .finally(() => {
          setWishlistBusyId(null);
        });
      return;
    }

    customerApi
      .addToWishlist(session, numericId)
      .then((added) => {
        setWishlistItems((prev) => [
          added,
          ...prev.filter((item) => item.product_id !== added.product_id),
        ]);
        setNotice(`${added.title} saved to wishlist.`);
      })
      .catch((err: unknown) => {
        if (err instanceof SessionExpiredError) {
          return;
        }
        if (err instanceof AccountApiError && err.status === 409) {
          setNotice('This item is already in your wishlist.');
          void refreshWishlist(session);
          return;
        }
        setNotice(err instanceof Error ? err.message : 'Unable to save item to wishlist.');
      })
      .finally(() => {
        setWishlistBusyId(null);
      });
  };

  const requireSignedInForCart = () => {
    setNotice('Please sign in to add items to your bag.');
    window.location.hash = '#account/login';
    setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
  };

  const addVariantToCart = async (variantId: number, label: string) => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    setCartBusyVariantId(variantId);
    setCartError(null);
    setPlacedOrdersResult(null);
    setCheckoutIdempotencyKey(generateCheckoutKey());
    try {
      const updated = await customerApi.addToCart(session, variantId, 1);
      setCartView(updated);
      setNotice(`${label} added to bag.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setNotice(err instanceof Error ? err.message : 'Unable to add item to bag.');
    } finally {
      setCartBusyVariantId(null);
    }
  };

  const handleAddToCartSimple = (id: number | string) => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    const numericId = Number(id);
    fetch(`/api/v1/products/${numericId}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          data?: PublicProductDetail;
          error?: { message?: string };
        };
        if (!res.ok || !body.data) {
          throw new Error(body.error?.message ?? 'Product is unavailable.');
        }
        const firstInStock = body.data.variants.find((v) => v.stock > 0);
        if (!firstInStock) {
          setNotice(`${body.data.title} is currently out of stock.`);
          return;
        }
        await addVariantToCart(
          firstInStock.id,
          `${body.data.title} (${firstInStock.size}, ${firstInStock.colour})`,
        );
      })
      .catch((err: unknown) => {
        setNotice(err instanceof Error ? err.message : 'Unable to add item to bag.');
      });
  };

  const handleAddDetailToCart = (product: PublicProductDetail, variantId: number) => {
    const variant = product.variants.find((v) => v.id === variantId);
    const label = variant ? `${product.title} (${variant.size}, ${variant.colour})` : product.title;
    void addVariantToCart(variantId, label);
  };

  const handleBuyNowSimple = (id: number | string) => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    const numericId = Number(id);
    fetch(`/api/v1/products/${numericId}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          data?: PublicProductDetail;
          error?: { message?: string };
        };
        if (!res.ok || !body.data) {
          throw new Error(body.error?.message ?? 'Product is unavailable.');
        }
        const firstInStock = body.data.variants.find((v) => v.stock > 0);
        if (!firstInStock) {
          setNotice(`${body.data.title} is currently out of stock.`);
          return;
        }
        await addVariantToCart(
          firstInStock.id,
          `${body.data.title} (${firstInStock.size}, ${firstInStock.colour})`,
        );
        navigateTo('cart');
      })
      .catch((err: unknown) => {
        setNotice(err instanceof Error ? err.message : 'Unable to proceed with Buy Now.');
      });
  };

  const handleBuyNowDetail = async (product: PublicProductDetail, variantId: number) => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    const variant = product.variants.find((v) => v.id === variantId);
    const label = variant ? `${product.title} (${variant.size}, ${variant.colour})` : product.title;
    await addVariantToCart(variantId, label);
    navigateTo('cart');
  };

  const handleUpdateCartQuantity = (variantId: number, quantity: number) => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    setCartBusyVariantId(variantId);
    setCartError(null);
    customerApi
      .updateCartItem(session, variantId, quantity)
      .then((updated) => {
        setCartView(updated);
      })
      .catch((err: unknown) => {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setCartError(err instanceof Error ? err.message : 'Unable to update quantity.');
        void refreshCart(session);
      })
      .finally(() => {
        setCartBusyVariantId(null);
      });
  };

  const handleRemoveCartItem = (variantId: number) => {
    if (!session) {
      return;
    }
    setCartBusyVariantId(variantId);
    setCartError(null);
    customerApi
      .removeFromCart(session, variantId)
      .then((updated) => {
        setCartView(updated);
        setNotice('Item removed from bag.');
      })
      .catch((err: unknown) => {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setCartError(err instanceof Error ? err.message : 'Unable to remove item from bag.');
      })
      .finally(() => {
        setCartBusyVariantId(null);
      });
  };

  const handleClearCart = () => {
    if (!session) {
      return;
    }
    setCartError(null);
    customerApi
      .clearCart(session)
      .then((updated) => {
        setCartView(updated);
        setNotice('Shopping bag cleared.');
      })
      .catch((err: unknown) => {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setCartError(err instanceof Error ? err.message : 'Unable to clear bag.');
      });
  };

  const evaluateCartOffers = useCallback(
    async (activeSession: StoredSession | null, code: string) => {
      if (!activeSession || cartView.items.length === 0) {
        setOfferEvaluation(null);
        setPriceBreakdown(null);
        setOfferError(null);
        return;
      }
      const items = cartView.items
        .filter((item) => item.available && item.product_id !== null)
        .map((item) => ({ product_id: item.product_id!, quantity: item.quantity }));
      if (items.length === 0) {
        setOfferEvaluation(null);
        setPriceBreakdown(null);
        setOfferError(null);
        return;
      }
      setOfferBusy(true);
      setOfferError(null);
      try {
        const result = await customerApi.calculatePrice(activeSession, {
          ...(code.trim() ? { coupon_code: code.trim() } : {}),
          items,
        });
        setPriceBreakdown(result);
        setOfferEvaluation(null);
      } catch (err: unknown) {
        if (err instanceof SessionExpiredError) {
          return;
        }
        setOfferError(err instanceof Error ? err.message : 'Unable to calculate order total.');
      } finally {
        setOfferBusy(false);
      }
    },
    [cartView.items, customerApi],
  );

  useEffect(() => {
    if (route.view !== 'cart' || !session) {
      return;
    }
    void evaluateCartOffers(session, appliedCouponCode);
  }, [route.view, session, appliedCouponCode, evaluateCartOffers]);

  const handleApplyCoupon = () => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    const nextCode = couponInput.trim().toUpperCase();
    setAppliedCouponCode(nextCode);
    setCheckoutIdempotencyKey(generateCheckoutKey());
    void evaluateCartOffers(session, nextCode);
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setAppliedCouponCode('');
    setOfferError(null);
    setCheckoutIdempotencyKey(generateCheckoutKey());
    if (session) {
      void evaluateCartOffers(session, '');
    } else {
      setOfferEvaluation(null);
      setPriceBreakdown(null);
    }
  };

  const handleProceedToCheckout = async () => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    setPlacedOrdersResult(null);
    setCheckoutError(null);
    setCheckoutOpen(true);
    setCheckoutIdempotencyKey((prev) => prev ?? generateCheckoutKey());
    await refreshCheckoutData(session);
  };

  const handlePlaceOrder = async () => {
    if (!session) {
      requireSignedInForCart();
      return;
    }
    if (selectedAddressId === null) {
      setCheckoutError('Please select or add a delivery address before placing your order.');
      return;
    }
    const includeCart = cartView.items.length > 0 && cartView.can_checkout;
    if (!includeCart && selectedStitchRequestIds.length === 0) {
      setCheckoutError('Add items to your cart or select an accepted stitching quote.');
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError(null);
    const idempotencyKey = checkoutIdempotencyKey ?? generateCheckoutKey();
    if (!checkoutIdempotencyKey) {
      setCheckoutIdempotencyKey(idempotencyKey);
    }

    try {
      const preview =
        orderPreview ??
        (await refreshOrderPreview(
          session,
          selectedStitchRequestIds,
          appliedCouponCode,
          selectedAddressId,
        ));
      const result = await customerApi.placeOrder(session, {
        address_id: selectedAddressId,
        ...(appliedCouponCode.trim() ? { coupon_code: appliedCouponCode.trim() } : {}),
        include_cart: includeCart,
        ...(selectedStitchRequestIds.length > 0
          ? { stitch_request_ids: selectedStitchRequestIds }
          : {}),
        idempotency_key: idempotencyKey,
        ...(preview
          ? {
              expected_total_paise: preview.expected_total_paise,
              expected_item_prices: preview.expected_item_prices,
            }
          : {}),
      });
      setPlacedOrdersResult(result);
      setCheckoutOpen(false);
      setSelectedStitchRequestIds([]);
      setCouponInput('');
      setAppliedCouponCode('');
      setOfferEvaluation(null);
      setPriceBreakdown(null);
      setOrderPreview(null);
      setCheckoutIdempotencyKey(null);
      setPaymentSettlement(null);
      setPaymentError(null);

      const effectiveMethod: PaymentMethod =
        selectedPaymentMethod === 'cod' && preview && !preview.cod_allowed
          ? 'upi'
          : selectedPaymentMethod;
      if (effectiveMethod !== selectedPaymentMethod) {
        setSelectedPaymentMethod(effectiveMethod);
      }

      try {
        const paymentInit = await customerApi.initiatePayment(session, {
          order_ids: result.orders.map((o) => o.order.id),
          method: effectiveMethod,
          ...(effectiveMethod === 'upi' && upiHandle.trim()
            ? { upi_handle: upiHandle.trim() }
            : {}),
        });
        setActivePaymentSession(paymentInit);
        if (!paymentInit.requires_gateway_confirmation) {
          const refreshedOrders = await Promise.all(
            result.orders.map((o) => customerApi.getOrder(session, o.order.id)),
          );
          setPlacedOrdersResult({ ...result, orders: refreshedOrders });
        }
      } catch (payErr: unknown) {
        setActivePaymentSession(null);
        setPaymentError(
          payErr instanceof Error ? payErr.message : 'Unable to initiate payment for placed order.',
        );
      }

      await Promise.all([refreshCart(session), refreshCheckoutData(session)]);
      setNotice(
        result.orders.length === 1
          ? `Order #${result.orders[0]?.order.id} placed.`
          : `${result.orders.length} split orders placed.`,
      );
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setCheckoutError(err instanceof Error ? err.message : 'Unable to place order.');
      if (err instanceof AccountApiError && err.status === 409) {
        setCheckoutIdempotencyKey(generateCheckoutKey());
        await Promise.all([refreshCart(session), refreshCheckoutData(session)]);
        await refreshOrderPreview(
          session,
          selectedStitchRequestIds,
          appliedCouponCode,
          selectedAddressId,
        );
      }
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCompleteSandboxPayment = async (paymentId: number, outcome: 'paid' | 'failed') => {
    if (!session || !placedOrdersResult) {
      return;
    }
    setPaymentBusy(true);
    setPaymentError(null);
    try {
      const res = await customerApi.sandboxCompletePayment(session, paymentId, { outcome });
      setPaymentSettlement(res);
      const refreshedOrders = await Promise.all(
        placedOrdersResult.orders.map((o) => customerApi.getOrder(session, o.order.id)),
      );
      setPlacedOrdersResult({ ...placedOrdersResult, orders: refreshedOrders });
      setNotice(
        outcome === 'paid'
          ? 'Payment verified and order confirmed.'
          : 'Payment failed. You can retry with any online method.',
      );
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setPaymentError(err instanceof Error ? err.message : 'Unable to process sandbox payment.');
    } finally {
      setPaymentBusy(false);
    }
  };

  const handleRetryOnlinePayment = async () => {
    if (!session || !placedOrdersResult) {
      return;
    }
    const retryMethod: PaymentMethod =
      selectedPaymentMethod === 'cod' ? 'upi' : selectedPaymentMethod;
    setPaymentBusy(true);
    setPaymentError(null);
    setPaymentSettlement(null);
    try {
      const paymentInit = await customerApi.initiatePayment(session, {
        order_ids: placedOrdersResult.orders
          .filter((o) => o.order.status === 'PLACED')
          .map((o) => o.order.id),
        method: retryMethod,
        ...(retryMethod === 'upi' && upiHandle.trim() ? { upi_handle: upiHandle.trim() } : {}),
      });
      setActivePaymentSession(paymentInit);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setPaymentError(err instanceof Error ? err.message : 'Unable to start payment retry.');
    } finally {
      setPaymentBusy(false);
    }
  };

  const handleOpenSearch = (query: string) => {
    setAppliedQuery(query);
    setFilters((prev) => ({ ...prev, q: query, page: 1 }));
    window.location.hash = '#products';
    setRoute({ view: 'listing' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectHomeCategory = (categoryId: number | null) => {
    setFilters((prev) => ({ ...prev, categoryId, page: 1 }));
    window.location.hash = '#products';
    setRoute({ view: 'listing' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClearFilters = () => {
    setAppliedQuery('');
    setFilters(INITIAL_FILTERS);
  };

  const handleUploadStudioDesign = async (file: File) => {
    if (!session) {
      setStudioError('Please sign in to upload design photos.');
      return;
    }
    setStudioUploading(true);
    setStudioError(null);
    setStudioStatus(null);
    try {
      const bytes = await file.arrayBuffer();
      const uploaded = await customerApi.uploadStitchDesignImage(
        session,
        bytes,
        file.type || 'image/jpeg',
      );
      setStudioDesignUrls((prev) => [...prev, uploaded.url]);
      setStudioStatus('Design photo uploaded.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setStudioError(err instanceof Error ? err.message : 'Unable to upload design photo.');
    } finally {
      setStudioUploading(false);
    }
  };

  const handleSubmitStitchRequest = async () => {
    if (!session) {
      setStudioError('Please sign in to request custom stitching.');
      return;
    }
    if (studioDesignUrls.length === 0) {
      setStudioError('Upload at least one design image before requesting a quote.');
      return;
    }
    if (selectedMeasurementId === null) {
      setStudioError('Select or create a measurement profile first.');
      return;
    }
    if (selectedTailorId === null) {
      setStudioError('Select an approved tailor before requesting a quote.');
      return;
    }

    setStudioSubmitting(true);
    setStudioError(null);
    setStudioStatus(null);
    try {
      const created = await customerApi.createStitchRequest(session, {
        tailor_id: selectedTailorId,
        measurement_id: selectedMeasurementId,
        fabric_source: fabricSource,
        design_image_urls: studioDesignUrls,
      });
      setStitchRequests((prev) => [created, ...prev]);
      setStudioDesignUrls([]);
      setStudioStatus(
        `Custom stitching request #${created.stitch_request.id} submitted with status QUOTE_REQUESTED.`,
      );
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setStudioError(
        err instanceof Error ? err.message : 'Unable to submit custom stitching request.',
      );
    } finally {
      setStudioSubmitting(false);
    }
  };

  const handleAcceptQuotation = async (requestId: number, quotationId: number) => {
    if (!session) {
      return;
    }
    setBusyQuotationId(quotationId);
    setStudioError(null);
    setStudioStatus(null);
    try {
      const updated = await customerApi.acceptStitchQuotation(session, requestId, quotationId);
      setStitchRequests((prev) =>
        prev.map((item) => (item.stitch_request.id === requestId ? updated : item)),
      );
      setStudioStatus(`Quotation #${quotationId} accepted. Request #${requestId} is now ACCEPTED.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setStudioError(err instanceof Error ? err.message : 'Unable to accept quotation.');
      void refreshStudio(session);
    } finally {
      setBusyQuotationId(null);
    }
  };

  const handleDeclineQuotation = async (requestId: number, quotationId: number) => {
    if (!session) {
      return;
    }
    setBusyQuotationId(quotationId);
    setStudioError(null);
    setStudioStatus(null);
    try {
      const updated = await customerApi.declineStitchQuotation(session, requestId, quotationId);
      setStitchRequests((prev) =>
        prev.map((item) => (item.stitch_request.id === requestId ? updated : item)),
      );
      setStudioStatus(`Quotation #${quotationId} declined.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setStudioError(err instanceof Error ? err.message : 'Unable to decline quotation.');
      void refreshStudio(session);
    } finally {
      setBusyQuotationId(null);
    }
  };

  const handleSendTailorQuotation = async (requestId: number, dto: CreateQuotationDto) => {
    if (!session) {
      return;
    }
    setTailorBusyRequestId(requestId);
    setTailorError(null);
    setTailorStatus(null);
    try {
      const updated = await customerApi.sendStitchQuotation(session, requestId, dto);
      setTailorRequests((prev) =>
        prev.map((item) => (item.stitch_request.id === requestId ? updated : item)),
      );
      setTailorStatus(`Quotation sent for request #${requestId}. Status is now QUOTED.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setTailorError(err instanceof Error ? err.message : 'Unable to send quotation.');
    } finally {
      setTailorBusyRequestId(null);
    }
  };

  const handleExpireTailorQuotations = async () => {
    if (!session) {
      return;
    }
    setTailorExpiringBusy(true);
    setTailorError(null);
    setTailorStatus(null);
    try {
      const res = await customerApi.expireTailorQuotations(session);
      await refreshTailorWorkbench(session);
      setTailorStatus(
        res.expired_count > 0
          ? `Marked ${res.expired_count} overdue quotation(s) as expired.`
          : 'No overdue quotations found.',
      );
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) {
        return;
      }
      setTailorError(err instanceof Error ? err.message : 'Unable to check expired quotations.');
    } finally {
      setTailorExpiringBusy(false);
    }
  };

  const webMcpStateRef = useRef({
    session,
    cartView,
    homeData,
    approvedTailors,
    navigateTo,
    openProduct,
    customerApi,
    setCartView,
  });
  webMcpStateRef.current = {
    session,
    cartView,
    homeData,
    approvedTailors,
    navigateTo,
    openProduct,
    customerApi,
    setCartView,
  };

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const controller = new AbortController();
    let registration: CommerceWebMcpRegistration | null = null;
    const siteOrigin = window.location.origin;
    const seoConfig = defineCommerceSeoConfig({ siteUrl: siteOrigin });

    void registerCommerceWebMcp({
      siteUrl: siteOrigin,
      seoConfig,
      signal: controller.signal,
      diagnostics: import.meta.env.DEV
        ? (event) =>
            console.info(
              '[commerce-ai]',
              event.code,
              event.tool ?? '',
              event.message ?? event.detail ?? '',
            )
        : undefined,
      capabilities: {
        catalog: true,
        cart: true,
        session: true,
        navigation: true,
        orders: true,
        policies: true,
      },
      adapters: {
        searchProducts: async (params) => {
          const qs = new URLSearchParams();
          if (params.q) qs.set('q', params.q);
          if (params.category_id) qs.set('category_id', String(params.category_id));
          if (params.min_price_paise !== undefined) {
            qs.set('min_price_paise', String(params.min_price_paise));
          }
          if (params.max_price_paise !== undefined) {
            qs.set('max_price_paise', String(params.max_price_paise));
          }
          if (params.size) qs.set('size', params.size);
          if (params.colour) qs.set('colour', params.colour);
          if (params.stitching_available !== undefined) {
            qs.set('stitching_available', String(params.stitching_available));
          }
          qs.set('limit', String(params.limit ?? 12));
          const res = await fetch(`/api/v1/products/search?${qs.toString()}`);
          const body = (await res.json()) as {
            data?: SearchApiItem[];
            meta?: SearchPaginationMeta;
          };
          const items = body.data ?? [];
          return {
            total: body.meta?.total ?? items.length,
            products: items.map((item) => ({
              id: item.id,
              title: item.title,
              price_paise: item.price_paise,
              mrp_paise: item.mrp_paise,
              stitching_available: item.stitching_available,
              in_stock: item.variants.some((v) => v.stock > 0),
              url: seoConfig.routes.product({ id: item.id }),
            })),
          };
        },
        getProduct: async (productId) => {
          const res = await fetch(`/api/v1/products/${productId}`);
          if (!res.ok) return null;
          const body = (await res.json()) as { data?: PublicProductDetail };
          return body.data ? (body.data as unknown as Record<string, unknown>) : null;
        },
        getVariant: async (productId, opts) => {
          const res = await fetch(`/api/v1/products/${productId}`);
          if (!res.ok) return null;
          const body = (await res.json()) as { data?: PublicProductDetail };
          const product = body.data;
          if (!product) return null;
          const match = product.variants.find((v) => {
            if (opts?.variant_id !== undefined) return v.id === opts.variant_id;
            const sizeOk = !opts?.size || v.size.toLowerCase() === opts.size.toLowerCase();
            const colOk = !opts?.colour || v.colour.toLowerCase() === opts.colour.toLowerCase();
            return sizeOk && colOk;
          });
          return match
            ? { product_id: productId, variant: match }
            : { product_id: productId, variant: null };
        },
        browseStore: async (view) => {
          const state = webMcpStateRef.current;
          if (view === 'categories') return { categories: state.homeData.categories };
          if (view === 'tailors') return { tailors: state.approvedTailors };
          if (view === 'studio') {
            state.navigateTo('studio');
            return { opened: '#studio', tailorsCount: state.approvedTailors.length };
          }
          return {
            featured: state.homeData.featured,
            new_arrivals: state.homeData.new_arrivals,
            categories: state.homeData.categories,
          };
        },
        getCart: async () => {
          const state = webMcpStateRef.current;
          if (!state.session || state.session.user.role !== 'customer') {
            return { authenticated: false, items: [], item_count: 0 };
          }
          const latest = await state.customerApi.getCart(state.session);
          state.setCartView(latest);
          return latest as unknown as Record<string, unknown>;
        },
        addToCart: async (variantId, quantity) => {
          const state = webMcpStateRef.current;
          if (!state.session || state.session.user.role !== 'customer') {
            throw new Error('Customer sign-in required before adding items to bag.');
          }
          const updated = await state.customerApi.addToCart(state.session, variantId, quantity);
          state.setCartView(updated);
          return updated as unknown as Record<string, unknown>;
        },
        setCartItemQuantity: async (variantId, quantity) => {
          const state = webMcpStateRef.current;
          if (!state.session || state.session.user.role !== 'customer') {
            throw new Error('Customer sign-in required before updating bag quantities.');
          }
          const updated =
            quantity === 0
              ? await state.customerApi.removeFromCart(state.session, variantId)
              : await state.customerApi.updateCartItem(state.session, variantId, quantity);
          state.setCartView(updated);
          return updated as unknown as Record<string, unknown>;
        },
        removeFromCart: async (variantId) => {
          const state = webMcpStateRef.current;
          if (!state.session || state.session.user.role !== 'customer') {
            throw new Error('Customer sign-in required before removing bag items.');
          }
          const updated = await state.customerApi.removeFromCart(state.session, variantId);
          state.setCartView(updated);
          return updated as unknown as Record<string, unknown>;
        },
        getSessionState: () => {
          const active = webMcpStateRef.current.session;
          return {
            authenticated: active !== null,
            role: active?.user.role ?? 'guest',
            userName: active?.user.name ?? null,
          };
        },
        navigateTo: (target) => {
          const state = webMcpStateRef.current;
          if (target === 'login') {
            window.location.hash = '#account/login';
            setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
            return;
          }
          if (target === 'checkout') {
            if (state.session?.user.role === 'customer') {
              setCheckoutOpen(true);
            }
            state.navigateTo('cart');
            return;
          }
          if (target === 'orders') {
            state.navigateTo('account-orders');
            return;
          }
          state.navigateTo(target);
        },
        openProduct: (productId) => {
          webMcpStateRef.current.openProduct(productId);
        },
        listOrders: async () => {
          const state = webMcpStateRef.current;
          if (!state.session || state.session.user.role !== 'customer') {
            return [];
          }
          const orders = await state.customerApi.listOrders(state.session);
          return orders.map((o) => ({
            id: o.order.id,
            status: o.order.status,
            order_type: o.order.order_type,
            total_paise: o.order.total_paise,
            created_at: o.order.created_at,
          }));
        },
      },
    })
      .then((reg) => {
        registration = reg;
        if (controller.signal.aborted && reg) {
          void reg.abort();
        }
      })
      .catch((err: unknown) => {
        if (err instanceof CommerceWebMcpAbortError) {
          return;
        }
      });

    return () => {
      controller.abort();
      void registration?.abort();
    };
  }, []);

  return (
    <>
      {notice && route.view !== 'home' ? (
        <div
          role="status"
          className="msc-toast fixed bottom-4 right-4 z-40 flex max-w-sm items-center justify-between gap-4 rounded-[10px] border border-line bg-sage-light px-4 py-3 text-xs font-medium text-deep shadow-[var(--shadow-hover)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold text-wine underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {route.view === 'seller' ? (
        session?.user.role === 'seller' ? (
          <SellerWorkspace
            api={customerApi}
            session={session}
            navItems={activeNavItems}
            section={route.section}
            onNavigate={navigateTo}
            onLogout={handleGlobalLogout}
          />
        ) : (
          <AccountApp
            navItems={activeNavItems}
            initialAuthMode="login"
            initialRoleTab="seller"
            initialTab="profile"
            session={session}
            cartCount={cartCount}
            onSessionChange={(next) => {
              if (!next) {
                clearSession();
                setSession(null);
                return;
              }
              setSession(next);
              if (next.user.role === 'seller') {
                window.location.hash = '#seller';
                setRoute({ view: 'seller', section: 'dashboard' });
              } else if (next.user.role === 'tailor') {
                window.location.hash = '#tailor-dashboard';
                setRoute({ view: 'tailor-dashboard' });
              } else if (next.user.role === 'admin') {
                window.location.hash = '#admin';
                setRoute({ view: 'admin', section: 'dashboard' });
              }
            }}
            onNavigate={navigateTo}
            onAuthRouteChange={(mode) => {
              window.location.hash = `#account/${mode}`;
              setRoute({ view: 'account', authMode: mode, tab: 'profile', roleTab: 'seller' });
            }}
            onTabRouteChange={(tab) => {
              window.location.hash = `#account/${tab}`;
              setRoute({ view: 'account', authMode: 'login', tab });
            }}
          />
        )
      ) : route.view === 'tailor-dashboard' ? (
        session?.user.role === 'tailor' ? (
          <TailorDashboardView
            navItems={activeNavItems}
            dashboard={tailorDashboard}
            loading={tailorDashboardLoading}
            errorMessage={tailorDashboardError}
            cartCount={cartCount}
            onNavigate={navigateTo}
            onRefresh={() => void refreshTailorDashboard(session)}
            onOpenWorkbench={() => navigateTo('tailor')}
            onOpenAccount={handleGlobalLogout}
          />
        ) : (
          <AccountApp
            navItems={activeNavItems}
            initialAuthMode="login"
            initialRoleTab="seller"
            initialTab="profile"
            session={session}
            cartCount={cartCount}
            onSessionChange={(next) => {
              if (!next) {
                clearSession();
                setSession(null);
                return;
              }
              setSession(next);
              if (next.user.role === 'seller') {
                window.location.hash = '#seller';
                setRoute({ view: 'seller', section: 'dashboard' });
              } else if (next.user.role === 'tailor') {
                window.location.hash = '#tailor-dashboard';
                setRoute({ view: 'tailor-dashboard' });
              } else if (next.user.role === 'admin') {
                window.location.hash = '#admin';
                setRoute({ view: 'admin', section: 'dashboard' });
              }
            }}
            onNavigate={navigateTo}
            onAuthRouteChange={(mode) => {
              window.location.hash = `#account/${mode}`;
              setRoute({ view: 'account', authMode: mode, tab: 'profile', roleTab: 'seller' });
            }}
            onTabRouteChange={(tab) => {
              window.location.hash = `#account/${tab}`;
              setRoute({ view: 'account', authMode: 'login', tab });
            }}
          />
        )
      ) : route.view === 'admin' ? (
        session?.user.role === 'admin' ? (
          <AdminWorkspace
            api={customerApi}
            session={session}
            navItems={activeNavItems}
            section={route.section}
            onNavigate={navigateTo}
            onLogout={handleGlobalLogout}
          />
        ) : (
          <AccountApp
            navItems={activeNavItems}
            initialAuthMode="login"
            initialRoleTab="admin"
            initialTab="profile"
            session={session}
            cartCount={cartCount}
            onSessionChange={(next) => {
              if (!next) {
                clearSession();
                setSession(null);
                return;
              }
              setSession(next);
              if (next.user.role === 'seller') {
                window.location.hash = '#seller';
                setRoute({ view: 'seller', section: 'dashboard' });
              } else if (next.user.role === 'tailor') {
                window.location.hash = '#tailor-dashboard';
                setRoute({ view: 'tailor-dashboard' });
              } else if (next.user.role === 'admin') {
                window.location.hash = '#admin';
                setRoute({ view: 'admin', section: 'dashboard' });
              }
            }}
            onNavigate={navigateTo}
            onAuthRouteChange={(mode) => {
              window.location.hash = `#account/${mode}`;
              setRoute({ view: 'account', authMode: mode, tab: 'profile', roleTab: 'admin' });
            }}
            onTabRouteChange={(tab) => {
              window.location.hash = `#account/${tab}`;
              setRoute({ view: 'account', authMode: 'login', tab });
            }}
          />
        )
      ) : route.view === 'tailors' ? (
        <FindTailorsPageView
          navItems={activeNavItems}
          tailors={approvedTailors}
          sellers={sellerDirectory}
          loading={directoryLoading}
          errorMessage={directoryError}
          cartCount={cartCount}
          headerActionLabel={session ? 'Logout' : 'Login'}
          headerActionVariant={session ? 'outline' : 'primary'}
          headerUserName={session?.user.name}
          onHeaderCartClick={
            session?.user.role === 'customer' ? () => navigateTo('cart') : undefined
          }
          onHeaderAction={session ? handleGlobalLogout : () => navigateTo('account')}
          onNavigate={navigateTo}
          onOpenStudio={(tailorId) => {
            if (tailorId) setSelectedTailorId(tailorId);
            navigateTo('studio');
          }}
          onBrowseShop={() => navigateTo('products')}
        />
      ) : route.view === 'account' ? (
        <AccountApp
          navItems={activeNavItems}
          initialAuthMode={route.authMode}
          initialRoleTab={route.roleTab}
          initialTab={route.tab}
          session={session}
          cartCount={cartCount}
          onSessionChange={(next) => {
            if (!next) {
              clearSession();
              setSession(null);
              return;
            }
            setSession(next);
            if (next.user.role === 'tailor') {
              window.location.hash = '#tailor-dashboard';
              setRoute({ view: 'tailor-dashboard' });
            } else if (next.user.role === 'seller') {
              window.location.hash = '#seller';
              setRoute({ view: 'seller', section: 'dashboard' });
            } else if (next.user.role === 'admin') {
              window.location.hash = '#admin';
              setRoute({ view: 'admin', section: 'dashboard' });
            }
          }}
          onNavigate={navigateTo}
          onAuthRouteChange={(mode) => {
            window.location.hash = `#account/${mode}`;
            setRoute({ view: 'account', authMode: mode, tab: 'profile', roleTab: route.roleTab });
          }}
          onTabRouteChange={(tab) => {
            window.location.hash = `#account/${tab}`;
            setRoute({ view: 'account', authMode: 'login', tab });
          }}
        />
      ) : route.view === 'cart' ? (
        <CartPageView
          navItems={activeNavItems}
          cart={cartView}
          isSignedIn={session !== null}
          loading={cartLoading}
          error={cartError}
          busyVariantId={cartBusyVariantId}
          onNavigate={navigateTo}
          onOpenAccount={() => navigateTo('account')}
          onOpenSignIn={() => {
            window.location.hash = '#account/login';
            setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
          }}
          onBrowseProducts={() => navigateTo('products')}
          onOpenProduct={openProduct}
          onUpdateQuantity={handleUpdateCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onProceedToCheckout={() => void handleProceedToCheckout()}
          couponInput={couponInput}
          offerEvaluation={offerEvaluation}
          priceBreakdown={priceBreakdown}
          offerBusy={offerBusy}
          offerError={offerError}
          onCouponInputChange={setCouponInput}
          onApplyCoupon={handleApplyCoupon}
          onRemoveCoupon={handleRemoveCoupon}
          checkoutOpen={checkoutOpen}
          addresses={checkoutAddresses}
          selectedAddressId={selectedAddressId}
          acceptedStitchRequests={acceptedStitchRequests}
          selectedStitchRequestIds={selectedStitchRequestIds}
          orderPreview={orderPreview}
          checkoutBusy={checkoutBusy}
          checkoutError={checkoutError}
          placedOrdersResult={placedOrdersResult}
          onCloseCheckout={() => setCheckoutOpen(false)}
          onSelectAddress={(addressId) => {
            setSelectedAddressId(addressId);
            setCheckoutIdempotencyKey(generateCheckoutKey());
          }}
          onToggleStitchRequest={(requestId) => {
            setSelectedStitchRequestIds((prev) =>
              prev.includes(requestId)
                ? prev.filter((id) => id !== requestId)
                : [...prev, requestId],
            );
            setCheckoutIdempotencyKey(generateCheckoutKey());
          }}
          onManageAddresses={() => navigateTo('account')}
          onPlaceOrder={() => void handlePlaceOrder()}
          onViewOrders={() => navigateTo('account-orders')}
          selectedPaymentMethod={selectedPaymentMethod}
          upiHandle={upiHandle}
          activePaymentSession={activePaymentSession}
          paymentSettlement={paymentSettlement}
          paymentBusy={paymentBusy}
          paymentError={paymentError}
          onSelectPaymentMethod={setSelectedPaymentMethod}
          onUpiHandleChange={setUpiHandle}
          onCompleteSandboxPayment={(paymentId, outcome) =>
            void handleCompleteSandboxPayment(paymentId, outcome)
          }
          onRetryOnlinePayment={() => void handleRetryOnlinePayment()}
        />
      ) : route.view === 'studio' ? (
        <StitchRequestPageView
          navItems={activeNavItems}
          isSignedIn={session !== null}
          cartCount={cartCount}
          loading={studioLoading}
          uploadingImage={studioUploading}
          submitting={studioSubmitting}
          errorMessage={studioError}
          statusMessage={studioStatus}
          designImageUrls={studioDesignUrls}
          measurementProfiles={studioMeasurements}
          selectedMeasurementId={selectedMeasurementId}
          fabricSource={fabricSource}
          tailors={approvedTailors}
          selectedTailorId={selectedTailorId}
          requests={stitchRequests}
          busyQuotationId={busyQuotationId}
          onNavigate={navigateTo}
          onOpenAccount={() => navigateTo('account')}
          onOpenSignIn={() => {
            window.location.hash = '#account/login';
            setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
          }}
          onOpenMeasurements={() => navigateTo('account-measurements')}
          onUploadDesignFile={(file) => void handleUploadStudioDesign(file)}
          onRemoveDesignUrl={(url) =>
            setStudioDesignUrls((prev) => prev.filter((item) => item !== url))
          }
          onSelectMeasurement={setSelectedMeasurementId}
          onSelectFabricSource={setFabricSource}
          onSelectTailor={setSelectedTailorId}
          onSubmitRequest={() => void handleSubmitStitchRequest()}
          onAcceptQuotation={(requestId, quotationId) =>
            void handleAcceptQuotation(requestId, quotationId)
          }
          onDeclineQuotation={(requestId, quotationId) =>
            void handleDeclineQuotation(requestId, quotationId)
          }
          onPlaceStitchOrder={(requestId) => {
            setPlacedOrdersResult(null);
            setCheckoutError(null);
            setSelectedStitchRequestIds((prev) =>
              prev.includes(requestId) ? prev : [...prev, requestId],
            );
            setCheckoutIdempotencyKey(generateCheckoutKey());
            setCheckoutOpen(true);
            navigateTo('cart');
          }}
        />
      ) : route.view === 'tailor' ? (
        <TailorQuotesPageView
          navItems={activeNavItems}
          isSignedIn={session !== null}
          isTailor={session?.user.role === 'tailor'}
          tailorName={session?.user.role === 'tailor' ? session.user.name : null}
          cartCount={cartCount}
          loading={tailorLoading}
          busyRequestId={tailorBusyRequestId}
          expiringBusy={tailorExpiringBusy}
          errorMessage={tailorError}
          statusMessage={tailorStatus}
          requests={tailorRequests}
          onNavigate={navigateTo}
          onOpenAccount={() => navigateTo('account')}
          onOpenSignIn={() => {
            window.location.hash = '#account/login';
            setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
          }}
          onRefresh={() => void refreshTailorWorkbench(session)}
          onExpireOverdue={() => void handleExpireTailorQuotations()}
          onSendQuotation={(requestId, dto) => void handleSendTailorQuotation(requestId, dto)}
        />
      ) : route.view === 'wishlist' ? (
        <WishlistPageView
          navItems={activeNavItems}
          items={wishlistItems}
          isSignedIn={session !== null}
          loading={wishlistLoading}
          error={wishlistError}
          cartCount={cartCount}
          busyProductId={wishlistBusyId}
          onNavigate={navigateTo}
          onOpenAccount={() => navigateTo(session ? 'cart' : 'account')}
          onOpenSignIn={() => {
            window.location.hash = '#account/login';
            setRoute({ view: 'account', authMode: 'login', tab: 'profile' });
          }}
          onBrowseProducts={() => navigateTo('products')}
          onOpenProduct={openProduct}
          onRemoveItem={(productId) => toggleWishlist(productId)}
          onAddToCart={(item) => handleAddToCartSimple(item.product_id)}
        />
      ) : route.view === 'categories' ? (
        <CategoriesPageView
          navItems={activeNavItems}
          categories={homeData.categories}
          cartCount={cartCount}
          wishlistCount={wishlistIds.length}
          headerActionLabel={session ? 'Logout' : 'Login'}
          headerActionVariant={session ? 'outline' : 'primary'}
          headerUserName={session?.user.name}
          onHeaderCartClick={() => navigateTo('cart')}
          onHeaderWishlistClick={() => navigateTo('wishlist')}
          onHeaderAction={session ? handleGlobalLogout : () => navigateTo('account')}
          onNavigate={navigateTo}
          onSelectCategory={(categoryId) => handleSelectHomeCategory(categoryId)}
          onSearchTag={(tag) => handleOpenSearch(tag)}
        />
      ) : route.view === 'detail' ? (
        <ProductDetailView
          navItems={activeNavItems}
          product={detailProduct}
          loading={detailLoading}
          error={detailError}
          cartCount={cartCount}
          wishlistCount={wishlistIds.length}
          wishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
          selectedImageIndex={detailImageIndex}
          selectedColour={detailColour}
          selectedSize={detailSize}
          session={session}
          onSelectImage={setDetailImageIndex}
          onSelectColour={(colour) => {
            setDetailColour(colour);
            const firstMatch =
              detailProduct?.variants.find((v) => v.colour === colour && v.stock > 0) ??
              detailProduct?.variants.find((v) => v.colour === colour);
            setDetailSize(firstMatch?.size ?? null);
          }}
          onSelectSize={setDetailSize}
          onNavigate={navigateTo}
          onBackToListing={() => navigateTo('products')}
          onOpenAccount={() => navigateTo(session ? 'account' : 'account')}
          onToggleWishlist={toggleWishlist}
          onAddToCart={handleAddDetailToCart}
          onBuyNow={(p, variantId) => void handleBuyNowDetail(p, variantId)}
          onRequestStitching={(p) => setStitchModalProduct(p)}
        />
      ) : route.view === 'listing' ? (
        <ProductListingView
          navItems={activeNavItems}
          products={listingProducts}
          meta={listingMeta}
          categories={categories}
          availableSizes={sizes}
          availableColours={colours}
          filters={filters}
          loading={listingLoading}
          error={listingError}
          cartCount={cartCount}
          wishlistCount={wishlistIds.length}
          wishlistIds={wishlistIds}
          onNavigate={navigateTo}
          onOpenAccount={() => navigateTo(session ? 'account' : 'account')}
          onFilterChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
          onApplySearch={(query) => {
            setAppliedQuery(query);
            setFilters((prev) => ({ ...prev, q: query, page: 1 }));
          }}
          onClearFilters={handleClearFilters}
          onOpenProduct={openProduct}
          onToggleWishlist={toggleWishlist}
          onAddToCart={handleAddToCartSimple}
          onBuyNow={handleBuyNowSimple}
        />
      ) : (
        <HomePageView
          data={homeData}
          loading={homeLoading}
          loadError={homeError}
          searchInput={filters.q}
          appliedSearch=""
          selectedCategoryId={null}
          searchResults={null}
          activeNav="home"
          wishlistIds={wishlistIds}
          cartCount={cartCount}
          notice={notice}
          selectedProduct={null}
          accountModalOpen={accountModalOpen}
          navItems={activeNavItems}
          headerActionLabel={session ? 'Logout' : 'Login'}
          headerActionVariant={session ? 'outline' : 'primary'}
          headerUserName={session?.user.name}
          onHeaderCartClick={() => navigateTo('cart')}
          onHeaderWishlistClick={() => navigateTo('wishlist')}
          featuredTailors={approvedTailors}
          onOpenSellerSignup={() => navigateTo('seller-signup')}
          onSearchInputChange={(value) => setFilters((prev) => ({ ...prev, q: value }))}
          onSearchSubmit={handleOpenSearch}
          onSearchClear={handleClearFilters}
          onSelectCategory={handleSelectHomeCategory}
          onNavigate={navigateTo}
          onToggleWishlist={toggleWishlist}
          onAddToCart={handleAddToCartSimple}
          onBuyNow={handleBuyNowSimple}
          onSelectProduct={(p) => {
            if (p) {
              openProduct(p.id);
            }
          }}
          onSetAccountModalOpen={(open) => {
            if (open) {
              if (session) {
                handleGlobalLogout();
              } else {
                navigateTo('account');
              }
            } else {
              setAccountModalOpen(false);
            }
          }}
          onDismissNotice={() => setNotice(null)}
        />
      )}

      <Modal
        open={accountModalOpen}
        title="Your shopping bag & account"
        onClose={() => setAccountModalOpen(false)}
        footer={
          <>
            <Button variant="soft" onClick={() => setAccountModalOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => {
                setAccountModalOpen(false);
                navigateTo('cart');
              }}
            >
              Open cart
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">
          Items currently in your bag: <strong className="tabular-nums">{cartCount}</strong>
        </p>
      </Modal>

      <Modal
        open={stitchModalProduct !== null}
        title="Custom stitching request"
        onClose={() => setStitchModalProduct(null)}
        footer={
          <>
            <Button variant="soft" onClick={() => setStitchModalProduct(null)}>
              Close
            </Button>
            <Button
              onClick={() => {
                setStitchModalProduct(null);
                navigateTo('studio');
              }}
            >
              Open Custom Studio
            </Button>
          </>
        }
      >
        {stitchModalProduct ? (
          <div className="space-y-2 text-sm text-ink-soft">
            <p>
              Selected piece: <strong className="text-deep">{stitchModalProduct.title}</strong>
            </p>
            <p>
              Custom stitching is enabled by{' '}
              <strong>{stitchModalProduct.shop?.name ?? 'this approved shop'}</strong>. Full
              measurement upload, tailor selection, and quotation acceptance connect in the custom
              stitching stages.
            </p>
          </div>
        ) : null}
      </Modal>

      <AiChatbotWidget />
    </>
  );
}
