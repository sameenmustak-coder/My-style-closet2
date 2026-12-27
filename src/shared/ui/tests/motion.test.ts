import { describe, expect, it } from 'vitest';
import {
  animateBagBadgeAndButton,
  flyImageToBag,
  MOTION_EASE_BLEND,
  MOTION_EASE_FLY,
  MOTION_EASE_OUT,
  MOTION_EASE_SPRING,
  prefersReducedMotion,
} from '../motion.ts';

describe('shared UI luxury motion helpers', () => {
  it('exposes calibrated editorial cubic-bezier curves', () => {
    expect(MOTION_EASE_OUT).toBe('cubic-bezier(0.22, 1, 0.36, 1)');
    expect(MOTION_EASE_BLEND).toBe('cubic-bezier(0.65, 0, 0.35, 1)');
    expect(MOTION_EASE_SPRING).toBe('cubic-bezier(0.34, 1.56, 0.64, 1)');
    expect(MOTION_EASE_FLY).toBe('cubic-bezier(0.45, 0, 0.25, 1)');
  });

  it('guards cleanly in SSR/Node environments without throwing', () => {
    expect(prefersReducedMotion()).toBe(false);
    expect(() => animateBagBadgeAndButton()).not.toThrow();
    expect(() => flyImageToBag(null, 'https://example.com/item.jpg')).not.toThrow();
  });
});
