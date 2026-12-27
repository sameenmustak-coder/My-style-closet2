/**
 * Design tokens shared with web (01_PRD.md / design system).
 */
export const MOBILE_COLORS = {
  wine: '#722f37',
  deep: '#4a2029',
  sage: '#8d9b83',
  sageLight: '#e6e9de',
  sageInk: '#40503d',
  cream: '#fff8f0',
  canvas: '#fbf7f1',
  surface: '#fffdf9',
  ink: '#39282b',
  inkSoft: '#57464a',
  muted: '#6b5d61',
  line: '#e5ddd3',
  white: '#ffffff',
  danger: '#9b3c48',
} as const;

export function formatPaise(paise: number): string {
  const rupees = Math.round(paise) / 100;
  const hasFraction = paise % 100 !== 0;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}
