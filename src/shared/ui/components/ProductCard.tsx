import { Heart, Scissors } from 'lucide-react';
import { useRef, useState } from 'react';
import { flyImageToBag } from '../motion.ts';
import { formatPaise } from '../tokens.ts';
import { Button } from './Button.tsx';

export interface ProductCardProps {
  id: number | string;
  title: string;
  shopName: string;
  pricePaise: number;
  mrpPaise?: number;
  ratingLabel?: string;
  sizesLabel?: string;
  badgeLabel?: string;
  imageUrl?: string | null;
  imageAlt?: string;
  stitchingAvailable?: boolean;
  wishlisted?: boolean;
  onToggleWishlist?: (id: number | string) => void;
  onViewDetails?: (id: number | string) => void;
  onAddToCart?: (id: number | string) => void;
  onBuyNow?: (id: number | string) => void;
}

export function ProductCard({
  id,
  title,
  shopName,
  pricePaise,
  mrpPaise,
  ratingLabel,
  sizesLabel,
  badgeLabel = 'NEW ARRIVAL',
  imageUrl,
  imageAlt,
  stitchingAvailable = false,
  wishlisted = false,
  onToggleWishlist,
  onViewDetails,
  onAddToCart,
  onBuyNow,
}: ProductCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageBoxRef = useRef<HTMLDivElement>(null);
  const showImage = Boolean(imageUrl) && !imageFailed;
  const hasDiscount = mrpPaise !== undefined && mrpPaise > pricePaise;

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-[4px] border border-line bg-surface transition duration-500 ease-[var(--msc-ease-out)] hover:-translate-y-1 hover:shadow-[var(--shadow-hover)]">
      <div
        ref={imageBoxRef}
        className="relative h-[220px] w-full overflow-hidden bg-sage-light sm:h-[290px]"
      >
        {showImage ? (
          onViewDetails ? (
            <button
              type="button"
              onClick={() => onViewDetails(id)}
              aria-label={`View ${title}`}
              className="block h-full w-full focus-visible:outline-2 focus-visible:outline-wine"
            >
              <img
                src={imageUrl!}
                alt={imageAlt || title}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover object-top transition duration-700 ease-[var(--msc-ease-out)] group-hover:scale-[1.045]"
              />
            </button>
          ) : (
            <img
              src={imageUrl!}
              alt={imageAlt || title}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover object-top transition duration-700 ease-[var(--msc-ease-out)] group-hover:scale-[1.045]"
            />
          )
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sage-light to-[#d8ddce] px-4 text-center">
            <span className="font-display text-lg font-semibold text-wine">My Style Closet</span>
            <span className="mt-1 text-xs text-sage-ink">Photo coming soon</span>
          </div>
        )}

        {badgeLabel ? (
          <span className="pointer-events-none absolute left-[10px] top-[12px] bg-sage px-2 py-[5px] text-[9px] font-semibold uppercase tracking-[0.6px] text-white">
            {badgeLabel}
          </span>
        ) : null}

        {onToggleWishlist ? (
          <button
            type="button"
            aria-label={wishlisted ? `Remove ${title} from wishlist` : `Add ${title} to wishlist`}
            aria-pressed={wishlisted}
            onClick={() => onToggleWishlist(id)}
            className={[
              'absolute right-[12px] top-[12px] inline-flex h-[34px] w-[34px] items-center justify-center rounded-full shadow-[0_3px_10px_#0001] transition duration-150 focus-visible:outline-2 focus-visible:outline-wine',
              wishlisted
                ? 'msc-heart-active bg-wine text-white'
                : 'bg-white text-wine hover:bg-cream hover:text-heart',
            ].join(' ')}
          >
            <Heart size={16} aria-hidden="true" fill={wishlisted ? 'currentColor' : 'none'} />
          </button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <h3 className="line-clamp-2 font-sans text-[11px] font-bold text-wine sm:text-[12px]">
          {onViewDetails ? (
            <button
              type="button"
              onClick={() => onViewDetails(id)}
              className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-wine"
            >
              {title}
            </button>
          ) : (
            title
          )}
        </h3>

        <p className="mt-1 truncate text-[10px] text-muted">by {shopName}</p>

        {ratingLabel ? (
          <p className="mt-1.5 text-[10px] tabular-nums text-[#b27b31]">
            <span aria-hidden="true">★★★★★ </span>
            <span className="text-muted">{ratingLabel}</span>
          </p>
        ) : null}

        <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
          <span className="text-[13px] font-bold text-deep">{formatPaise(pricePaise)}</span>
          {hasDiscount ? (
            <span className="text-[10px] font-normal text-muted line-through">
              {formatPaise(mrpPaise)}
            </span>
          ) : null}
        </div>

        {sizesLabel ? <p className="mt-1 text-[10px] text-muted">Sizes: {sizesLabel}</p> : null}

        {stitchingAvailable ? (
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-sage-ink">
            <Scissors size={11} aria-hidden="true" />
            <span>Custom stitching available</span>
          </p>
        ) : null}

        <div className="mt-auto flex flex-col gap-[7px] pt-3 sm:flex-row">
          {onAddToCart ? (
            <Button
              size="sm"
              className="flex-1 px-2 py-2 text-[9px] uppercase"
              onClick={() => {
                flyImageToBag(imageBoxRef.current, showImage ? imageUrl : null);
                onAddToCart(id);
              }}
            >
              Add to cart
            </Button>
          ) : null}
          {onBuyNow ? (
            <Button
              variant="outline"
              size="sm"
              className="flex-1 px-2 py-2 text-[9px] uppercase"
              onClick={() => onBuyNow(id)}
            >
              Buy now
            </Button>
          ) : onViewDetails ? (
            <Button
              variant="outline"
              size="sm"
              className="flex-1 px-2 py-2 text-[9px] uppercase"
              onClick={() => onViewDetails(id)}
            >
              Details
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
