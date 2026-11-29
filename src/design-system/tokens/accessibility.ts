/**
 * GE-0027 Single Source of Truth Accessibility Tokens
 * - Strict 48 CSS px shared touch target standard across all viewports (including 320px)
 * - Focus rings & verified Light/Dark contrast matrix derived directly from CORE_PALETTE & DARK_PALETTE
 *   (ZERO duplicate hardcoded hex values)
 * - Re-exports exact unrounded WCAG 2.2 contrast math from ./wcagMath
 */
import { CORE_PALETTE, DARK_PALETTE, MODULE_COLOR_TOKENS } from './colors';

export {
  hexToRgb,
  relativeLuminance,
  contrastRatioRaw,
  contrastRatio,
  formatContrastRatio,
  meetsWcagAA,
  meetsWcagUiComponent,
} from './wcagMath';

export const TOUCH_TARGET_TOKENS = Object.freeze({
  /** Unified MinaDental interactive target across all web, PWA, Android, iOS & Windows viewports (including 320px) */
  sharedMinCssPx: 48,
  /** Apple HIG native compact reference (44pt); web/hybrid MinaDental enforces stricter 48 CSS px */
  appleNativeMinPt: 44,
  /** Material Design 3 minimum touch target */
  androidNativeMinDp: 48,
  /** WCAG 2.2 SC 2.5.8 Target Size (Minimum) absolute floor for dense dental odontogram cells */
  wcagMinimumCssPx: 24,
});

export const FOCUS_RING_TOKENS = Object.freeze({
  light: {
    color: MODULE_COLOR_TOKENS.dashboard.primaryDark,
    offsetColor: CORE_PALETTE.background,
    widthPx: 2,
    offsetPx: 2,
  },
  dark: {
    color: DARK_PALETTE.primary,
    offsetColor: DARK_PALETTE.background,
    widthPx: 2,
    offsetPx: 2,
  },
});

export interface ContrastAuditPair {
  id: string;
  theme: 'light' | 'dark';
  foreground: string;
  background: string;
  minRatio: number;
  category: 'normal_text' | 'large_text' | 'ui_component';
}

export const VERIFIED_CONTRAST_MATRIX: readonly ContrastAuditPair[] = Object.freeze([
  // Light theme pairs (derived directly from CORE_PALETTE / FOCUS_RING_TOKENS)
  { id: 'light_primary_ink_on_surface', theme: 'light', foreground: CORE_PALETTE.text, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_primary_ink_on_bg', theme: 'light', foreground: CORE_PALETTE.text, background: CORE_PALETTE.background, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_secondary_ink_on_surface', theme: 'light', foreground: CORE_PALETTE.secondary, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_secondary_ink_on_bg', theme: 'light', foreground: CORE_PALETTE.secondary, background: CORE_PALETTE.background, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_brand_teal_on_white', theme: 'light', foreground: CORE_PALETTE.primary, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_white_on_brand_teal', theme: 'light', foreground: CORE_PALETTE.surface, background: CORE_PALETTE.primary, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_critical_on_white', theme: 'light', foreground: CORE_PALETTE.critical, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_warning_on_white', theme: 'light', foreground: CORE_PALETTE.warning, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_success_on_white', theme: 'light', foreground: CORE_PALETTE.success, background: CORE_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_on_primary', theme: 'light', foreground: CORE_PALETTE.onPrimary, background: CORE_PALETTE.primary, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_on_critical', theme: 'light', foreground: CORE_PALETTE.onCritical, background: CORE_PALETTE.critical, minRatio: 4.5, category: 'normal_text' },
  { id: 'light_focus_ring_on_bg', theme: 'light', foreground: FOCUS_RING_TOKENS.light.color, background: FOCUS_RING_TOKENS.light.offsetColor, minRatio: 3.0, category: 'ui_component' },

  // Dark theme pairs (derived directly from DARK_PALETTE / FOCUS_RING_TOKENS)
  { id: 'dark_primary_ink_on_surface', theme: 'dark', foreground: DARK_PALETTE.text, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_primary_ink_on_bg', theme: 'dark', foreground: DARK_PALETTE.text, background: DARK_PALETTE.background, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_secondary_ink_on_surface', theme: 'dark', foreground: DARK_PALETTE.secondary, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_secondary_ink_on_bg', theme: 'dark', foreground: DARK_PALETTE.secondary, background: DARK_PALETTE.background, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_brand_teal_on_surface', theme: 'dark', foreground: DARK_PALETTE.primary, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_on_primary', theme: 'dark', foreground: DARK_PALETTE.onPrimary, background: DARK_PALETTE.primary, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_critical_on_surface', theme: 'dark', foreground: DARK_PALETTE.critical, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_on_critical', theme: 'dark', foreground: DARK_PALETTE.onCritical, background: DARK_PALETTE.critical, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_warning_on_surface', theme: 'dark', foreground: DARK_PALETTE.warning, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_success_on_surface', theme: 'dark', foreground: DARK_PALETTE.success, background: DARK_PALETTE.surface, minRatio: 4.5, category: 'normal_text' },
  { id: 'dark_focus_ring_on_bg', theme: 'dark', foreground: FOCUS_RING_TOKENS.dark.color, background: FOCUS_RING_TOKENS.dark.offsetColor, minRatio: 3.0, category: 'ui_component' },
  { id: 'dark_focus_ring_on_surface', theme: 'dark', foreground: FOCUS_RING_TOKENS.dark.color, background: DARK_PALETTE.surface, minRatio: 3.0, category: 'ui_component' },
]);
