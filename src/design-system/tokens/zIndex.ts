/**
 * GE-0027 Single Source of Truth — Central Layering (Z-Index) Tokens
 * Prevents arbitrary z-[100]/z-[120] collisions across nested overlays.
 */

export const Z_INDEX_TOKENS = Object.freeze({
  base: 0,
  stickyHeader: 20,
  navigationRail: 30,
  floatingDock: 40,
  /** Deterministic LIFO overlay stack base; layer i gets overlayBase + i * overlayStep */
  overlayBase: 1000,
  overlayStep: 20,
  toast: 2000,
});

export function computeOverlayZIndex(stackIndex: number): number {
  const safeIndex = Math.max(0, Math.floor(stackIndex));
  return Z_INDEX_TOKENS.overlayBase + safeIndex * Z_INDEX_TOKENS.overlayStep;
}
