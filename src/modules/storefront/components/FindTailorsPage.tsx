import { MapPin, Scissors, Search, Store } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  type NavItem,
  ResponsiveGrid,
} from '../../../shared/ui/index.ts';
import type { PublicSellerDirectoryItem } from '../../sellers/schema/seller.schema.ts';
import type { TailorProfileView } from '../../tailors/service/tailor.service.ts';

export interface FindTailorsPageViewProps {
  navItems: NavItem[];
  tailors: TailorProfileView[];
  sellers: PublicSellerDirectoryItem[];
  loading?: boolean;
  errorMessage?: string | null;
  cartCount: number;
  headerActionLabel: string;
  headerActionVariant?: 'primary' | 'outline';
  headerUserName?: string | null;
  onHeaderCartClick?: () => void;
  onHeaderAction: () => void;
  onNavigate: (id: string) => void;
  onOpenStudio: (tailorId?: number) => void;
  onBrowseShop: () => void;
}

export function FindTailorsPageView({
  navItems,
  tailors,
  sellers,
  loading = false,
  errorMessage = null,
  cartCount,
  headerActionLabel,
  headerActionVariant = 'primary',
  headerUserName,
  onHeaderCartClick,
  onHeaderAction,
  onNavigate,
  onOpenStudio,
  onBrowseShop,
}: FindTailorsPageViewProps) {
  const [query, setQuery] = useState('');
  const [activeType, setActiveType] = useState<'all' | 'tailors' | 'sellers'>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price' | 'turnaround'>('featured');

  const filteredTailors = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tailors.filter((t) => {
      if (!q) return true;
      const services = t.services.map((s) => s.garment_type).join(' ');
      return `${t.name} ${t.tailor.service_area} ${services}`.toLowerCase().includes(q);
    });
    if (sortBy === 'turnaround') {
      return [...list].sort((a, b) => a.tailor.turnaround_days - b.tailor.turnaround_days);
    }
    if (sortBy === 'price') {
      const minPrice = (item: TailorProfileView) =>
        item.services.length > 0
          ? Math.min(...item.services.map((s) => s.base_price_paise))
          : Number.MAX_SAFE_INTEGER;
      return [...list].sort((a, b) => minPrice(a) - minPrice(b));
    }
    return list;
  }, [query, sortBy, tailors]);

  const sellerShops = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sellers
      .flatMap((seller) =>
        seller.shops.map((shop) => ({
          ...shop,
          legal_name: seller.legal_name,
        })),
      )
      .filter((s) => {
        if (!q) return true;
        return `${s.name} ${s.legal_name} ${s.city} ${s.address}`.toLowerCase().includes(q);
      });
  }, [query, sellers]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header
        navItems={navItems}
        activeNavId="tailors"
        onNavigate={onNavigate}
        actionLabel={headerActionLabel}
        actionVariant={headerActionVariant}
        userName={headerUserName}
        cartCount={onHeaderCartClick ? cartCount : undefined}
        onCartClick={onHeaderCartClick}
        onAction={onHeaderAction}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <Container className="py-8 md:py-11">
          <div>
            <p className="msc-eyebrow">Meet your maker</p>
            <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-wine md:text-[38px]">
              Find your perfect tailor &amp; boutique
            </h1>
            <p className="mt-2 max-w-2xl text-[12px] text-muted">
              Discover verified independent tailors and women&apos;s fashion boutiques ready for
              ready-to-wear shopping and custom stitching.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, city, or service..."
                aria-label="Search tailors and sellers"
                className="w-full rounded-[8px] border border-line bg-surface py-2.5 pl-9 pr-3 text-xs text-ink placeholder:text-muted focus:border-sage focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine"
              />
            </div>

            <div role="tablist" aria-label="Filter directory" className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${filteredTailors.length + sellerShops.length})` },
                  { id: 'tailors', label: `Tailors (${filteredTailors.length})` },
                  { id: 'sellers', label: `Boutiques (${sellerShops.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeType === tab.id}
                  onClick={() => setActiveType(tab.id)}
                  className={[
                    'rounded-[8px] px-3 py-2 text-xs font-semibold transition',
                    activeType === tab.id
                      ? 'bg-wine text-white'
                      : 'border border-line bg-surface text-ink-soft hover:border-wine/40',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Sort tailors"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'featured' | 'price' | 'turnaround')}
              className="rounded-[8px] border border-line bg-surface px-3 py-2.5 text-xs text-ink focus:border-sage focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price">Lowest starting price</option>
              <option value="turnaround">Fastest turnaround</option>
            </select>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-6 rounded-[8px] border border-danger/30 bg-[#fdf2f3] px-4 py-3 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {loading ? (
            <div className="msc-panel mt-6 py-12 text-center text-sm text-muted">
              Loading approved tailors and boutiques...
            </div>
          ) : (
            <div className="mt-7 space-y-10">
              {activeType !== 'sellers' ? (
                <section aria-labelledby="directory-tailors-heading">
                  <div className="mb-4 flex items-center gap-2">
                    <Scissors size={18} className="text-wine" aria-hidden="true" />
                    <h2
                      id="directory-tailors-heading"
                      className="font-display text-2xl font-semibold text-deep"
                    >
                      Verified tailors
                    </h2>
                  </div>

                  {filteredTailors.length === 0 ? (
                    <div className="msc-panel py-10 text-center text-sm text-muted">
                      No approved tailors match your search right now.
                    </div>
                  ) : (
                    <ResponsiveGrid columns={3}>
                      {filteredTailors.map((item) => {
                        const startingPaise =
                          item.services.length > 0
                            ? Math.min(...item.services.map((s) => s.base_price_paise))
                            : null;
                        return (
                          <article
                            key={item.tailor.id}
                            className="flex min-w-0 flex-col rounded-[5px] border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-hover)]"
                          >
                            <div className="flex items-center gap-3.5">
                              <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-sage-light font-display text-xl font-bold text-wine">
                                {(item.name || 'T').slice(0, 1).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <h3 className="truncate font-display text-lg font-semibold text-wine">
                                  {item.name}
                                </h3>
                                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                                  <MapPin size={12} aria-hidden="true" />
                                  <span className="truncate">{item.tailor.service_area}</span>
                                </p>
                              </div>
                            </div>

                            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                              {item.services.length > 0
                                ? item.services.map((s) => s.garment_type).join(' · ')
                                : 'Custom stitching & alterations'}
                            </p>

                            <div className="mt-3 flex items-baseline justify-between gap-2">
                              <span className="text-sm font-bold text-[#4a292f] tabular-nums">
                                {startingPaise !== null
                                  ? `From ${formatPaise(startingPaise)}`
                                  : 'Quote on request'}
                              </span>
                              <span className="msc-pill">
                                {item.tailor.turnaround_days}d turnaround
                              </span>
                            </div>

                            <div className="mt-auto pt-4">
                              <Button
                                size="sm"
                                fullWidth
                                onClick={() => onOpenStudio(item.tailor.id)}
                              >
                                Request custom stitching
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </ResponsiveGrid>
                  )}
                </section>
              ) : null}

              {activeType !== 'tailors' ? (
                <section aria-labelledby="directory-sellers-heading">
                  <div className="mb-4 flex items-center gap-2">
                    <Store size={18} className="text-wine" aria-hidden="true" />
                    <h2
                      id="directory-sellers-heading"
                      className="font-display text-2xl font-semibold text-wine"
                    >
                      Independent boutiques &amp; sellers
                    </h2>
                  </div>

                  {sellerShops.length === 0 ? (
                    <div className="msc-panel py-10 text-center text-sm text-muted">
                      No approved boutiques match your search right now.
                    </div>
                  ) : (
                    <ResponsiveGrid columns={3}>
                      {sellerShops.map((shop) => (
                        <article
                          key={shop.id}
                          className="flex min-w-0 flex-col rounded-[5px] border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-hover)]"
                        >
                          <div className="flex items-center gap-3.5">
                            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-wine/10 font-display text-xl font-bold text-wine">
                              {shop.name.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h3 className="truncate font-display text-lg font-semibold text-wine">
                                {shop.name}
                              </h3>
                              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                                <MapPin size={12} aria-hidden="true" />
                                <span className="truncate">{shop.city}</span>
                              </p>
                            </div>
                          </div>

                          <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-ink-soft">
                            {shop.address}
                          </p>

                          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-deep tabular-nums">
                              {shop.active_product_count} active design
                              {shop.active_product_count === 1 ? '' : 's'}
                            </span>
                            <span className="msc-pill">Verified shop</span>
                          </div>

                          <div className="mt-auto pt-4">
                            <Button variant="outline" size="sm" fullWidth onClick={onBrowseShop}>
                              Explore collections
                            </Button>
                          </div>
                        </article>
                      ))}
                    </ResponsiveGrid>
                  )}
                </section>
              ) : null}
            </div>
          )}
        </Container>
      </main>

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Collections', href: '#products', onClick: () => onNavigate('products') },
          { label: 'Custom Studio', href: '#studio', onClick: () => onNavigate('studio') },
        ]}
      />
    </div>
  );
}
