import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  MobileBottomNav,
  Modal,
  type NavItem,
  ProductCard,
  ResponsiveGrid,
} from '../../../shared/ui/index.ts';
import type { TailorProfileView } from '../../tailors/service/tailor.service.ts';
import type { HomePayload, HomeProductCard } from '../schema/home.schema.ts';
import { CategoryTiles } from './CategoryTiles.tsx';
import { HeroBanner } from './HeroBanner.tsx';
import { OfferBanners } from './OfferBanners.tsx';

export const HOME_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'categories', label: 'Categories', href: '#categories' },
  { id: 'new-arrivals', label: 'New Arrivals', href: '#new-arrivals' },
  { id: 'offers', label: 'Offers', href: '#offers' },
  { id: 'featured', label: 'Most-Loved', href: '#featured' },
];

export const EMPTY_HOME_DATA: HomePayload = {
  categories: [],
  featured: [],
  new_arrivals: [],
  offer_banners: [],
};

export interface HomePageViewProps {
  data: HomePayload;
  loading?: boolean;
  loadError?: string | null;
  searchInput: string;
  appliedSearch: string;
  selectedCategoryId: number | null;
  searchResults: HomeProductCard[] | null;
  searchLoading?: boolean;
  activeNav: string;
  wishlistIds: number[];
  cartCount: number;
  notice: string | null;
  selectedProduct: HomeProductCard | null;
  accountModalOpen: boolean;
  initialMenuOpen?: boolean;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: (query: string) => void;
  onSearchClear: () => void;
  onSelectCategory: (categoryId: number | null) => void;
  onNavigate: (id: string) => void;
  onToggleWishlist: (id: number | string) => void;
  onAddToCart: (id: number | string) => void;
  onBuyNow?: (id: number | string) => void;
  onSelectProduct: (product: HomeProductCard | null) => void;
  onSetAccountModalOpen: (open: boolean) => void;
  onDismissNotice: () => void;
  navItems?: NavItem[];
  headerActionLabel?: string;
  headerActionVariant?: 'primary' | 'outline';
  headerUserName?: string | null;
  onHeaderCartClick?: () => void;
  onHeaderWishlistClick?: () => void;
  featuredTailors?: TailorProfileView[];
  onOpenSellerSignup?: () => void;
}

export function HomePageView({
  data,
  loading = false,
  loadError = null,
  searchInput,
  appliedSearch,
  selectedCategoryId,
  searchResults,
  searchLoading = false,
  activeNav,
  wishlistIds,
  cartCount,
  notice,
  selectedProduct,
  accountModalOpen,
  initialMenuOpen = false,
  onSearchInputChange,
  onSearchSubmit,
  onSearchClear,
  onSelectCategory,
  onNavigate,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onSelectProduct,
  onSetAccountModalOpen,
  onDismissNotice,
  navItems = HOME_NAV_ITEMS,
  headerActionLabel,
  headerActionVariant = 'primary',
  headerUserName,
  onHeaderCartClick,
  onHeaderWishlistClick,
}: HomePageViewProps) {
  const isFiltering = appliedSearch.length > 0 || selectedCategoryId !== null;
  const activeCategory = data.categories.find((c) => c.id === selectedCategoryId) ?? null;
  const featuredProducts = isFiltering ? (searchResults ?? []) : data.featured;

  const handleBannerNavigate = (targetUrl: string) => {
    if (targetUrl.startsWith('#')) {
      onNavigate(targetUrl.slice(1));
    }
  };

  const renderProduct = (product: HomeProductCard) => (
    <ProductCard
      key={product.id}
      id={product.id}
      title={product.title}
      shopName={product.shop_name}
      pricePaise={product.price_paise}
      mrpPaise={product.mrp_paise}
      ratingLabel={product.rating_avg !== null ? product.rating_avg.toFixed(1) : undefined}
      imageUrl={product.primary_image_url}
      stitchingAvailable={product.stitching_available}
      wishlisted={wishlistIds.includes(product.id)}
      onToggleWishlist={onToggleWishlist}
      onViewDetails={() => onSelectProduct(product)}
      onAddToCart={onAddToCart}
      onBuyNow={onBuyNow}
    />
  );

  return (
    <div className="min-h-screen bg-canvas text-ink msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId={activeNav}
        onNavigate={onNavigate}
        actionLabel={headerActionLabel ?? (cartCount > 0 ? `Bag (${cartCount})` : 'Login')}
        actionVariant={headerActionVariant}
        userName={headerUserName}
        cartCount={cartCount}
        wishlistCount={wishlistIds.length}
        onCartClick={onHeaderCartClick ?? (() => onNavigate('cart'))}
        onWishlistClick={onHeaderWishlistClick ?? (() => onNavigate('wishlist'))}
        searchQuery={searchInput}
        onSearchChange={onSearchInputChange}
        onSearchSubmit={onSearchSubmit}
        onSearchClear={onSearchClear}
        onAction={() => onSetAccountModalOpen(true)}
        initialMenuOpen={initialMenuOpen}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <HeroBanner
          onExplore={() => onNavigate('categories')}
          onExploreNew={() => onNavigate('new-arrivals')}
          onOpenStudio={() => onNavigate('studio')}
        />

        {(notice || loadError) && (
          <Container className="pt-5">
            {notice ? (
              <div
                role="status"
                className="msc-toast flex items-center justify-between gap-4 rounded-[3px] border border-line bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
              >
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="text-xs font-semibold text-wine underline-offset-2 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {loadError ? (
              <div
                role="alert"
                className="mt-3 rounded-[3px] border border-danger/30 bg-surface px-4 py-3 text-sm text-danger"
              >
                {loadError}
              </div>
            ) : null}
          </Container>
        )}

        <CategoryTiles
          categories={data.categories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={onSelectCategory}
        />

        <section
          id="new-arrivals"
          aria-labelledby="new-arrivals-heading"
          className="scroll-mt-24 bg-section-alt py-[45px] md:py-[65px]"
        >
          <Container>
            <div className="mb-[30px] text-center">
              <p className="msc-eyebrow">Just landed</p>
              <h2
                id="new-arrivals-heading"
                className="my-[7px] font-display text-[29px] font-semibold text-wine md:text-[34px]"
              >
                New Arrivals
              </h2>
              <p className="text-[11px] text-muted">Fresh finds to fall in love with.</p>
            </div>

            {loading ? (
              <div className="space-y-4" aria-busy="true">
                <ResponsiveGrid columns={4}>
                  {[0, 1, 2, 3].map((slot) => (
                    <div
                      key={slot}
                      className="overflow-hidden rounded-[4px] border border-line bg-surface"
                    >
                      <div className="msc-skeleton h-[220px] w-full sm:h-[290px]" />
                      <div className="space-y-2 p-3">
                        <div className="msc-skeleton h-3 w-3/4 rounded" />
                        <div className="msc-skeleton h-2.5 w-1/2 rounded" />
                        <div className="msc-skeleton h-3.5 w-1/3 rounded" />
                      </div>
                    </div>
                  ))}
                </ResponsiveGrid>
                <p className="sr-only">Loading new arrivals...</p>
              </div>
            ) : data.new_arrivals.length > 0 ? (
              <ResponsiveGrid columns={4} className="msc-stagger" testId="new-arrivals-grid">
                {data.new_arrivals.slice(0, 4).map(renderProduct)}
              </ResponsiveGrid>
            ) : (
              <div className="rounded-[5px] border border-line bg-surface px-6 py-8 text-center text-sm text-muted">
                New arrivals will appear here as approved sellers publish designs.
              </div>
            )}

            <div className="mt-7 text-center">
              <Button variant="outline" onClick={() => onNavigate('products')}>
                VIEW ALL NEW ARRIVALS
              </Button>
            </div>
          </Container>
        </section>

        <OfferBanners banners={data.offer_banners} onNavigateTarget={handleBannerNavigate} />

        <section
          id="featured"
          aria-labelledby="featured-heading"
          className="scroll-mt-24 pb-[55px] pt-[15px] md:pb-[65px]"
        >
          <Container>
            <div className="mb-[30px] text-center">
              <p className="msc-eyebrow">
                {isFiltering ? 'Filtered catalogue results' : 'Chosen for you'}
              </p>
              <h2
                id="featured-heading"
                className="my-[7px] font-display text-[29px] font-semibold text-wine md:text-[34px]"
              >
                {isFiltering
                  ? activeCategory
                    ? activeCategory.name
                    : `Results for "${appliedSearch}"`
                  : 'Most-Loved Styles'}
              </h2>
              {isFiltering ? (
                <Button variant="outline" size="sm" className="mt-2" onClick={onSearchClear}>
                  Clear filters
                </Button>
              ) : null}
            </div>

            {loading || searchLoading ? (
              <div className="space-y-4" aria-busy="true">
                <ResponsiveGrid columns={4}>
                  {[0, 1, 2, 3].map((slot) => (
                    <div
                      key={slot}
                      className="overflow-hidden rounded-[4px] border border-line bg-surface"
                    >
                      <div className="msc-skeleton h-[220px] w-full sm:h-[290px]" />
                      <div className="space-y-2 p-3">
                        <div className="msc-skeleton h-3 w-3/4 rounded" />
                        <div className="msc-skeleton h-2.5 w-1/2 rounded" />
                        <div className="msc-skeleton h-3.5 w-1/3 rounded" />
                      </div>
                    </div>
                  ))}
                </ResponsiveGrid>
                <p className="sr-only">Loading designs...</p>
              </div>
            ) : featuredProducts.length > 0 ? (
              <ResponsiveGrid columns={4} className="msc-stagger" testId="featured-product-grid">
                {featuredProducts.slice(0, 8).map(renderProduct)}
              </ResponsiveGrid>
            ) : (
              <div className="rounded-[5px] border border-line bg-surface p-10 text-center">
                <p className="text-sm text-muted">
                  {isFiltering
                    ? 'No designs match your current search.'
                    : 'No featured designs are available yet.'}
                </p>
                {isFiltering ? (
                  <Button variant="outline" size="sm" className="mt-3" onClick={onSearchClear}>
                    Clear filters
                  </Button>
                ) : null}
              </div>
            )}
          </Container>
        </section>
      </main>

      <div id="footer">
        <Footer
          links={[
            { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
            {
              label: 'Shop categories',
              href: '#categories',
              onClick: () => onNavigate('categories'),
            },
            { label: 'New arrivals', href: '#new-arrivals', onClick: () => onNavigate('products') },
            { label: 'Special offers', href: '#offers', onClick: () => onNavigate('offers') },
            {
              label: 'Most-loved styles',
              href: '#featured',
              onClick: () => onNavigate('featured'),
            },
          ]}
          careLinks={[
            {
              label: 'Customised dresses',
              href: '#main-content',
              onClick: () => onNavigate('studio'),
            },
            {
              label: 'My orders',
              href: '#main-content',
              onClick: () => onNavigate('account-orders'),
            },
            { label: 'My account', href: '#main-content', onClick: () => onNavigate('account') },
            { label: 'Wishlist', href: '#main-content', onClick: () => onNavigate('wishlist') },
            { label: 'Find Tailors', href: '#main-content', onClick: () => onNavigate('tailors') },
          ]}
        />
      </div>

      <MobileBottomNav
        activeId={activeNav}
        cartCount={cartCount}
        wishlistCount={wishlistIds.length}
        onHome={() => onNavigate('home')}
        onShop={() => onNavigate('categories')}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={() => onNavigate('account')}
      />

      <Modal
        open={selectedProduct !== null}
        title={selectedProduct?.title ?? ''}
        onClose={() => onSelectProduct(null)}
        footer={
          selectedProduct ? (
            <>
              <Button variant="soft" onClick={() => onSelectProduct(null)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  onAddToCart(selectedProduct.id);
                  onSelectProduct(null);
                }}
              >
                Add to cart · {formatPaise(selectedProduct.price_paise)}
              </Button>
            </>
          ) : null
        }
      >
        {selectedProduct ? (
          <div className="grid gap-5 sm:grid-cols-[0.85fr_1.15fr]">
            <div className="aspect-[3/4] overflow-hidden rounded-[4px] bg-sage-light">
              {selectedProduct.primary_image_url ? (
                <img
                  src={selectedProduct.primary_image_url}
                  alt={selectedProduct.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-sage-ink">
                  Photo coming soon
                </div>
              )}
            </div>
            <div>
              <p className="text-xs text-muted">
                {selectedProduct.category_name} · {selectedProduct.shop_name}
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-deep">
                {formatPaise(selectedProduct.price_paise)}{' '}
                {selectedProduct.mrp_paise > selectedProduct.price_paise ? (
                  <span className="text-sm font-normal text-muted line-through">
                    {formatPaise(selectedProduct.mrp_paise)}
                  </span>
                ) : null}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                {selectedProduct.description}
              </p>
              <p className="mt-3 text-xs font-medium text-sage-ink">
                {selectedProduct.stitching_available
                  ? 'Custom stitching available for this design.'
                  : 'Ready-to-wear piece.'}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={accountModalOpen}
        title="Your shopping bag & account"
        onClose={() => onSetAccountModalOpen(false)}
        footer={<Button onClick={() => onSetAccountModalOpen(false)}>Close</Button>}
      >
        <p className="text-sm text-ink-soft">
          Items currently in preview bag: <strong className="tabular-nums">{cartCount}</strong>
        </p>
        <p className="mt-2 text-xs text-muted">
          Sign in or explore collections to manage your saved wardrobe items.
        </p>
      </Modal>
    </div>
  );
}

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

export function HomePage() {
  const [data, setData] = useState<HomePayload>(EMPTY_HOME_DATA);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [searchResults, setSearchResults] = useState<HomeProductCard[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeNav, setActiveNav] = useState('home');
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<HomeProductCard | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/home', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Unable to load the storefront right now.');
        }
        const payload = (await res.json()) as { data: HomePayload };
        setData(payload.data);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setLoadError('Unable to load the storefront right now. Please refresh and try again.');
      })
      .finally(() => {
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const scrollToSection = useCallback((id: string) => {
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const runLiveSearch = useCallback(
    async (query: string, categoryId: number | null) => {
      if (query.length === 0 && categoryId === null) {
        setSearchResults(null);
        return;
      }

      setSearchLoading(true);
      const params = new URLSearchParams();
      if (query.length > 0) {
        params.set('q', query);
      }
      if (categoryId !== null) {
        params.set('category_id', String(categoryId));
      }

      try {
        const res = await fetch(`/api/v1/products/search?${params.toString()}`);
        if (!res.ok) {
          throw new Error('Search failed');
        }
        const payload = (await res.json()) as { data: SearchApiItem[] };
        const shopLookup = new Map<number, string>();
        const categoryLookup = new Map<number, string>();
        for (const cat of data.categories) {
          categoryLookup.set(cat.id, cat.name);
        }
        for (const item of [...data.featured, ...data.new_arrivals]) {
          shopLookup.set(item.shop_id, item.shop_name);
        }

        const mapped: HomeProductCard[] = payload.data.map((item) => {
          const primaryImage = [...item.images].sort((a, b) => a.position - b.position)[0];
          const existing = [...data.featured, ...data.new_arrivals].find((c) => c.id === item.id);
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
            primary_image_url: primaryImage?.url ?? null,
            rating_avg: existing?.rating_avg ?? null,
            rating_count: existing?.rating_count ?? 0,
            in_stock: item.variants.some((v) => v.stock > 0),
            created_at: item.created_at,
          };
        });
        setSearchResults(mapped);
        setLoadError(null);
      } catch {
        setLoadError('Unable to run search right now. Please try again.');
      } finally {
        setSearchLoading(false);
      }
    },
    [data.categories, data.featured, data.new_arrivals],
  );

  const handleSearchSubmit = (query: string) => {
    setAppliedSearch(query);
    scrollToSection('featured');
    void runLiveSearch(query, selectedCategoryId);
  };

  const handleSearchClear = () => {
    setSearchInput('');
    setAppliedSearch('');
    setSelectedCategoryId(null);
    setSearchResults(null);
  };

  const handleSelectCategory = (categoryId: number | null) => {
    setSelectedCategoryId(categoryId);
    scrollToSection('featured');
    void runLiveSearch(appliedSearch, categoryId);
  };

  const handleToggleWishlist = (id: number | string) => {
    const numericId = Number(id);
    setWishlistIds((prev) =>
      prev.includes(numericId) ? prev.filter((item) => item !== numericId) : [...prev, numericId],
    );
  };

  const handleAddToCart = (id: number | string) => {
    const numericId = Number(id);
    const product = [...data.featured, ...data.new_arrivals, ...(searchResults ?? [])].find(
      (p) => p.id === numericId,
    );
    setCartCount((c) => c + 1);
    if (product) {
      setNotice(`${product.title} added to bag`);
    }
  };

  return (
    <HomePageView
      data={data}
      loading={loading}
      loadError={loadError}
      searchInput={searchInput}
      appliedSearch={appliedSearch}
      selectedCategoryId={selectedCategoryId}
      searchResults={searchResults}
      searchLoading={searchLoading}
      activeNav={activeNav}
      wishlistIds={wishlistIds}
      cartCount={cartCount}
      notice={notice}
      selectedProduct={selectedProduct}
      accountModalOpen={accountModalOpen}
      onSearchInputChange={setSearchInput}
      onSearchSubmit={handleSearchSubmit}
      onSearchClear={handleSearchClear}
      onSelectCategory={handleSelectCategory}
      onNavigate={scrollToSection}
      onToggleWishlist={handleToggleWishlist}
      onAddToCart={handleAddToCart}
      onSelectProduct={setSelectedProduct}
      onSetAccountModalOpen={setAccountModalOpen}
      onDismissNotice={() => setNotice(null)}
    />
  );
}
