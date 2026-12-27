import {
  CheckCircle2,
  CreditCard,
  MapPin,
  Minus,
  Plus,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import type { PaymentMethod } from '../../../shared/index.ts';
import type { Address } from '../../../shared/repository/entities.ts';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  MobileBottomNav,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { OfferEvaluationResult } from '../../offers/schema/offer.schema.ts';
import type { OrderPlacementResult, OrderPreviewResult } from '../../orders/schema/order.schema.ts';
import type {
  HandlePaymentCallbackResult,
  InitiatePaymentResult,
} from '../../payments/schema/payment.schema.ts';
import type { PriceCalculationResult } from '../../pricing/schema/pricing.schema.ts';
import type { StitchRequestView } from '../../stitching/schema/stitching.schema.ts';
import type { CartItemIssue, CartView } from '../schema/cart.schema.ts';

export const EMPTY_CART_VIEW: CartView = {
  cart_id: null,
  items: [],
  seller_groups: [],
  distinct_item_count: 0,
  item_count: 0,
  subtotal_paise: 0,
  mrp_total_paise: 0,
  savings_paise: 0,
  has_issues: false,
  can_checkout: false,
};

function isSafeImageUrl(url: string | null): string | null {
  if (!url) {
    return null;
  }
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : null;
  } catch {
    return null;
  }
}

function issueMessage(issue: CartItemIssue, currentStock: number): string {
  switch (issue) {
    case 'removed':
      return 'This product is no longer available. Remove it to continue.';
    case 'hidden':
      return 'This product is currently unavailable. Remove it to continue.';
    case 'seller_unavailable':
      return 'This shop is currently unavailable. Remove it to continue.';
    case 'out_of_stock':
      return 'Out of stock. Remove this item to continue to checkout.';
    case 'insufficient_stock':
      return `Only ${currentStock} left in stock. Reduce quantity to continue.`;
  }
}

export interface CartPageViewProps {
  navItems: NavItem[];
  cart: CartView;
  isSignedIn: boolean;
  loading?: boolean;
  error?: string | null;
  busyVariantId?: number | null;
  onNavigate: (id: string) => void;
  onOpenAccount: () => void;
  onOpenSignIn: () => void;
  onBrowseProducts: () => void;
  onOpenProduct: (productId: number) => void;
  onUpdateQuantity: (variantId: number, quantity: number) => void;
  onRemoveItem: (variantId: number) => void;
  onClearCart: () => void;
  onProceedToCheckout: () => void;
  couponInput?: string;
  offerEvaluation?: OfferEvaluationResult | null;
  priceBreakdown?: PriceCalculationResult | null;
  offerBusy?: boolean;
  offerError?: string | null;
  onCouponInputChange?: (value: string) => void;
  onApplyCoupon?: () => void;
  onRemoveCoupon?: () => void;
  checkoutOpen?: boolean;
  addresses?: Address[];
  selectedAddressId?: number | null;
  acceptedStitchRequests?: StitchRequestView[];
  selectedStitchRequestIds?: number[];
  orderPreview?: OrderPreviewResult | null;
  checkoutBusy?: boolean;
  checkoutError?: string | null;
  placedOrdersResult?: OrderPlacementResult | null;
  onCloseCheckout?: () => void;
  onSelectAddress?: (addressId: number) => void;
  onToggleStitchRequest?: (requestId: number) => void;
  onManageAddresses?: () => void;
  onPlaceOrder?: () => void;
  onViewOrders?: () => void;
  selectedPaymentMethod?: PaymentMethod;
  upiHandle?: string;
  activePaymentSession?: InitiatePaymentResult | null;
  paymentSettlement?: HandlePaymentCallbackResult | null;
  paymentBusy?: boolean;
  paymentError?: string | null;
  onSelectPaymentMethod?: (method: PaymentMethod) => void;
  onUpiHandleChange?: (value: string) => void;
  onCompleteSandboxPayment?: (paymentId: number, outcome: 'paid' | 'failed') => void;
  onRetryOnlinePayment?: () => void;
}

const PAYMENT_METHOD_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  hint: string;
}> = [
  { id: 'upi', label: 'UPI', hint: 'Instant UPI verification via sandbox gateway' },
  {
    id: 'card',
    label: 'Card (Gateway hosted)',
    hint: 'Authorized at gateway; card details are never stored on platform',
  },
  { id: 'netbanking', label: 'Netbanking', hint: 'Bank portal transfer via sandbox gateway' },
  { id: 'cod', label: 'Cash on Delivery', hint: 'Ready-made orders within COD limit only' },
];

export function CartPageView({
  navItems,
  cart,
  isSignedIn,
  loading = false,
  error = null,
  busyVariantId = null,
  onNavigate,
  onOpenAccount,
  onOpenSignIn,
  onBrowseProducts,
  onOpenProduct,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onProceedToCheckout,
  couponInput = '',
  offerEvaluation = null,
  priceBreakdown = null,
  offerBusy = false,
  offerError = null,
  onCouponInputChange,
  onApplyCoupon,
  onRemoveCoupon,
  checkoutOpen = false,
  addresses = [],
  selectedAddressId = null,
  acceptedStitchRequests = [],
  selectedStitchRequestIds = [],
  orderPreview = null,
  checkoutBusy = false,
  checkoutError = null,
  placedOrdersResult = null,
  onCloseCheckout,
  onSelectAddress,
  onToggleStitchRequest,
  onManageAddresses,
  onPlaceOrder,
  onViewOrders,
  selectedPaymentMethod = 'upi',
  upiHandle = '',
  activePaymentSession = null,
  paymentSettlement = null,
  paymentBusy = false,
  paymentError = null,
  onSelectPaymentMethod,
  onUpiHandleChange,
  onCompleteSandboxPayment,
  onRetryOnlinePayment,
}: CartPageViewProps) {
  const activeOffer = priceBreakdown?.applied_offer ?? offerEvaluation?.applied_offer ?? null;
  const activeRejectedCoupon =
    priceBreakdown?.rejected_coupon ?? offerEvaluation?.rejected_coupon ?? null;
  const displayTotalPaise = priceBreakdown
    ? priceBreakdown.total_paise
    : offerEvaluation?.applied_offer
      ? offerEvaluation.final_payable_paise
      : cart.subtotal_paise;
  const actionLabel =
    cart.item_count > 0 ? `Bag (${cart.item_count})` : isSignedIn ? 'Bag (0)' : 'Login';

  return (
    <div className="min-h-screen bg-cream text-deep msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId="cart"
        onNavigate={onNavigate}
        cartCount={cart.item_count}
        actionLabel={actionLabel}
        onAction={isSignedIn ? () => onNavigate('cart') : onOpenAccount}
      />

      <main id="main-content" tabIndex={-1}>
        <Container className="msc-page min-h-[65vh] py-8 md:py-[42px]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
                Shopping bag
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Your cart
              </h1>
              {isSignedIn && !loading ? (
                <p className="mt-1 text-[11px] text-muted tabular-nums">
                  {cart.item_count} {cart.item_count === 1 ? 'item' : 'items'} across{' '}
                  {cart.seller_groups.length} {cart.seller_groups.length === 1 ? 'shop' : 'shops'}
                </p>
              ) : null}
            </div>

            {isSignedIn && cart.items.length > 0 ? (
              <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" onClick={onBrowseProducts}>
                  Continue shopping
                </Button>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-xs font-semibold text-danger underline-offset-4 hover:underline"
                >
                  Clear cart
                </button>
              </div>
            ) : null}
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-6 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-3 text-xs font-medium text-danger"
            >
              {error}
            </div>
          ) : null}

          {!isSignedIn ? (
            <div className="msc-panel mt-8 px-4 py-14 text-center">
              <ShoppingBag size={32} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-wine">
                Login to view your cart
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                Keep dresses from local boutiques saved in your bag with live prices and stock.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button onClick={onOpenSignIn}>Login</Button>
                <Button variant="outline" onClick={onBrowseProducts}>
                  Browse collections
                </Button>
              </div>
            </div>
          ) : loading ? (
            <div className="msc-panel mt-8 px-6 py-16 text-center text-xs text-muted">
              Loading your shopping bag...
            </div>
          ) : placedOrdersResult ? (
            <section data-testid="order-placed-confirmation" className="msc-panel mt-8 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] text-sage-ink">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>
                      {placedOrdersResult.orders.every((d) => d.order.status !== 'PLACED')
                        ? 'Order confirmed · Status: CONFIRMED'
                        : 'Order confirmed · Status: PLACED'}
                    </span>
                  </p>
                  <h2 className="mt-1.5 font-display text-2xl font-semibold text-deep">
                    {placedOrdersResult.orders.length === 1
                      ? `Order #${placedOrdersResult.orders[0]?.order.id} placed`
                      : `${placedOrdersResult.orders.length} split seller/tailor orders placed`}
                  </h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    Prices are locked at purchase time, inventory has been reserved, and sellers
                    have been notified.
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-xs text-muted">Grand total</p>
                  <p className="text-2xl font-bold text-deep">
                    {formatPaise(placedOrdersResult.total_paise)}
                  </p>
                </div>
              </div>

              <ul className="mt-5 divide-y divide-line">
                {placedOrdersResult.orders.map((detail) => (
                  <li
                    key={detail.order.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-deep tabular-nums">
                        Order #{detail.order.id} · {detail.order.status}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {detail.stitching.length > 0
                          ? `Custom stitching with ${detail.stitching[0]?.tailor_name ?? 'Approved tailor'}`
                          : `${detail.shop_name ?? 'Approved shop'} · ${detail.items.length} item(s)`}
                      </p>
                      {detail.stitching.length > 0 && detail.order.advance_paise != null ? (
                        <p className="mt-1 text-xs text-sage-ink tabular-nums">
                          50% advance: {formatPaise(detail.order.advance_paise)} · Balance before
                          delivery: {formatPaise(detail.order.balance_paise ?? 0)}
                        </p>
                      ) : null}
                      {detail.payment_summary?.latest_method ? (
                        <p className="mt-1 text-xs text-ink-soft">
                          Payment: {detail.payment_summary.latest_method.toUpperCase()} ·{' '}
                          {detail.payment_summary.cod_confirmed
                            ? 'COD confirmed'
                            : (detail.payment_summary.latest_status ?? 'pending')}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <p className="text-sm font-bold text-deep">
                        {formatPaise(detail.order.total_paise)}
                      </p>
                      <p className="text-muted">
                        Sub {formatPaise(detail.order.subtotal_paise)}
                        {detail.order.discount_paise > 0
                          ? ` · Disc −${formatPaise(detail.order.discount_paise)}`
                          : ''}
                        {detail.order.delivery_paise > 0
                          ? ` · Del ${formatPaise(detail.order.delivery_paise)}`
                          : ''}
                        {detail.order.tax_paise > 0
                          ? ` · GST ${formatPaise(detail.order.tax_paise)}`
                          : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              {activePaymentSession && activePaymentSession.requires_gateway_confirmation ? (
                <div
                  data-testid="sandbox-payment-panel"
                  className="mt-6 rounded-[12px] border border-line bg-cream p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine">
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>
                          Sandbox payment gateway ({activePaymentSession.method.toUpperCase()})
                        </span>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-deep tabular-nums">
                        Amount payable now: {formatPaise(activePaymentSession.total_amount_paise)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        Ref:{' '}
                        {activePaymentSession.gateway_order_id ??
                          activePaymentSession.payments[0]?.payment.gateway_ref}
                      </p>
                    </div>
                  </div>

                  {paymentError ? (
                    <p role="alert" className="mt-3 text-xs font-medium text-danger">
                      {paymentError}
                    </p>
                  ) : null}

                  {paymentSettlement && paymentSettlement.outcome === 'failed' ? (
                    <div className="mt-3 rounded-[8px] border border-danger/30 bg-[#fdf2f3] p-3 text-xs text-danger">
                      <p className="font-semibold">
                        Payment attempt failed. Your order remains reserved (PLACED) for retry.
                      </p>
                      {onRetryOnlinePayment ? (
                        <div className="mt-2">
                          <Button size="sm" disabled={paymentBusy} onClick={onRetryOnlinePayment}>
                            {paymentBusy ? 'Starting retry...' : 'Retry payment'}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : paymentSettlement && paymentSettlement.outcome === 'paid' ? (
                    <p className="mt-3 text-xs font-semibold text-sage-ink">
                      Payment verified via signed callback. Order confirmed.
                    </p>
                  ) : onCompleteSandboxPayment && activePaymentSession.payments[0] ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={paymentBusy}
                        onClick={() =>
                          onCompleteSandboxPayment(
                            activePaymentSession.payments[0]!.payment.id,
                            'paid',
                          )
                        }
                      >
                        {paymentBusy ? 'Verifying...' : 'Complete payment (Sandbox)'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={paymentBusy}
                        onClick={() =>
                          onCompleteSandboxPayment(
                            activePaymentSession.payments[0]!.payment.id,
                            'failed',
                          )
                        }
                      >
                        Simulate failed payment
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-6 flex flex-wrap gap-3">
                {onViewOrders ? <Button onClick={onViewOrders}>View order history</Button> : null}
                <Button variant="outline" onClick={onBrowseProducts}>
                  Continue shopping
                </Button>
              </div>
            </section>
          ) : cart.items.length === 0 && selectedStitchRequestIds.length === 0 ? (
            <div className="msc-panel mt-8 px-4 py-14 text-center">
              <ShoppingBag size={34} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-wine">
                Your cart is empty
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                Choose a size on any ready-made design to add it to your bag.
              </p>
              <div className="mt-6">
                <Button onClick={onBrowseProducts}>Browse designs</Button>
              </div>
            </div>
          ) : (
            <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1.3fr_0.7fr]">
              <div className="msc-stagger space-y-5">
                {cart.has_issues ? (
                  <div
                    role="alert"
                    className="rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-3 text-xs font-medium text-danger"
                  >
                    Some items in your bag need attention before checkout. Update quantities or
                    remove unavailable items below.
                  </div>
                ) : null}

                {cart.seller_groups.length === 0 && selectedStitchRequestIds.length > 0 ? (
                  <section className="msc-panel">
                    <h2 className="inline-flex items-center gap-2 font-display text-xl font-semibold text-wine">
                      <Scissors size={18} className="text-wine" aria-hidden="true" />
                      <span>Custom stitching checkout</span>
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      Selected accepted quotation(s) are ready to place as custom stitching orders
                      with 50% advance tracking.
                    </p>
                  </section>
                ) : null}

                {cart.seller_groups.map((group) => (
                  <section
                    key={group.shop_id ?? 'unavailable'}
                    data-testid={`cart-seller-group-${group.shop_id ?? 'unavailable'}`}
                    className="overflow-hidden rounded-[5px] border border-line bg-surface shadow-[var(--shadow-card)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-cream px-5 py-3">
                      <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-deep">
                        <Store size={15} className="text-wine" aria-hidden="true" />
                        <span>{group.shop_name}</span>
                      </h2>
                      <p className="text-xs font-semibold text-ink-soft tabular-nums">
                        Shop subtotal: {formatPaise(group.subtotal_paise)}
                      </p>
                    </div>

                    <ul className="divide-y divide-line">
                      {group.items.map((item) => {
                        const safeImg = isSafeImageUrl(item.primary_image_url);
                        const busy = busyVariantId === item.variant_id;
                        const canIncrease =
                          item.available &&
                          item.current_stock > 0 &&
                          item.quantity < item.current_stock &&
                          !busy;
                        const canDecrease = item.available && item.quantity > 1 && !busy;
                        const hasDiscount =
                          item.unit_price_paise !== null &&
                          item.mrp_paise !== null &&
                          item.mrp_paise > item.unit_price_paise;

                        return (
                          <li
                            key={item.id}
                            data-testid={`cart-item-${item.variant_id}`}
                            data-issue={item.issue ?? 'none'}
                            className="flex flex-col gap-4 p-5 sm:flex-row"
                          >
                            <div className="h-[100px] w-[85px] shrink-0 overflow-hidden rounded-[3px] border border-line bg-sage-light">
                              {safeImg ? (
                                <img
                                  src={safeImg}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className={[
                                    'h-full w-full object-cover object-top',
                                    item.available ? '' : 'grayscale',
                                  ].join(' ')}
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center px-2 text-center text-[10px] font-medium text-sage-ink">
                                  {item.available ? 'No photo' : 'Unavailable'}
                                </div>
                              )}
                            </div>

                            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                  {item.available && item.product_id !== null ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenProduct(item.product_id!)}
                                      className="text-left text-xs font-semibold text-wine hover:underline"
                                    >
                                      {item.title}
                                    </button>
                                  ) : (
                                    <p className="text-xs font-semibold text-ink-soft">
                                      {item.title}
                                    </p>
                                  )}

                                  {item.size || item.colour ? (
                                    <p className="mt-1 text-[11px] text-muted">
                                      {[
                                        item.size ? `Size: ${item.size}` : null,
                                        item.colour ? `Colour: ${item.colour}` : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  ) : null}

                                  {item.unit_price_paise !== null ? (
                                    <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
                                      <span className="text-[13px] font-bold text-deep">
                                        {formatPaise(item.unit_price_paise)} each
                                      </span>
                                      {hasDiscount && item.mrp_paise !== null ? (
                                        <span className="text-[10px] text-muted line-through">
                                          {formatPaise(item.mrp_paise)}
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : null}

                                  {item.issue ? (
                                    <p className="mt-2 text-xs font-medium text-danger">
                                      {issueMessage(item.issue, item.current_stock)}
                                    </p>
                                  ) : (
                                    <p className="mt-1.5 text-[11px] text-sage-ink tabular-nums">
                                      In stock ({item.current_stock} available)
                                    </p>
                                  )}
                                </div>

                                <div className="text-right tabular-nums">
                                  <p className="text-sm font-bold text-deep">
                                    {item.line_total_paise !== null
                                      ? formatPaise(item.line_total_paise)
                                      : '—'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <div
                                    role="group"
                                    aria-label={`Quantity for ${item.title}`}
                                    className="inline-flex items-center gap-2"
                                  >
                                    <button
                                      type="button"
                                      aria-label={`Decrease quantity of ${item.title}`}
                                      disabled={!canDecrease}
                                      onClick={() =>
                                        onUpdateQuantity(item.variant_id, item.quantity - 1)
                                      }
                                      className="inline-flex h-[25px] w-[25px] items-center justify-center rounded-[3px] bg-sage-light text-deep transition hover:bg-wine hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Minus size={12} aria-hidden="true" />
                                    </button>
                                    <span className="min-w-[20px] text-center text-xs font-bold tabular-nums text-deep">
                                      {item.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Increase quantity of ${item.title}`}
                                      disabled={!canIncrease}
                                      onClick={() =>
                                        onUpdateQuantity(item.variant_id, item.quantity + 1)
                                      }
                                      className="inline-flex h-[25px] w-[25px] items-center justify-center rounded-[3px] bg-sage-light text-deep transition hover:bg-wine hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Plus size={12} aria-hidden="true" />
                                    </button>
                                  </div>

                                  {item.issue === 'insufficient_stock' && item.current_stock > 0 ? (
                                    <Button
                                      variant="soft"
                                      size="sm"
                                      disabled={busy}
                                      onClick={() =>
                                        onUpdateQuantity(item.variant_id, item.current_stock)
                                      }
                                    >
                                      Update to {item.current_stock}
                                    </Button>
                                  ) : null}
                                </div>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onRemoveItem(item.variant_id)}
                                  aria-label={`Remove ${item.title} from cart`}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-wine underline underline-offset-2 disabled:opacity-50"
                                >
                                  <Trash2 size={12} aria-hidden="true" />
                                  <span>{busy ? 'Removing...' : 'Remove'}</span>
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>

              <aside aria-label="Order summary" className="msc-panel lg:sticky lg:top-24">
                <h2 className="font-display text-[22px] font-semibold text-wine">Order summary</h2>

                <dl className="mt-5 space-y-3 border-b border-line pb-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-ink-soft">MRP total</dt>
                    <dd className="font-medium tabular-nums text-ink">
                      {formatPaise(cart.mrp_total_paise)}
                    </dd>
                  </div>
                  {cart.savings_paise > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-sage-ink">
                      <dt>Savings vs MRP</dt>
                      <dd className="font-semibold tabular-nums">
                        −{formatPaise(cart.savings_paise)}
                      </dd>
                    </div>
                  ) : null}
                  {activeOffer ? (
                    <div
                      data-testid="cart-offer-discount"
                      className="flex items-start justify-between gap-2 text-sage-ink"
                    >
                      <dt className="min-w-0">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Tag size={13} aria-hidden="true" />
                          <span>
                            {activeOffer.is_automatic
                              ? `Auto offer (${activeOffer.code})`
                              : `Coupon (${activeOffer.code})`}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] text-muted">
                          Funded by {activeOffer.funded_by === 'seller' ? 'seller' : 'platform'}
                        </span>
                      </dt>
                      <dd className="shrink-0 font-semibold tabular-nums">
                        −{formatPaise(activeOffer.discount_paise)}
                      </dd>
                    </div>
                  ) : null}
                  {priceBreakdown ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-ink-soft">Delivery charge</dt>
                        <dd
                          data-testid="cart-delivery"
                          className="font-medium tabular-nums text-ink"
                        >
                          {priceBreakdown.delivery_paise === 0
                            ? 'Free'
                            : formatPaise(priceBreakdown.delivery_paise)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-ink-soft">GST (per-item rate)</dt>
                        <dd data-testid="cart-tax" className="font-medium tabular-nums text-ink">
                          {formatPaise(priceBreakdown.tax_paise)}
                        </dd>
                      </div>
                    </>
                  ) : null}
                </dl>

                {onCouponInputChange && onApplyCoupon ? (
                  <div className="mt-4 border-b border-line pb-4">
                    <label
                      htmlFor="cart-coupon-input"
                      className="block text-xs font-semibold text-ink-soft"
                    >
                      Apply coupon code
                    </label>
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        onApplyCoupon();
                      }}
                    >
                      <input
                        id="cart-coupon-input"
                        type="text"
                        value={couponInput}
                        onChange={(e) => onCouponInputChange(e.target.value)}
                        placeholder="e.g. SAVE10"
                        maxLength={32}
                        className="min-w-0 flex-1 rounded-[8px] border border-line bg-cream px-3 py-2 text-xs uppercase text-deep placeholder:normal-case placeholder:text-muted focus-visible:border-wine focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine"
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        disabled={offerBusy || couponInput.trim().length === 0}
                      >
                        {offerBusy ? 'Checking...' : 'Apply'}
                      </Button>
                    </form>

                    {offerError ? (
                      <p role="alert" className="mt-2 text-xs font-medium text-danger">
                        {offerError}
                      </p>
                    ) : null}

                    {activeRejectedCoupon ? (
                      <p
                        role="alert"
                        data-testid="cart-coupon-rejection"
                        className="mt-2 text-xs font-medium text-danger"
                      >
                        {activeRejectedCoupon.code}: {activeRejectedCoupon.message}
                      </p>
                    ) : null}

                    {activeOffer && !activeOffer.is_automatic && onRemoveCoupon ? (
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-sage-ink">
                          {activeOffer.code} applied
                        </span>
                        <button
                          type="button"
                          onClick={onRemoveCoupon}
                          className="font-semibold text-danger underline-offset-2 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-4 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-sm font-semibold text-deep">
                    {priceBreakdown ? 'Order total' : activeOffer ? 'Estimated total' : 'Subtotal'}
                  </span>
                  <span data-testid="cart-subtotal" className="text-2xl font-bold text-deep">
                    {formatPaise(displayTotalPaise)}
                  </span>
                </div>

                <p className="mt-2 text-xs text-muted">
                  {priceBreakdown
                    ? 'Subtotal − discount + delivery + GST computed from live platform settings.'
                    : 'Prices are fetched live. Delivery charges and applicable tax are calculated at checkout.'}
                </p>

                <Button
                  fullWidth
                  className="mt-6"
                  disabled={!cart.can_checkout && selectedStitchRequestIds.length === 0}
                  onClick={onProceedToCheckout}
                >
                  {cart.has_issues ? 'Resolve cart issues to checkout' : 'Proceed to checkout'}
                </Button>

                {checkoutOpen ? (
                  <section
                    data-testid="checkout-panel"
                    aria-label="Checkout details"
                    className="msc-reveal mt-5 space-y-4 border-t border-line pt-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-deep">
                        Delivery &amp; split review
                      </h3>
                      {onCloseCheckout ? (
                        <button
                          type="button"
                          onClick={onCloseCheckout}
                          className="text-xs font-medium text-muted hover:text-deep"
                        >
                          Hide
                        </button>
                      ) : null}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                          <MapPin size={13} aria-hidden="true" />
                          <span>Delivery address</span>
                        </p>
                        {onManageAddresses ? (
                          <button
                            type="button"
                            onClick={onManageAddresses}
                            className="text-xs font-semibold text-wine hover:underline"
                          >
                            Manage addresses
                          </button>
                        ) : null}
                      </div>

                      {addresses.length > 0 ? (
                        <div className="mt-2 space-y-2">
                          {addresses.map((addr) => (
                            <label
                              key={addr.id}
                              className={[
                                'flex cursor-pointer items-start gap-2 rounded-[8px] border p-2.5 text-xs transition',
                                selectedAddressId === addr.id
                                  ? 'border-wine bg-cream'
                                  : 'border-line bg-surface hover:border-wine/40',
                              ].join(' ')}
                            >
                              <input
                                type="radio"
                                name="checkout-address"
                                checked={selectedAddressId === addr.id}
                                onChange={() => onSelectAddress?.(addr.id)}
                                className="mt-0.5 accent-[#722f37]"
                              />
                              <span className="min-w-0">
                                <span className="block font-semibold text-deep">
                                  {addr.label}
                                  {addr.is_default ? ' · Default' : ''}
                                </span>
                                <span className="block text-ink-soft">
                                  {addr.line1}, {addr.city} — {addr.pincode}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-danger">
                          Add a delivery address in your account before placing an order.
                        </p>
                      )}
                    </div>

                    {acceptedStitchRequests.length > 0 && onToggleStitchRequest ? (
                      <div>
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                          <Scissors size={13} aria-hidden="true" />
                          <span>Accepted stitching quotes</span>
                        </p>
                        <div className="mt-2 space-y-2">
                          {acceptedStitchRequests.map((entry) => {
                            const checked = selectedStitchRequestIds.includes(
                              entry.stitch_request.id,
                            );
                            const quote =
                              entry.quotations?.find((q) => q.status === 'accepted') ??
                              entry.latest_quotation;
                            return (
                              <label
                                key={entry.stitch_request.id}
                                className="flex cursor-pointer items-start gap-2 rounded-[8px] border border-line bg-cream p-2.5 text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleStitchRequest(entry.stitch_request.id)}
                                  className="mt-0.5 accent-[#722f37]"
                                />
                                <span>
                                  <span className="block font-semibold text-deep tabular-nums">
                                    Quote #{entry.stitch_request.id} ·{' '}
                                    {quote ? formatPaise(quote.price_paise) : ''}
                                  </span>
                                  <span className="block text-muted">
                                    Tailor:{' '}
                                    {entry.tailor?.name ?? `#${entry.stitch_request.tailor_id}`}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {orderPreview && orderPreview.splits.length > 0 ? (
                      <div className="space-y-2 rounded-[8px] border border-line bg-cream p-3 text-xs">
                        <p className="font-semibold text-deep">
                          {orderPreview.splits.length === 1
                            ? '1 order to be placed (PLACED)'
                            : `Split into ${orderPreview.splits.length} seller/tailor orders (PLACED)`}
                        </p>
                        {orderPreview.splits.map((split, idx) => (
                          <div
                            key={`${split.kind}-${split.shop_id ?? split.stitch_request_id ?? idx}`}
                            className="flex items-center justify-between gap-2 text-ink-soft tabular-nums"
                          >
                            <span className="truncate">
                              {split.kind === 'stitching'
                                ? `Tailor: ${split.tailor_name ?? 'Approved tailor'}`
                                : (split.shop_name ?? 'Approved shop')}
                            </span>
                            <span className="shrink-0 font-semibold text-deep">
                              {formatPaise(split.total_paise)}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between border-t border-line pt-2 font-bold text-deep tabular-nums">
                          <span>Payable total</span>
                          <span>{formatPaise(orderPreview.total_paise)}</span>
                        </div>
                      </div>
                    ) : null}

                    {onSelectPaymentMethod ? (
                      <div data-testid="checkout-payment-methods" className="space-y-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                          <CreditCard size={13} aria-hidden="true" />
                          <span>Payment method</span>
                        </p>
                        <div className="space-y-1.5">
                          {PAYMENT_METHOD_OPTIONS.map((opt) => {
                            const codBlocked =
                              opt.id === 'cod' &&
                              orderPreview !== null &&
                              !orderPreview.cod_allowed;
                            const checked = selectedPaymentMethod === opt.id;
                            return (
                              <label
                                key={opt.id}
                                className={[
                                  'flex items-start gap-2 rounded-[8px] border p-2.5 text-xs transition',
                                  codBlocked
                                    ? 'cursor-not-allowed border-line bg-cream/60 opacity-60'
                                    : checked
                                      ? 'cursor-pointer border-wine bg-cream'
                                      : 'cursor-pointer border-line bg-surface hover:border-wine/40',
                                ].join(' ')}
                              >
                                <input
                                  type="radio"
                                  name="checkout-payment-method"
                                  value={opt.id}
                                  disabled={codBlocked}
                                  checked={checked}
                                  onChange={() => onSelectPaymentMethod(opt.id)}
                                  className="mt-0.5 accent-[#722f37]"
                                />
                                <span className="min-w-0">
                                  <span className="block font-semibold text-deep">{opt.label}</span>
                                  <span className="block text-[11px] text-muted">
                                    {codBlocked
                                      ? 'Unavailable for custom stitching or totals above the COD limit'
                                      : opt.hint}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        {selectedPaymentMethod === 'upi' && onUpiHandleChange ? (
                          <input
                            type="text"
                            value={upiHandle}
                            onChange={(e) => onUpiHandleChange(e.target.value)}
                            placeholder="Optional UPI ID (e.g. name@upi)"
                            aria-label="Optional UPI ID"
                            className="w-full rounded-[8px] border border-line bg-cream px-3 py-2 text-xs text-deep placeholder:text-muted focus-visible:border-wine focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine"
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {checkoutError ? (
                      <p role="alert" className="text-xs font-medium text-danger">
                        {checkoutError}
                      </p>
                    ) : null}

                    {onPlaceOrder ? (
                      <Button
                        fullWidth
                        disabled={checkoutBusy || selectedAddressId === null}
                        onClick={onPlaceOrder}
                      >
                        {checkoutBusy ? 'Placing order...' : 'Place order'}
                      </Button>
                    ) : null}
                  </section>
                ) : null}
              </aside>
            </div>
          )}
        </Container>
      </main>

      <MobileBottomNav
        activeId="cart"
        cartCount={cart.item_count}
        onHome={() => onNavigate('home')}
        onShop={onBrowseProducts}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={onOpenAccount}
      />

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Shop', href: '#products', onClick: onBrowseProducts },
          { label: 'Wishlist', href: '#wishlist', onClick: () => onNavigate('wishlist') },
          { label: 'Account', href: '#account', onClick: onOpenAccount },
        ]}
      />
    </div>
  );
}
