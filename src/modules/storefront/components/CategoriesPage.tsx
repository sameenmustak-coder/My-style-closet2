import {
  Container,
  Footer,
  Header,
  MobileBottomNav,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { HomeCategoryTile } from '../schema/home.schema.ts';
import { CategoryTiles } from './CategoryTiles.tsx';

const STYLE_TAGS = [
  'Anarkali Suit',
  'Salwar Kameez',
  'Lehenga',
  'Gharara Suit',
  'Kaftan',
  'Co-ord Sets',
  'Mini Dresses',
  'Round Neck Blouse',
  'Backless Blouse',
  'Bridal Lehenga',
  'Mermaid Gown',
  'Pakistani Sharara',
];

export interface CategoriesPageViewProps {
  navItems: NavItem[];
  categories: HomeCategoryTile[];
  cartCount: number;
  wishlistCount?: number;
  headerActionLabel: string;
  headerActionVariant?: 'primary' | 'outline';
  headerUserName?: string | null;
  onHeaderCartClick?: () => void;
  onHeaderWishlistClick?: () => void;
  onHeaderAction: () => void;
  onNavigate: (id: string) => void;
  onSelectCategory: (categoryId: number) => void;
  onSearchTag: (tag: string) => void;
}

export function CategoriesPageView({
  navItems,
  categories,
  cartCount,
  wishlistCount = 0,
  headerActionLabel,
  headerActionVariant = 'primary',
  headerUserName,
  onHeaderCartClick,
  onHeaderWishlistClick,
  onHeaderAction,
  onNavigate,
  onSelectCategory,
  onSearchTag,
}: CategoriesPageViewProps) {
  return (
    <div className="min-h-screen bg-canvas text-ink msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId="categories"
        onNavigate={onNavigate}
        actionLabel={headerActionLabel}
        actionVariant={headerActionVariant}
        userName={headerUserName}
        cartCount={cartCount}
        wishlistCount={wishlistCount}
        onCartClick={onHeaderCartClick ?? (() => onNavigate('cart'))}
        onWishlistClick={onHeaderWishlistClick ?? (() => onNavigate('wishlist'))}
        onSearchSubmit={onSearchTag}
        onAction={onHeaderAction}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <CategoryTiles
          categories={categories}
          selectedCategoryId={null}
          onSelectCategory={(id) => {
            if (id !== null) {
              onSelectCategory(id);
            }
          }}
          eyebrow="Explore the closet"
          heading="All Categories"
          subtitle="Find the pieces that tell your story."
        />

        <Container className="pb-16">
          <div className="mb-5 text-center">
            <h2 className="font-display text-[26px] font-semibold text-wine md:text-[32px]">
              Browse by style
            </h2>
          </div>

          <div className="msc-stagger flex flex-wrap justify-center gap-2">
            {STYLE_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSearchTag(tag)}
                className="rounded-[3px] border border-line bg-surface px-[13px] py-[9px] text-[11px] font-medium text-deep transition duration-300 ease-[var(--msc-ease-out)] hover:-translate-y-[1px] hover:border-wine hover:bg-wine hover:text-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-wine"
              >
                {tag}
              </button>
            ))}
          </div>
        </Container>
      </main>

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          {
            label: 'Shop categories',
            href: '#categories',
            onClick: () => onNavigate('categories'),
          },
          { label: 'New arrivals', href: '#new', onClick: () => onNavigate('products') },
          { label: 'Customised dresses', href: '#studio', onClick: () => onNavigate('studio') },
        ]}
        careLinks={[
          {
            label: 'My orders',
            href: '#account/orders',
            onClick: () => onNavigate('account-orders'),
          },
          { label: 'My account', href: '#account', onClick: () => onNavigate('account') },
          { label: 'Wishlist', href: '#wishlist', onClick: () => onNavigate('wishlist') },
          { label: 'Find Tailors', href: '#tailors', onClick: () => onNavigate('tailors') },
        ]}
      />

      <MobileBottomNav
        activeId="categories"
        cartCount={cartCount}
        wishlistCount={wishlistCount}
        onHome={() => onNavigate('home')}
        onShop={() => onNavigate('categories')}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={() => onNavigate('account')}
      />
    </div>
  );
}
