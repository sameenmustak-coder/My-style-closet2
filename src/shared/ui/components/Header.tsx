import { Heart, Menu, ShoppingBag, User, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from './Button.tsx';
import { Container } from './ResponsiveGrid.tsx';

export interface NavItem {
  id: string;
  label: string;
  href: string;
}

export interface HeaderProps {
  brandHref?: string;
  announcement?: string;
  navItems: NavItem[];
  activeNavId?: string;
  onNavigate?: (id: string) => void;
  actionLabel: string;
  onAction: () => void;
  actionVariant?: 'primary' | 'outline';
  userName?: string | null;
  cartCount?: number;
  wishlistCount?: number;
  onCartClick?: () => void;
  onWishlistClick?: () => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: (value: string) => void;
  onSearchClear?: () => void;
  initialMenuOpen?: boolean;
}

export function Header({
  brandHref = '#top',
  announcement = 'A LITTLE LUXURY, A LOT OF YOU · COMPLIMENTARY DELIVERY ON ORDERS OVER ₹1,999',
  navItems,
  activeNavId,
  onNavigate,
  actionLabel,
  onAction,
  actionVariant = 'primary',
  userName,
  cartCount,
  wishlistCount,
  onCartClick,
  onWishlistClick,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onSearchClear,
  initialMenuOpen = false,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(initialMenuOpen);
  const [localSearch, setLocalSearch] = useState(searchQuery ?? '');
  const firstName = userName ? userName.trim().split(/\s+/)[0] : null;
  const searchValue = searchQuery !== undefined ? searchQuery : localSearch;

  const handleLinkClick = (id: string) => {
    setMenuOpen(false);
    onNavigate?.(id);
  };

  return (
    <div id="top" className="sticky top-0 z-20">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="bg-deep px-3 py-2 text-center text-[10px] font-medium tracking-[1.5px] text-white sm:text-[11px]">
        {announcement}
      </div>
      <header className="border-b border-line bg-[#fffdf9] shadow-[0_3px_18px_#4a292f0b]">
        <Container className="flex min-h-[60px] items-center justify-between gap-2 py-2.5 md:min-h-[74px] md:gap-4 md:py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-deep hover:bg-cream focus-visible:outline-2 focus-visible:outline-wine md:hidden"
            >
              {menuOpen ? (
                <X size={20} aria-hidden="true" />
              ) : (
                <Menu size={20} aria-hidden="true" />
              )}
            </button>

            <a
              href={brandHref}
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  handleLinkClick('home');
                }
              }}
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className="grid h-[35px] w-[35px] shrink-0 place-items-center rounded-full bg-wine font-serif text-[19px] text-white md:h-[42px] md:w-[42px] md:text-[22px]"
              >
                M
              </span>
              <span className="flex flex-col">
                <strong className="font-display text-[16px] font-bold leading-none tracking-[0.4px] text-wine md:text-[20px]">
                  MY STYLE CLOSET
                </strong>
                <small className="mt-0.5 text-[7px] font-medium uppercase tracking-[2px] text-sage md:text-[9px]">
                  THE ART OF DRESSING
                </small>
              </span>
            </a>
          </div>

          <nav
            aria-label="Primary"
            className="hidden min-w-0 flex-1 items-center gap-3.5 lg:gap-[19px] md:flex"
          >
            {navItems.map((item) => {
              const isActive = activeNavId === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      handleLinkClick(item.id);
                    }
                  }}
                  className={[
                    'msc-nav-link shrink-0 whitespace-nowrap py-2 text-[11px] font-semibold transition-colors duration-300',
                    isActive ? 'text-wine' : 'text-deep hover:text-wine',
                  ].join(' ')}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            {onSearchSubmit ? (
              <form
                role="search"
                aria-label="Search styles"
                onSubmit={(e) => {
                  e.preventDefault();
                  onSearchSubmit(searchValue.trim());
                }}
                className="relative hidden lg:block"
              >
                <input
                  type="search"
                  aria-label="Search styles"
                  value={searchValue}
                  onChange={(e) => {
                    setLocalSearch(e.target.value);
                    onSearchChange?.(e.target.value);
                  }}
                  placeholder="Search styles..."
                  className="w-[155px] rounded-[30px] border border-line bg-surface py-2 pl-3.5 pr-7 text-[11px] text-deep placeholder:text-muted transition duration-300 focus:border-wine focus-visible:outline-2 focus-visible:outline-wine xl:w-[175px]"
                />
                {searchValue.length > 0 && onSearchClear ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setLocalSearch('');
                      onSearchClear();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted transition-colors hover:text-wine focus-visible:outline-2 focus-visible:outline-wine"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </form>
            ) : null}

            {onWishlistClick !== undefined ? (
              <button
                type="button"
                onClick={onWishlistClick}
                aria-label={`Wishlist (${wishlistCount ?? 0} saved)`}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-full text-deep transition duration-300 ease-[var(--msc-ease-out)] hover:bg-cream hover:text-wine active:scale-95 focus-visible:outline-2 focus-visible:outline-wine"
              >
                <Heart size={18} aria-hidden="true" />
                <span
                  key={wishlistCount ?? 0}
                  className={[
                    'absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-wine px-1 text-[9px] font-semibold text-white tabular-nums',
                    (wishlistCount ?? 0) > 0 ? 'msc-badge-pop' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {wishlistCount ?? 0}
                </span>
              </button>
            ) : null}

            {onCartClick !== undefined ? (
              <button
                type="button"
                data-msc-bag-target="true"
                onClick={onCartClick}
                aria-label={`Shopping cart (${cartCount ?? 0} items)`}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-full text-deep transition duration-300 ease-[var(--msc-ease-out)] hover:bg-cream hover:text-wine active:scale-95 focus-visible:outline-2 focus-visible:outline-wine"
              >
                <ShoppingBag size={18} aria-hidden="true" />
                <span
                  key={cartCount ?? 0}
                  data-msc-bag-badge="true"
                  className={[
                    'absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-wine px-1 text-[9px] font-semibold text-white tabular-nums',
                    (cartCount ?? 0) > 0 ? 'msc-badge-pop' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {cartCount ?? 0}
                </span>
              </button>
            ) : null}

            {firstName ? (
              <span className="hidden text-[11px] font-medium text-muted xl:inline">
                {firstName}
              </span>
            ) : null}

            <Button size="sm" variant={actionVariant} onClick={onAction}>
              <User size={13} aria-hidden="true" className="hidden sm:inline" />
              <span>{actionLabel}</span>
            </Button>
          </div>
        </Container>

        {menuOpen ? (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="msc-drawer border-t border-line bg-[#fffdf9] px-5 py-3 shadow-[var(--shadow-hover)] md:hidden"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => {
                const isActive = activeNavId === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => {
                      if (onNavigate) {
                        e.preventDefault();
                        handleLinkClick(item.id);
                      }
                    }}
                    className={[
                      'rounded-[3px] px-3 py-2.5 text-xs font-semibold transition-colors',
                      isActive ? 'bg-cream text-wine' : 'text-deep hover:bg-cream hover:text-wine',
                    ].join(' ')}
                  >
                    {item.label}
                  </a>
                );
              })}
              {onWishlistClick !== undefined ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onWishlistClick();
                  }}
                  className="flex items-center gap-2 rounded-[3px] px-3 py-2.5 text-left text-xs font-semibold text-deep hover:bg-cream hover:text-wine"
                >
                  <Heart size={15} aria-hidden="true" />
                  <span>Wishlist ({wishlistCount ?? 0})</span>
                </button>
              ) : null}
              {onCartClick !== undefined ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onCartClick();
                  }}
                  className="flex items-center gap-2 rounded-[3px] px-3 py-2.5 text-left text-xs font-semibold text-deep hover:bg-cream hover:text-wine"
                >
                  <ShoppingBag size={15} aria-hidden="true" />
                  <span>Shopping Cart ({cartCount ?? 0})</span>
                </button>
              ) : null}
            </div>
          </nav>
        ) : null}
      </header>
    </div>
  );
}
