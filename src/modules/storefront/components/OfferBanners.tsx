import { Button, Container, ResponsiveGrid } from '../../../shared/ui/index.ts';
import type { HomeOfferBanner } from '../schema/home.schema.ts';

export interface OfferBannersProps {
  banners: HomeOfferBanner[];
  onNavigateTarget?: (targetUrl: string) => void;
}

const DEFAULT_OFFER_IMAGE = '/src/assets/images/hero_festive_editorial_1798021845747.jpg';

function resolveSafeBannerHref(rawUrl: string | null): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function OfferBanners({ banners, onNavigateTarget }: OfferBannersProps) {
  const lead = banners[0] ?? null;
  const secondary = banners.slice(1);
  const leadHref = lead ? resolveSafeBannerHref(lead.target_url) : '#categories';

  const handleAction = (href: string | null) => {
    if (!href) {
      onNavigateTarget?.('#categories');
      return;
    }
    if (href.startsWith('#')) {
      onNavigateTarget?.(href);
    } else if (typeof window !== 'undefined') {
      window.location.assign(href);
    }
  };

  return (
    <section
      id="offers"
      aria-labelledby="offers-heading"
      className="scroll-mt-24 py-[45px] md:py-[65px]"
    >
      <Container>
        <div className="group grid grid-cols-1 items-center overflow-hidden bg-sage-light md:grid-cols-2">
          <div className="overflow-hidden">
            <img
              src={lead?.image_url || DEFAULT_OFFER_IMAGE}
              alt={lead?.title || 'The Festive Edit collection'}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              className="h-[230px] w-full object-cover object-top transition duration-700 ease-[var(--msc-ease-out)] group-hover:scale-[1.03] md:h-[310px]"
            />
          </div>
          <div className="p-[28px] md:px-[9%] md:py-[35px]">
            <p className="msc-eyebrow">The festive edit</p>
            <h2
              id="offers-heading"
              className="my-2.5 font-display text-[30px] font-semibold leading-tight text-wine md:text-[38px]"
            >
              {lead?.title || 'Make room for a little magic.'}
            </h2>
            <p className="mb-5 text-[12px] leading-[1.9] text-muted">
              Celebrate the moments that matter in pieces chosen with care. Enjoy curated savings on
              selected boutique styles.
            </p>
            {leadHref ? (
              <Button onClick={() => handleAction(leadHref)}>SHOP THE OFFER</Button>
            ) : null}
          </div>
        </div>

        {secondary.length > 0 ? (
          <ResponsiveGrid columns={2} className="msc-stagger mt-6" testId="offer-banners-grid">
            {secondary.map((banner) => {
              const safeHref = resolveSafeBannerHref(banner.target_url);
              const content = (
                <>
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <p className="msc-eyebrow">
                        {banner.is_paid ? 'Boutique spotlight' : 'Seasonal offer'}
                      </p>
                      <h3 className="mt-1.5 font-display text-xl font-semibold text-wine">
                        {banner.title}
                      </h3>
                    </div>
                    {safeHref ? (
                      <span className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-wine underline-offset-4 group-hover:underline">
                        Explore offer →
                      </span>
                    ) : null}
                  </div>
                  <div className="relative hidden w-36 shrink-0 overflow-hidden bg-sage-light sm:block">
                    <img
                      src={banner.image_url}
                      alt={banner.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-top transition duration-700 ease-[var(--msc-ease-out)] group-hover:scale-[1.05]"
                    />
                  </div>
                </>
              );

              const cardClasses =
                'group flex min-w-0 overflow-hidden rounded-[5px] border border-line bg-surface transition duration-500 ease-[var(--msc-ease-out)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-hover)] focus-visible:outline-2 focus-visible:outline-wine';

              return safeHref ? (
                <a
                  key={banner.id}
                  href={safeHref}
                  onClick={(e) => {
                    if (safeHref.startsWith('#') && onNavigateTarget) {
                      e.preventDefault();
                      onNavigateTarget(safeHref);
                    }
                  }}
                  className={cardClasses}
                >
                  {content}
                </a>
              ) : (
                <article key={banner.id} className={cardClasses}>
                  {content}
                </article>
              );
            })}
          </ResponsiveGrid>
        ) : null}
      </Container>
    </section>
  );
}
