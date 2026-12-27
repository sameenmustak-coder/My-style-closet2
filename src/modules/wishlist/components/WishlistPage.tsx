import { Heart, Scissors, Trash2 } from 'lucide-react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  MobileBottomNav,
  type NavItem,
  ResponsiveGrid,
} from '../../../shared/ui/index.ts';
import type { WishlistItemView, WishlistUnavailableReason } from '../schema/wishlist.schema.ts';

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

function unavailableLabel(reason: WishlistUnavailableReason | null): string {
  if (reason === 'removed') {
    return 'This product is no longer available.';
  }
  if (reason === 'seller_unavailable') {
    return 'This shop is currently unavailable.';
  }
  return 'This product is currently unavailable.';
}

export interface WishlistPageViewProps {
  navItems: NavItem[];
  items: WishlistItemView[];
  isSignedIn: boolean;
  loading?: boolean;
  error?: string | null;
  cartCount: number;
  busyProductId?: number | null;
  onNavigate: (id: string) => void;
  onOpenAccount: () => void;
  onOpenSignIn: () => void;
  onBrowseProducts: () => void;
  onOpenProduct: (productId: number) => void;
  onRemoveItem: (productId: number) => void;
  onAddToCart: (item: WishlistItemView) => void;
}

export function WishlistPageView({
  navItems,
  items,
  isSignedIn,
  loading = false,
  error = null,
  cartCount,
  busyProductId = null,
  onNavigate,
  onOpenAccount,
  onOpenSignIn,
  onBrowseProducts,
  onOpenProduct,
  onRemoveItem,
  onAddToCart,
}: WishlistPageViewProps) {
  return (
    <div className="min-h-screen bg-cream text-deep msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId="wishlist"
        onNavigate={onNavigate}
        wishlistCount={items.length}
        cartCount={cartCount}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : isSignedIn ? 'Account' : 'Login'}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1}>
        <Container className="msc-page min-h-[65vh] py-8 md:py-[42px]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
                Saved for later
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Your wishlist
              </h1>
              {isSignedIn && !loading ? (
                <p className="mt-1 text-[11px] text-muted tabular-nums">
                  {items.length} {items.length === 1 ? 'saved piece' : 'saved pieces'}
                </p>
              ) : null}
            </div>

            {isSignedIn && items.length > 0 ? (
              <Button variant="outline" size="sm" onClick={onBrowseProducts}>
                Continue shopping
              </Button>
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
              <Heart size={32} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-wine">
                Login to view your wishlist
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                Save your favourite ready-made and custom-stitching designs across visits.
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
              Loading your saved pieces...
            </div>
          ) : items.length === 0 ? (
            <div className="msc-panel mt-8 px-4 py-14 text-center">
              <Heart size={34} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-wine">
                Your wishlist is empty
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                Tap the heart icon on any dress to save it here for later.
              </p>
              <div className="mt-6">
                <Button onClick={onBrowseProducts}>Browse designs</Button>
              </div>
            </div>
          ) : (
            <ResponsiveGrid columns={4} className="msc-stagger mt-7" testId="wishlist-grid">
              {items.map((item) => {
                const safeImage = isSafeImageUrl(item.primary_image_url);
                const busy = busyProductId === item.product_id;
                const hasDiscount =
                  item.available &&
                  item.price_paise !== null &&
                  item.mrp_paise !== null &&
                  item.mrp_paise > item.price_paise;

                return (
                  <article
                    key={item.id}
                    data-testid={`wishlist-item-${item.product_id}`}
                    data-available={item.available ? 'true' : 'false'}
                    className={[
                      'group flex min-w-0 flex-col overflow-hidden rounded-[4px] border border-line bg-surface shadow-[var(--shadow-card)] transition duration-500 ease-[var(--msc-ease-out)] hover:-translate-y-1 hover:shadow-[var(--shadow-hover)]',
                      item.available ? '' : 'opacity-90',
                    ].join(' ')}
                  >
                    <div className="relative h-[220px] w-full overflow-hidden bg-sage-light sm:h-[275px]">
                      {safeImage ? (
                        <img
                          src={safeImage}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className={[
                            'h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]',
                            item.available ? '' : 'grayscale',
                          ].join(' ')}
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-sage-light px-4 text-center">
                          <span className="font-display text-lg font-semibold text-wine">
                            My Style Closet
                          </span>
                          <span className="mt-1 text-xs text-sage-ink">
                            {item.available ? 'Photo coming soon' : 'Unavailable'}
                          </span>
                        </div>
                      )}

                      {!item.available ? (
                        <div className="absolute inset-x-0 bottom-0 bg-deep/85 px-3 py-2 text-center text-[11px] font-semibold text-white">
                          Unavailable
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-1 flex-col p-[14px]">
                      {item.shop_name ? (
                        <p className="truncate text-[10px] text-muted">{item.shop_name}</p>
                      ) : (
                        <p className="truncate text-[10px] text-muted">Saved item</p>
                      )}

                      <h2 className="mt-0.5 line-clamp-2 font-sans text-[12px] font-semibold leading-snug text-wine">
                        {item.title}
                      </h2>

                      {item.available && item.price_paise !== null ? (
                        <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-[13px] font-bold text-deep">
                            {formatPaise(item.price_paise)}
                          </span>
                          {hasDiscount && item.mrp_paise !== null ? (
                            <span className="text-[10px] font-normal text-muted line-through">
                              {formatPaise(item.mrp_paise)}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] font-medium text-danger">
                          {unavailableLabel(item.unavailable_reason)}
                        </p>
                      )}

                      {item.available && !item.in_stock ? (
                        <p className="mt-1 text-[11px] font-medium text-danger">
                          Currently out of stock
                        </p>
                      ) : null}

                      {item.available && item.stitching_available ? (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-sage-ink">
                          <Scissors size={11} aria-hidden="true" />
                          <span>Custom stitching available</span>
                        </p>
                      ) : null}

                      <div className="mt-auto space-y-2 pt-3">
                        {item.available ? (
                          <div className="flex gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 uppercase tracking-[0.4px]"
                              onClick={() => onOpenProduct(item.product_id)}
                            >
                              Details
                            </Button>
                            <Button
                              size="sm"
                              className="flex-1 uppercase tracking-[0.4px]"
                              disabled={!item.in_stock}
                              onClick={() => onAddToCart(item)}
                            >
                              {item.in_stock ? 'Add to cart' : 'Out of stock'}
                            </Button>
                          </div>
                        ) : null}

                        <Button
                          variant="soft"
                          size="sm"
                          fullWidth
                          disabled={busy}
                          onClick={() => onRemoveItem(item.product_id)}
                          aria-label={`Remove ${item.title} from wishlist`}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>{busy ? 'Removing...' : 'Remove'}</span>
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </ResponsiveGrid>
          )}
        </Container>
      </main>

      <MobileBottomNav
        activeId="wishlist"
        wishlistCount={items.length}
        cartCount={cartCount}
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
          { label: 'Account', href: '#account', onClick: onOpenAccount },
        ]}
      />
    </div>
  );
}
