/**
 * Luxury motion helpers for MY STYLE CLOSET.
 *
 * Uses the native Web Animations API with GPU-accelerated transform/opacity only,
 * guards safely for SSR/Node environments, and honours prefers-reduced-motion.
 */

export const MOTION_EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const MOTION_EASE_BLEND = 'cubic-bezier(0.65, 0, 0.35, 1)';
export const MOTION_EASE_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
export const MOTION_EASE_FLY = 'cubic-bezier(0.45, 0, 0.25, 1)';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function animateBagBadgeAndButton(): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    return;
  }

  const bagTarget = document.querySelector<HTMLElement>('[data-msc-bag-target="true"]');
  if (bagTarget && typeof bagTarget.animate === 'function') {
    bagTarget.animate(
      [
        { transform: 'scale(1) rotate(0deg)' },
        { transform: 'scale(1.24) rotate(-8deg)', offset: 0.32 },
        { transform: 'scale(0.94) rotate(4deg)', offset: 0.68 },
        { transform: 'scale(1) rotate(0deg)' },
      ],
      { duration: 520, easing: MOTION_EASE_OUT },
    );
  }

  const bagBadge = document.querySelector<HTMLElement>('[data-msc-bag-badge="true"]');
  if (bagBadge && typeof bagBadge.animate === 'function') {
    bagBadge.animate(
      [
        { transform: 'scale(0.85)' },
        { transform: 'scale(1.42)', offset: 0.5 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: MOTION_EASE_SPRING },
    );
  }
}

export function flyImageToBag(
  sourceEl: HTMLElement | null,
  imageUrl?: string | null,
): void {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    prefersReducedMotion() ||
    !sourceEl
  ) {
    return;
  }

  const bagTarget = document.querySelector<HTMLElement>('[data-msc-bag-target="true"]');
  if (!bagTarget) {
    return;
  }

  const bagRect = bagTarget.getBoundingClientRect();
  if (bagRect.width === 0 || bagRect.height === 0) {
    // Target is hidden (e.g. mobile drawer collapsed); no flight clone needed.
    return;
  }

  const startRect = sourceEl.getBoundingClientRect();
  if (startRect.width === 0 || startRect.height === 0) {
    animateBagBadgeAndButton();
    return;
  }

  const cloneSize = Math.min(Math.max(startRect.width * 0.42, 48), 116);
  const startX = startRect.left + startRect.width / 2;
  const startY = startRect.top + startRect.height / 2;
  const endX = bagRect.left + bagRect.width / 2;
  const endY = bagRect.top + bagRect.height / 2;

  const ctrlX = startX + (endX - startX) * 0.42;
  const ctrlY = Math.min(startY, endY) - Math.min(180, Math.max(85, Math.abs(endX - startX) * 0.28));

  const flyer = document.createElement('div');
  flyer.setAttribute('aria-hidden', 'true');
  flyer.style.position = 'fixed';
  flyer.style.left = `${startX - cloneSize / 2}px`;
  flyer.style.top = `${startY - cloneSize / 2}px`;
  flyer.style.width = `${cloneSize}px`;
  flyer.style.height = `${cloneSize * 1.15}px`;
  flyer.style.borderRadius = '6px';
  flyer.style.overflow = 'hidden';
  flyer.style.pointerEvents = 'none';
  flyer.style.zIndex = '60';
  flyer.style.boxShadow = '0 14px 32px rgba(74, 41, 47, 0.22)';
  flyer.style.border = '1px solid rgba(114, 47, 55, 0.25)';
  flyer.style.backgroundColor = '#e6e9de';
  flyer.style.willChange = 'transform, opacity';

  if (imageUrl) {
    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.objectPosition = 'top center';
    flyer.appendChild(img);
  } else {
    flyer.style.display = 'grid';
    flyer.style.placeItems = 'center';
    flyer.style.backgroundColor = '#722f37';
    flyer.style.color = '#ffffff';
    flyer.style.fontFamily = "'Playfair Display', Georgia, serif";
    flyer.style.fontSize = '22px';
    flyer.textContent = 'M';
  }

  document.body.appendChild(flyer);

  if (typeof flyer.animate !== 'function') {
    flyer.remove();
    animateBagBadgeAndButton();
    return;
  }

  const steps = 24;
  const keyframes: Keyframe[] = [];

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
    const y = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;
    const dx = x - startX;
    const dy = y - startY;

    // Peak slightly at takeoff, then shrink smoothly into the bag icon.
    const scale =
      t < 0.14
        ? 1 + (t / 0.14) * 0.06
        : Math.max(0.16, 1.06 * Math.pow(1 - (t - 0.14) / 0.86, 0.55));
    const rotate = -14 * Math.sin(Math.PI * t);
    const opacity = t > 0.9 ? Math.max(0, 1 - (t - 0.9) / 0.1) : 1;

    keyframes.push({
      offset: t,
      transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rotate.toFixed(1)}deg)`,
      opacity: Number(opacity.toFixed(3)),
    });
  }

  const animation = flyer.animate(keyframes, {
    duration: 920,
    easing: MOTION_EASE_FLY,
    fill: 'forwards',
  });

  const cleanup = () => {
    flyer.remove();
    animateBagBadgeAndButton();
  };

  animation.addEventListener('finish', cleanup, { once: true });
  animation.addEventListener(
    'cancel',
    () => {
      flyer.remove();
    },
    { once: true },
  );
}
