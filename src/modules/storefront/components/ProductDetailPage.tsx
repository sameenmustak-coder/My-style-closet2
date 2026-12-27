import { Flag, Heart, Scissors, Star, Store, Truck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Container,
  flyImageToBag,
  Footer,
  formatPaise,
  Header,
  MobileBottomNav,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { PublicProductDetail } from '../../catalogue/schema/product.schema.ts';

export interface ProductDetailViewProps {
  navItems: NavItem[];
  product: PublicProductDetail | null;
  loading?: boolean;
  error?: string | null;
  cartCount: number;
  wishlistCount?: number;
  wishlisted: boolean;
  selectedImageIndex: number;
  selectedColour: string | null;
  selectedSize: string | null;
  session?: { user?: { id: number; name?: string }; accessToken?: string } | null;
  onSelectImage: (index: number) => void;
  onSelectColour: (colour: string) => void;
  onSelectSize: (size: string) => void;
  onNavigate: (id: string) => void;
  onBackToListing: () => void;
  onOpenAccount: () => void;
  onToggleWishlist: (productId: number) => void;
  onAddToCart: (product: PublicProductDetail, variantId: number) => void;
  onBuyNow?: (product: PublicProductDetail, variantId: number) => void;
  onRequestStitching: (product: PublicProductDetail) => void;
}

export function ProductDetailView({
  navItems,
  product,
  loading = false,
  error = null,
  cartCount,
  wishlistCount = 0,
  wishlisted,
  selectedImageIndex,
  selectedColour,
  selectedSize,
  session,
  onSelectImage,
  onSelectColour,
  onSelectSize,
  onNavigate,
  onBackToListing,
  onOpenAccount,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onRequestStitching,
}: ProductDetailViewProps) {
  const [mainImageFailed, setMainImageFailed] = useState(false);
  const mainImageBoxRef = useRef<HTMLDivElement>(null);

  const [reviewsList, setReviewsList] = useState<any[]>(product?.reviews ?? []);
  const [ratingStats, setRatingStats] = useState<{
    avg: number | null;
    count: number;
    distribution: Record<number, number>;
  }>(() => {
    const dist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    if (product?.reviews) {
      for (const r of product.reviews) {
        const star = Math.min(5, Math.max(1, r.rating));
        dist[star] = (dist[star] || 0) + 1;
      }
    }
    return {
      avg: product?.rating_avg ?? null,
      count: product?.rating_count ?? 0,
      distribution: dist,
    };
  });
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [reportedReviewIds, setReportedReviewIds] = useState<number[]>([]);
  const [reportingAbuseId, setReportingAbuseId] = useState<number | null>(null);

  useEffect(() => {
    if (!product) return;
    const dist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of product.reviews ?? []) {
      const star = Math.min(5, Math.max(1, r.rating));
      dist[star] = (dist[star] || 0) + 1;
    }
    setReviewsList(product.reviews ?? []);
    setRatingStats({
      avg: product.rating_avg,
      count: product.rating_count,
      distribution: dist,
    });

    if (typeof fetch !== 'undefined') {
      fetch(`/api/v1/reviews/products/${product.id}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (body?.data) {
            setReviewsList(body.data.reviews ?? []);
            setRatingStats({
              avg: body.data.average_rating,
              count: body.data.total_reviews,
              distribution: body.data.rating_distribution,
            });
          }
        })
        .catch(() => {});
    }
  }, [product?.id]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.accessToken) {
      setReviewError('Only verified buyers can review. Please sign in to continue.');
      return;
    }
    if (!product) return;
    setReviewSubmitting(true);
    setReviewError(null);
    setReviewSuccess(null);
    try {
      const res = await fetch('/api/v1/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          product_id: product.id,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Unable to submit review.');
      }
      const newReview = data.data;
      setReviewsList((prev) => [newReview, ...prev]);
      setRatingStats((prev) => {
        const newCount = prev.count + 1;
        const totalSum = (prev.avg ?? 0) * prev.count + reviewRating;
        const newAvg = Number((totalSum / newCount).toFixed(1));
        const newDist = { ...prev.distribution };
        newDist[reviewRating] = (newDist[reviewRating] || 0) + 1;
        return { avg: newAvg, count: newCount, distribution: newDist };
      });
      setReviewComment('');
      setReviewSuccess('Thank you! Your verified review has been published.');
    } catch (err: any) {
      setReviewError(err.message || 'Unable to submit review.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleReportAbuse = async (reviewId: number) => {
    if (!session?.accessToken) {
      onOpenAccount();
      return;
    }
    setReportingAbuseId(reviewId);
    try {
      const res = await fetch(`/api/v1/reviews/${reviewId}/abuse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({ reason: 'Reported by user in storefront' }),
      });
      if (res.ok) {
        setReportedReviewIds((prev) => [...prev, reviewId]);
      }
    } catch {
      // ignore
    } finally {
      setReportingAbuseId(null);
    }
  };

  const uniqueColours = product ? Array.from(new Set(product.variants.map((v) => v.colour))) : [];
  const activeColour = selectedColour ?? uniqueColours[0] ?? null;
  const variantsForColour = product
    ? activeColour
      ? product.variants.filter((v) => v.colour === activeColour)
      : product.variants
    : [];
  const activeVariant =
    variantsForColour.find((v) => v.size === selectedSize) ??
    variantsForColour.find((v) => v.stock > 0) ??
    variantsForColour[0] ??
    null;

  const images = product?.images ?? [];
  const safeImageIndex =
    images.length > 0 ? Math.min(Math.max(selectedImageIndex, 0), images.length - 1) : 0;
  const activeImage = images[safeImageIndex] ?? null;
  const showMainImage = Boolean(activeImage) && !mainImageFailed;

  const discountPercent =
    product && product.mrp_paise > product.price_paise
      ? Math.round(((product.mrp_paise - product.price_paise) / product.mrp_paise) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-canvas text-ink msc-mobile-bottom-pad">
      <Header
        navItems={navItems}
        activeNavId="products"
        onNavigate={onNavigate}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Login'}
        cartCount={cartCount}
        wishlistCount={wishlistCount}
        onCartClick={() => onNavigate('cart')}
        onWishlistClick={() => onNavigate('wishlist')}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <Container className="py-[30px] pb-[70px] md:py-[42px]">
          <button
            type="button"
            onClick={onBackToListing}
            className="text-[11px] font-medium text-wine underline underline-offset-4 hover:text-deep"
          >
            ← Continue shopping
          </button>

          {loading ? (
            <div className="msc-panel mt-6 py-16 text-center text-sm text-muted">
              Loading product details...
            </div>
          ) : error || !product ? (
            <div className="msc-panel mt-6 py-14 text-center">
              <p className="text-sm text-danger">{error ?? 'Product not found.'}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={onBackToListing}>
                Browse all designs
              </Button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid items-start gap-[35px] lg:grid-cols-2">
                <div className="msc-reveal">
                  <div
                    ref={mainImageBoxRef}
                    className="h-[390px] w-full overflow-hidden rounded-[4px] border border-line bg-sage-light sm:h-[500px]"
                  >
                    {showMainImage ? (
                      <img
                        key={activeImage!.id ?? safeImageIndex}
                        src={activeImage!.url}
                        alt={product.title}
                        referrerPolicy="no-referrer"
                        onError={() => setMainImageFailed(true)}
                        className="msc-img-swap h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sage-light to-[#d8ddce] px-6 text-center">
                        <span className="font-display text-2xl font-semibold text-wine">
                          My Style Closet
                        </span>
                        <span className="mt-2 text-xs text-sage-ink">Photo coming soon</span>
                      </div>
                    )}
                  </div>

                  {images.length > 1 ? (
                    <div
                      role="group"
                      aria-label="Product photo gallery"
                      className="mt-2.5 flex flex-wrap gap-2.5"
                    >
                      {images.map((img, idx) => {
                        const isActive = idx === safeImageIndex;
                        return (
                          <button
                            key={img.id}
                            type="button"
                            aria-label={`View image ${idx + 1} of ${images.length}`}
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() => {
                              setMainImageFailed(false);
                              onSelectImage(idx);
                            }}
                            className={[
                              'h-[75px] w-[65px] overflow-hidden border-2 bg-sage-light transition duration-300 ease-[var(--msc-ease-out)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-wine',
                              isActive ? 'border-wine scale-[1.02]' : 'border-transparent opacity-80 hover:opacity-100',
                            ].join(' ')}
                          >
                            <img
                              src={img.url}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover object-top"
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="msc-stagger min-w-0">
                  <p className="msc-eyebrow">{product.category?.name ?? 'Collection'}</p>

                  <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                    {product.title}
                  </h1>

                  <p className="mt-1 text-[11px] text-muted">
                    Sold by {product.shop?.name ?? 'Approved Shop'}
                    {product.shop?.city ? `, ${product.shop.city}` : ''}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                    {product.rating_avg !== null ? (
                      <span className="font-semibold tabular-nums text-[#b27b31]">
                        ★★★★★{' '}
                        <span className="text-deep">
                          {product.rating_avg.toFixed(1)} · {product.rating_count} customer{' '}
                          {product.rating_count === 1 ? 'review' : 'reviews'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted">No reviews yet</span>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-baseline gap-2.5 tabular-nums">
                    <span className="text-[23px] font-bold text-deep">
                      {formatPaise(product.price_paise)}
                    </span>
                    {discountPercent > 0 ? (
                      <>
                        <span className="text-sm text-muted line-through">
                          {formatPaise(product.mrp_paise)}
                        </span>
                        <span className="text-xs font-semibold text-sage-ink">
                          {discountPercent}% off
                        </span>
                      </>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Inclusive of {product.gst_percent}% GST (as listed by seller)
                  </p>

                  <p className="mt-3 text-[12px] leading-[1.9] text-muted">{product.description}</p>

                  <hr className="my-5 border-0 border-t border-line" />

                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-[11px] text-deep">Select size</b>
                        {activeVariant ? (
                          <span
                            data-testid="selected-variant-stock"
                            className={[
                              'text-[11px] font-semibold tabular-nums',
                              activeVariant.stock > 3
                                ? 'text-sage-ink'
                                : activeVariant.stock > 0
                                  ? 'text-wine'
                                  : 'text-danger',
                            ].join(' ')}
                          >
                            {activeVariant.stock > 3
                              ? `✓ In stock (${activeVariant.stock} available)`
                              : activeVariant.stock > 0
                                ? `Low stock — only ${activeVariant.stock} left`
                                : 'Out of stock'}
                          </span>
                        ) : null}
                      </div>

                      {variantsForColour.length > 0 ? (
                        <div
                          className="mt-1.5 flex flex-wrap gap-1.5"
                          role="group"
                          aria-label="Sizes"
                        >
                          {variantsForColour.map((variant) => {
                            const isSelected = activeVariant?.id === variant.id;
                            const outOfStock = variant.stock <= 0;
                            return (
                              <button
                                key={variant.id}
                                type="button"
                                disabled={outOfStock}
                                aria-pressed={isSelected}
                                onClick={() => onSelectSize(variant.size)}
                                className={[
                                  'border px-3.5 py-2 text-[10px] font-semibold transition focus-visible:outline-2 focus-visible:outline-wine',
                                  outOfStock
                                    ? 'cursor-not-allowed border-line bg-surface/60 text-muted line-through opacity-55'
                                    : isSelected
                                      ? 'border-wine bg-wine text-white'
                                      : 'border-line bg-surface text-deep hover:border-wine',
                                ].join(' ')}
                              >
                                {variant.size}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-muted">
                          No ready-made sizes currently listed for this item.
                        </p>
                      )}
                    </div>

                    {uniqueColours.length > 0 ? (
                      <div>
                        <b className="block text-[11px] text-deep">Select colour</b>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {uniqueColours.map((colour) => {
                            const isSelected = colour === activeColour;
                            return (
                              <button
                                key={colour}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => onSelectColour(colour)}
                                className={[
                                  'border px-3.5 py-2 text-[10px] font-semibold transition focus-visible:outline-2 focus-visible:outline-wine',
                                  isSelected
                                    ? 'border-wine bg-wine text-white'
                                    : 'border-line bg-surface text-deep hover:border-wine',
                                ].join(' ')}
                              >
                                {colour}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-6 flex flex-col gap-2.5">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="flex-1 uppercase"
                        disabled={!activeVariant || activeVariant.stock <= 0}
                        onClick={() => {
                          if (activeVariant) {
                            flyImageToBag(
                              mainImageBoxRef.current,
                              showMainImage ? activeImage?.url : null,
                            );
                            onAddToCart(product, activeVariant.id);
                          }
                        }}
                      >
                        {!activeVariant || activeVariant.stock <= 0
                          ? 'Currently out of stock'
                          : `Add to cart · ${formatPaise(product.price_paise)}`}
                      </Button>

                      {onBuyNow && activeVariant && activeVariant.stock > 0 ? (
                        <Button
                          variant="outline"
                          className="uppercase"
                          onClick={() => onBuyNow(product, activeVariant.id)}
                        >
                          BUY NOW
                        </Button>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-pressed={wishlisted}
                        onClick={() => onToggleWishlist(product.id)}
                      >
                        <Heart
                          size={14}
                          aria-hidden="true"
                          fill={wishlisted ? 'currentColor' : 'none'}
                        />
                        <span>{wishlisted ? 'SAVED IN WISHLIST' : '♡ ADD TO WISHLIST'}</span>
                      </Button>

                      {product.stitching_available ? (
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => onRequestStitching(product)}
                        >
                          <Scissors size={14} aria-hidden="true" />
                          <span>Request custom stitching</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-7 divide-y divide-line border-y border-line text-sm">
                    <div className="flex items-start gap-3 py-4">
                      <Truck size={18} className="mt-0.5 shrink-0 text-wine" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-ink">{product.delivery_estimate.label}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {product.delivery_estimate.note}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 py-4">
                      <Store size={18} className="mt-0.5 shrink-0 text-wine" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-ink">
                          Sold by {product.shop?.name ?? 'Approved Shop'}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {product.seller ? `${product.seller.legal_name} · ` : ''}
                          {product.shop?.city ?? 'Gokak'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <section
                aria-labelledby="reviews-heading"
                className="mt-12 border-t border-line pt-8"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2
                    id="reviews-heading"
                    className="font-display text-2xl font-semibold text-wine"
                  >
                    Customer reviews{' '}
                    <span className="font-sans text-sm font-normal text-muted tabular-nums">
                      ({ratingStats.count})
                    </span>
                  </h2>
                </div>

                <div className="msc-panel mt-5 grid gap-6 sm:grid-cols-2 sm:items-center">
                  <div>
                    <div className="flex items-baseline gap-3">
                      <span className="text-4xl font-bold text-deep">
                        {ratingStats.avg !== null ? ratingStats.avg.toFixed(1) : '—'}
                      </span>
                      <div className="flex flex-col">
                        <div className="flex items-center gap-1 text-wine">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              size={16}
                              className={
                                ratingStats.avg && ratingStats.avg >= star
                                  ? 'fill-wine text-wine'
                                  : 'text-line'
                              }
                            />
                          ))}
                        </div>
                        <span className="mt-1 text-xs text-muted">
                          {ratingStats.count === 1
                            ? 'Based on 1 customer review'
                            : `Based on ${ratingStats.count} customer reviews`}
                        </span>
                      </div>
                    </div>
                    <p className="mt-3 text-xs font-medium text-sage-ink">
                      ✓ Verified purchases only · One review per buyer
                    </p>
                  </div>

                  <div className="space-y-1.5 text-xs text-ink-soft">
                    {[5, 4, 3, 2, 1].map((stars) => {
                      const count = ratingStats.distribution[stars] || 0;
                      const percent =
                        ratingStats.count > 0 ? Math.round((count / ratingStats.count) * 100) : 0;
                      return (
                        <div key={stars} className="flex items-center gap-2">
                          <span className="w-12 shrink-0">{stars} star</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-cream">
                            <div
                              className="h-full rounded-full bg-wine transition-all duration-700 ease-[var(--msc-ease-out)]"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="w-8 shrink-0 text-right tabular-nums text-muted">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="msc-panel mt-5 bg-cream/40">
                  <h3 className="text-sm font-semibold text-deep">Write a review</h3>
                  {!session?.accessToken ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                      <span>Purchased this piece? Login to share your verified review.</span>
                      <Button variant="outline" size="sm" onClick={onOpenAccount}>
                        Login to review
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleReviewSubmit} className="mt-3 space-y-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-ink-soft">
                          Rating:
                        </label>
                        <div
                          className="flex items-center gap-1.5"
                          role="radiogroup"
                          aria-label="Review rating"
                        >
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              role="radio"
                              aria-checked={reviewRating === star}
                              aria-label={`${star} star`}
                              onClick={() => setReviewRating(star)}
                              className="p-1 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-wine"
                            >
                              <Star
                                size={20}
                                className={
                                  star <= reviewRating
                                    ? 'fill-wine text-wine'
                                    : 'text-line hover:text-wine/60'
                                }
                              />
                            </button>
                          ))}
                          <span className="ml-2 text-xs font-semibold text-wine">
                            {reviewRating} / 5
                          </span>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="review-comment"
                          className="mb-1 block text-xs font-semibold text-ink-soft"
                        >
                          Review comments:
                        </label>
                        <textarea
                          id="review-comment"
                          rows={3}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Tell us about the fabric quality, color fidelity, fit, and craftsmanship..."
                          className="w-full rounded-[3px] border border-line bg-surface p-2.5 text-xs text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-wine"
                        />
                      </div>

                      {reviewError ? (
                        <p className="text-xs font-medium text-danger">{reviewError}</p>
                      ) : null}
                      {reviewSuccess ? (
                        <p className="text-xs font-medium text-sage-ink">{reviewSuccess}</p>
                      ) : null}

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={reviewSubmitting || reviewComment.trim().length < 3}
                        >
                          {reviewSubmitting ? 'Submitting...' : 'Submit review'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                {reviewsList.length > 0 ? (
                  <ul className="mt-6 divide-y divide-line">
                    {reviewsList.map((review) => {
                      const isReported =
                        review.abuse_reported || reportedReviewIds.includes(review.id);
                      return (
                        <li key={review.id} className="py-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-ink">
                                {review.reviewer_name || 'Customer'}
                              </span>
                              {review.verified_buyer !== false ? (
                                <span className="msc-pill">✓ Verified Buyer</span>
                              ) : null}
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-wine">
                              <Star size={13} className="fill-wine text-wine" aria-hidden="true" />
                              {review.rating}/5
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                            {review.comment}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-xs text-muted">
                            <span>{review.created_at ? review.created_at.slice(0, 10) : ''}</span>
                            {isReported ? (
                              <span className="italic text-muted">Flagged for abuse</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleReportAbuse(review.id)}
                                disabled={reportingAbuseId === review.id}
                                className="inline-flex items-center gap-1 text-muted transition hover:text-danger hover:underline"
                              >
                                <Flag size={12} />
                                {reportingAbuseId === review.id ? 'Reporting...' : 'Report abuse'}
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-muted">
                    No customer reviews yet for this design.
                  </p>
                )}
              </section>
            </>
          )}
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
          { label: 'New arrivals', href: '#products', onClick: onBackToListing },
          { label: 'Custom Studio', href: '#studio', onClick: () => onNavigate('studio') },
        ]}
      />

      <MobileBottomNav
        activeId="products"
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
