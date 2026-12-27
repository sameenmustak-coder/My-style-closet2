import { Heart, Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';

export interface MobileBottomNavProps {
  activeId?: string;
  cartCount?: number;
  wishlistCount?: number;
  onHome: () => void;
  onShop: () => void;
  onWishlist: () => void;
  onCart: () => void;
  onProfile: () => void;
}

export function MobileBottomNav({
  activeId,
  cartCount = 0,
  wishlistCount = 0,
  onHome,
  onShop,
  onWishlist,
  onCart,
  onProfile,
}: MobileBottomNavProps) {
  const itemClass = (isActive: boolean) =>
    [
      'relative grid justify-items-center gap-0.5 px-2 py-1 text-[10px] font-medium transition duration-200 ease-[var(--msc-ease-out)] active:scale-95 focus-visible:outline-2 focus-visible:outline-wine',
      isActive ? 'font-bold text-wine' : 'text-deep',
    ].join(' ');

  return (
    <nav
      aria-label="Quick mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-line bg-surface py-2 pb-[calc(9px+env(safe-area-inset-bottom))] shadow-[0_-3px_15px_#0001] md:hidden"
    >
      <button type="button" onClick={onHome} className={itemClass(activeId === 'home')}>
        <Home size={18} aria-hidden="true" />
        <span>Home</span>
      </button>
      <button
        type="button"
        onClick={onShop}
        className={itemClass(activeId === 'categories' || activeId === 'products')}
      >
        <LayoutGrid size={18} aria-hidden="true" />
        <span>Shop</span>
      </button>
      <button type="button" onClick={onWishlist} className={itemClass(activeId === 'wishlist')}>
        <span className="relative">
          <Heart size={18} aria-hidden="true" />
          {wishlistCount > 0 ? (
            <span
              key={wishlistCount}
              className="msc-badge-pop absolute -right-2 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-wine px-0.5 text-[8px] font-bold text-white"
            >
              {wishlistCount}
            </span>
          ) : null}
        </span>
        <span>Saved</span>
      </button>
      <button type="button" onClick={onCart} className={itemClass(activeId === 'cart')}>
        <span className="relative">
          <ShoppingBag size={18} aria-hidden="true" />
          {cartCount > 0 ? (
            <span
              key={cartCount}
              className="msc-badge-pop absolute -right-2 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-wine px-0.5 text-[8px] font-bold text-white"
            >
              {cartCount}
            </span>
          ) : null}
        </span>
        <span>Cart</span>
      </button>
      <button type="button" onClick={onProfile} className={itemClass(activeId === 'account')}>
        <User size={18} aria-hidden="true" />
        <span>Profile</span>
      </button>
    </nav>
  );
}
