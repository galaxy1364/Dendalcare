/**
 * P0 Dynamic Typography Tokens (WCAG 2.2 AA 1.4.4 — 200% Dynamic Type Ready)
 * All scale values use `rem` so scaling `html { font-size }` up to 200% (32px)
 * scales headings, body, secondary captions, and navigation labels proportionally.
 */
export const TYPOGRAPHY_TOKENS = Object.freeze({
  fontFamily: "'Vazirmatn', system-ui, -apple-system, sans-serif",
  direction: 'rtl' as const,
  locale: 'fa-IR' as const,
  timezone: 'Asia/Tehran' as const,
  baseFontSizePx: 16,
  scale: {
    mainTitle: '1.5rem',
    sectionTitle: '1.125rem',
    body: '1rem',
    secondaryText: '0.8125rem',
    secondaryTextMax: '0.875rem',
    navigationLabel: '0.75rem',
    navigationLabelMax: '0.8125rem',
    icon: '1.5rem',
  },
  pxReferenceAt16: {
    mainTitle: 24,
    sectionTitle: 18,
    body: 16,
    secondaryText: 13,
    secondaryTextMax: 14,
    navigationLabel: 12,
    navigationLabelMax: 13,
    icon: 24,
  },
  lineHeight: {
    tight: 1.25,
    normal: 1.5,
    relaxed: 1.65,
  },
});
