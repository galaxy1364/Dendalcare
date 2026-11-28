/**
 * GE-0027 Single Source of Truth — Unrounded WCAG 2.2 AA Luminance & Contrast Math
 * - Uses official WCAG 2.2 sRGB linearization threshold (0.04045)
 * - NEVER rounds contrast ratios prior to threshold comparisons (so 4.496 cannot falsely pass 4.5)
 * - Rounding/truncation is strictly separated into display-only `formatContrastRatio()`
 */

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => `${c}${c}`)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
}

function srgbChannelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG 2.2 relative luminance in [0, 1] (full IEEE-754 precision, unrounded) */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const R = srgbChannelToLinear(r);
  const G = srgbChannelToLinear(g);
  const B = srgbChannelToLinear(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

/**
 * Exact unrounded WCAG 2.2 contrast ratio in [1, 21].
 * NEVER rounded prior to threshold checks.
 */
export function contrastRatioRaw(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Alias returning exact unrounded contrast ratio for programmatic validation */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  return contrastRatioRaw(foregroundHex, backgroundHex);
}

/** Display-only formatter (truncates strictly for human reports, NEVER for validation) */
export function formatContrastRatio(ratio: number, decimals = 2): string {
  const factor = Math.pow(10, decimals);
  const truncated = Math.floor(ratio * factor) / factor;
  return `${truncated.toFixed(decimals)}:1`;
}

export function meetsWcagAA(
  foregroundHex: string,
  backgroundHex: string,
  isLargeText = false
): boolean {
  return contrastRatioRaw(foregroundHex, backgroundHex) >= (isLargeText ? 3.0 : 4.5);
}

export function meetsWcagUiComponent(foregroundHex: string, backgroundHex: string): boolean {
  return contrastRatioRaw(foregroundHex, backgroundHex) >= 3.0;
}
