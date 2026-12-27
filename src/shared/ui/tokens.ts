/**
 * Design tokens matched to the master index (3).html design reference.
 * Preserves WCAG 2.2 AA contrast >= 4.5:1 for text pairs across all surfaces.
 */
export const DESIGN_TOKENS = {
  colors: {
    wine: '#722f37',
    deep: '#4a292f',
    sage: '#87977b',
    sageLight: '#e6e9de',
    sageInk: '#40503d',
    cream: '#fff8f0',
    canvas: '#fff8f0',
    surface: '#ffffff',
    modal: '#fff8f0',
    footer: '#4a292f',
    footerInk: '#d9c9c4',
    ink: '#4a292f',
    inkSoft: '#5e3c42',
    muted: '#6b5d61',
    line: '#e5ddd3',
    sectionAlt: '#f7f2eb',
    white: '#ffffff',
    danger: '#9b3c48',
    heart: '#c02d55',
  },
  fonts: {
    display: '"Playfair Display", Georgia, serif',
    body: 'Poppins, Arial, sans-serif',
  },
  spacing: {
    containerMax: 1180,
    cardPadding: 14,
    panelPadding: 22,
    gridGapDesktop: 22,
    gridGapMobile: 11,
  },
  radii: {
    control: '3px',
    card: '4px',
    panel: '5px',
    modal: '6px',
    hero: '0px',
  },
  shadows: {
    card: '0 12px 35px rgba(74, 41, 47, 0.07)',
    hover: '0 12px 35px rgba(74, 41, 47, 0.12)',
  },
  breakpoints: {
    phoneSmall: 390,
    phone: 680,
    tablet: 900,
    desktop: 1180,
  },
} as const;

export function formatPaise(paise: number): string {
  const rupees = Math.round(paise) / 100;
  const hasFraction = paise % 100 !== 0;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}
