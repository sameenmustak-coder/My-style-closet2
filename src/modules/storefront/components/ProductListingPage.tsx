import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Container,
  Footer,
  FormField,
  Header,
  MobileBottomNav,
  type NavItem,
  ProductCard,
  ResponsiveGrid,
  SelectInput,
  TextInput,
} from '../../../shared/ui/index.ts';
import type { SearchPaginationMeta } from '../../catalogue/schema/search.schema.ts';
import type { HomeProductCard } from '../schema/home.schema.ts';
import { SearchBar } from './SearchBar.tsx';

export interface ListingCategoryOption {
  id: number;
  name: string;
  slug: string;
}

export interface ListingFilterState {
  q: string;
  categoryId: number | null;
  minPriceRupees: string;
  maxPriceRupees: string;
  size: string;
  colour: string;
  stitchingOnly: boolean;
  sort: 'newest' | 'price_asc' | 'price_desc' | 'title_asc';
  page: number;
}

export interface ProductListingViewProps {
  navItems: NavItem[];
  products: HomeProductCard[];
  meta: SearchPaginationMeta;
  categories: ListingCategoryOption[];
  availableSizes: string[];
  availableColours: string[];
  filters: ListingFilterState;
  loading?: boolean;
  error?: string | null;
  cartCount: number;
  wishlistCount?: number;
  wishlistIds: number[];
  initialFiltersOpen?: boolean;
  onNavigate: (id: string) => void;
  onOpenAccount: () => void;
  onFilterChange: (patch: Partial<ListingFilterState>) => void;
  onApplySearch: (query: string) => void;
  onClearFilters: () => void;
  onOpenProduct: (productId: number) => void;
  onToggleWishlist: (id: number | string) => void;
  onAddToCart: (id: number | string) => void;
  onBuyNow?: (id: number | string) => void;
}

export function ProductListingView({
  navItems,
  products,
  meta,
  categories,
  availableSizes,
  availableColours,
  filters,
  loading = false,
  error = null,
  cartCount,
  wishlistCount,
  wishlistIds,
  initialFiltersOpen = false,
  onNavigate,
  onOpenAccount,
  onFilterChange,
  onApplySearch,
  onClearFilters,
  onOpenProduct,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
}: ProductListingViewProps) {
  const [filtersOpen, setFiltersOpen] = useState(initialFiltersOpen);

  const selectedCategory =
    filters.categoryId !== null
      ? (categories.find((c) => c.id === filters.categoryId) ?? null)
      : null;

  const hasActiveFilters =
    filters.q.trim().length > 0 ||
    filters.categoryId !== null ||
    filters.minPriceRupees.trim().length > 0 ||
    filters.maxPriceRupees.trim().length > 0 ||
    filters.size.length > 0 ||
    filters.colour.length > 0 ||
    filters.stitchingOnly;

  return (
    <div className="min-h-screen bg-canvas text-ink msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId="products"
        onNavigate={onNavigate}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Login'}
        cartCount={cartCount}
        wishlistCount={wishlistCount ?? wishlistIds.length}
        onCartClick={() => onNavigate('cart')}
        onWishlistClick={() => onNavigate('wishlist')}
        onSearchSubmit={onApplySearch}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <Container className="py-[30px] pb-[70px] md:py-[42px]">
          <button
            type="button"
            onClick={() => onNavigate('categories')}
            className="text-[11px] font-medium text-wine underline underline-offset-4 hover:text-deep"
          >
            ← Back to Categories
          </button>

          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="msc-eyebrow">Shop collections</p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                {selectedCategory ? selectedCategory.name : 'All collections'}
              </h1>
              <p className="mt-1 text-[11px] text-muted">
                Thoughtfully selected pieces from independent boutiques ·{' '}
                <span className="tabular-nums">
                  {meta.total} {meta.total === 1 ? 'design' : 'designs'} found
                </span>
              </p>
            </div>
          </div>

          <div className="my-5 flex flex-wrap items-center justify-between gap-3">
            <SearchBar
              id="listing-search-input"
              value={filters.q}
              onChange={(value) => onFilterChange({ q: value })}
              onSubmit={onApplySearch}
              onClear={() => onFilterChange({ q: '', page: 1 })}
              placeholder="Search this collection"
              className="min-w-[220px] flex-1 max-w-md rounded-[3px] shadow-none"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <label htmlFor="listing-sort" className="text-[11px] font-semibold text-deep">
                  Sort by
                </label>
                <SelectInput
                  id="listing-sort"
                  value={filters.sort}
                  onChange={(e) =>
                    onFilterChange({
                      sort: e.target.value as ListingFilterState['sort'],
                      page: 1,
                    })
                  }
                  className="w-44 py-2 text-[11px]"
                >
                  <option value="newest">Sort: Popularity</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="title_asc">Title: A–Z</option>
                </SelectInput>
              </div>

              <Button
                variant="outline"
                size="sm"
                aria-expanded={filtersOpen}
                aria-controls="listing-filters-panel"
                onClick={() => setFiltersOpen((prev) => !prev)}
              >
                <SlidersHorizontal size={13} aria-hidden="true" />
                Filters
              </Button>
            </div>
          </div>

          <div
            className={
              filtersOpen ? 'mt-5 grid items-start gap-7 lg:grid-cols-[240px_1fr]' : 'mt-5'
            }
          >
            {filtersOpen ? (
              <aside
                id="listing-filters-panel"
                aria-label="Product filters"
                className="msc-panel msc-reveal lg:sticky lg:top-28"
              >
                <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                  <h2 className="font-display text-lg font-semibold text-wine">Filters</h2>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="text-xs font-semibold text-wine underline-offset-4 hover:underline"
                    >
                      Clear all
                    </button>
                  ) : null}
                </div>

                <div className="mt-4 space-y-4">
                  <FormField label="Category" htmlFor="filter-category">
                    <SelectInput
                      id="filter-category"
                      value={filters.categoryId ?? ''}
                      onChange={(e) =>
                        onFilterChange({
                          categoryId: e.target.value ? Number(e.target.value) : null,
                          page: 1,
                        })
                      }
                    >
                      <option value="">All categories</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <div>
                    <p className="text-[11px] font-semibold text-ink">Price range (₹)</p>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <TextInput
                        id="filter-min-price"
                        type="number"
                        min={0}
                        inputMode="numeric"
                        aria-label="Minimum price in rupees"
                        placeholder="Min"
                        value={filters.minPriceRupees}
                        onChange={(e) =>
                          onFilterChange({ minPriceRupees: e.target.value, page: 1 })
                        }
                      />
                      <TextInput
                        id="filter-max-price"
                        type="number"
                        min={0}
                        inputMode="numeric"
                        aria-label="Maximum price in rupees"
                        placeholder="Max"
                        value={filters.maxPriceRupees}
                        onChange={(e) =>
                          onFilterChange({ maxPriceRupees: e.target.value, page: 1 })
                        }
                      />
                    </div>
                  </div>

                  <FormField label="Size" htmlFor="filter-size">
                    <SelectInput
                      id="filter-size"
                      value={filters.size}
                      onChange={(e) => onFilterChange({ size: e.target.value, page: 1 })}
                    >
                      <option value="">Any size</option>
                      {availableSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <FormField label="Colour" htmlFor="filter-colour">
                    <SelectInput
                      id="filter-colour"
                      value={filters.colour}
                      onChange={(e) => onFilterChange({ colour: e.target.value, page: 1 })}
                    >
                      <option value="">Any colour</option>
                      {availableColours.map((colour) => (
                        <option key={colour} value={colour}>
                          {colour}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs font-medium text-ink-soft">
                    <input
                      type="checkbox"
                      checked={filters.stitchingOnly}
                      onChange={(e) => onFilterChange({ stitchingOnly: e.target.checked, page: 1 })}
                      className="h-4 w-4 accent-[#722f37]"
                    />
                    <span>Custom stitching available</span>
                  </label>
                </div>
              </aside>
            ) : null}

            <div>
              {error ? (
                <div
                  role="alert"
                  className="mb-4 rounded-[3px] border border-danger/30 bg-surface px-4 py-3 text-sm text-danger"
                >
                  {error}
                </div>
              ) : null}

              {loading ? (
                <div aria-busy="true">
                  <ResponsiveGrid columns={filtersOpen ? 3 : 4}>
                    {[0, 1, 2, 3, 4, 5].map((slot) => (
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
                  <p className="sr-only">Loading products...</p>
                </div>
              ) : products.length > 0 ? (
                <>
                  <ResponsiveGrid
                    columns={filtersOpen ? 3 : 4}
                    className="msc-stagger"
                    testId="listing-product-grid"
                  >
                    {products.map((product) => (
                      <ProductCard
                        key={product.id}
                        id={product.id}
                        title={product.title}
                        shopName={product.shop_name}
                        pricePaise={product.price_paise}
                        mrpPaise={product.mrp_paise}
                        ratingLabel={
                          product.rating_avg !== null ? product.rating_avg.toFixed(1) : undefined
                        }
                        imageUrl={product.primary_image_url}
                        stitchingAvailable={product.stitching_available}
                        wishlisted={wishlistIds.includes(product.id)}
                        onToggleWishlist={onToggleWishlist}
                        onViewDetails={() => onOpenProduct(product.id)}
                        onAddToCart={onAddToCart}
                        onBuyNow={onBuyNow}
                      />
                    ))}
                  </ResponsiveGrid>

                  {meta.totalPages > 1 ? (
                    <nav
                      aria-label="Pagination"
                      className="mt-8 flex items-center justify-between gap-4 border-t border-line pt-5"
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!meta.hasPrev}
                        onClick={() => onFilterChange({ page: Math.max(1, filters.page - 1) })}
                      >
                        Previous
                      </Button>
                      <span className="text-xs font-medium tabular-nums text-ink-soft">
                        Page {meta.page} of {meta.totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!meta.hasNext}
                        onClick={() => onFilterChange({ page: filters.page + 1 })}
                      >
                        Next
                      </Button>
                    </nav>
                  ) : null}
                </>
              ) : (
                <div className="msc-panel p-10 text-center">
                  <p className="text-sm text-muted">No designs match your selected filters.</p>
                  {hasActiveFilters ? (
                    <Button variant="outline" size="sm" className="mt-4" onClick={onClearFilters}>
                      Clear all filters
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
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
          { label: 'New arrivals', href: '#products', onClick: () => onNavigate('products') },
          { label: 'Custom Studio', href: '#studio', onClick: () => onNavigate('studio') },
        ]}
      />

      <MobileBottomNav
        activeId="products"
        cartCount={cartCount}
        wishlistCount={wishlistCount ?? wishlistIds.length}
        onHome={() => onNavigate('home')}
        onShop={() => onNavigate('categories')}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={() => onNavigate('account')}
      />
    </div>
  );
}
