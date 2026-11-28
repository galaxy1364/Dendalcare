import { TOUCH_TARGET_TOKENS } from './accessibility';

export const SPACING_TOKENS = Object.freeze({
  scale: [4, 8, 12, 16, 24, 32] as const,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  minTouchTargetPx: TOUCH_TARGET_TOKENS.sharedMinCssPx,
  minTouchTargetIosNativePt: TOUCH_TARGET_TOKENS.appleNativeMinPt,
});
