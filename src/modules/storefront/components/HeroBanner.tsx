import { ArrowRight } from 'lucide-react';
import { Button } from '../../../shared/ui/index.ts';

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_festive_editorial_1798021845747.jpg';

export interface HeroBannerProps {
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: (query: string) => void;
  onSearchClear?: () => void;
  onExplore: () => void;
  onExploreNew?: () => void;
  onOpenStudio?: () => void;
}

export function HeroBanner({ onExplore, onExploreNew, onOpenStudio }: HeroBannerProps) {
  return (
    <section
      id="home"
      aria-labelledby="hero-heading"
      className="relative flex min-h-[440px] w-full scroll-mt-24 items-center overflow-hidden bg-[#261518] text-white md:min-h-[470px]"
    >
      <img
        src={HERO_BANNER_IMAGE}
        alt="Editorial women's fashion showcase from independent boutiques"
        referrerPolicy="no-referrer"
        className="msc-hero-media absolute inset-0 h-full w-full object-cover object-[60%_center] md:object-[center_35%]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(90deg,#261518d9_0%,#26151880_48%,transparent_100%)]"
      />

      <div className="relative z-10 mx-auto w-[calc(100%-24px)] max-w-[1180px] sm:w-[92%]">
        <div className="msc-hero-stagger max-w-[520px] py-[55px] md:py-[70px]">
          <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage">
            A wardrobe that feels like you
          </p>
          <h1
            id="hero-heading"
            className="my-[17px] font-display text-[40px] font-semibold leading-[1.08] text-white md:text-[clamp(38px,5vw,64px)]"
          >
            STYLE THAT SPEAKS YOUR ELEGANCE
          </h1>
          <p className="mb-[25px] max-w-[410px] text-[12px] leading-[1.9] text-[#f4e9e4] md:text-[13px]">
            Discover outfits that make every moment special. Explore handpicked looks from boutiques
            and independent designers.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="light" onClick={onExplore}>
              SHOP NOW
            </Button>
            <Button
              variant="outline"
              className="border-white text-white hover:bg-white/15"
              onClick={onExploreNew ?? onOpenStudio ?? onExplore}
            >
              <span>EXPLORE COLLECTION</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
