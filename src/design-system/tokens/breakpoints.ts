/**
 * GE-0035 Design System 2.0 — Single Source of Truth Responsive Breakpoints
 * Matches the 9-viewport adaptive matrix (320px through 1920px).
 */
export const BREAKPOINT_TOKENS = Object.freeze({
  narrowMobilePx: 320,
  smallMobilePx: 360,
  mobilePx: 390,
  largeMobilePx: 430,
  phabletPx: 600,
  tabletPx: 768,
  desktopPx: 1024,
  wideDesktopPx: 1440,
  ultraWidePx: 1920,
});

export type ViewportClass = 'compact' | 'medium' | 'expanded' | 'wide';

export function resolveViewportClass(widthPx: number): ViewportClass {
  if (widthPx < BREAKPOINT_TOKENS.tabletPx) return 'compact';
  if (widthPx < BREAKPOINT_TOKENS.desktopPx) return 'medium';
  if (widthPx < BREAKPOINT_TOKENS.wideDesktopPx) return 'expanded';
  return 'wide';
}
