import { useEffect, useState } from 'react';
import {
  CORE_PALETTE,
  DARK_PALETTE,
  HIGH_CONTRAST_DARK_PALETTE,
  HIGH_CONTRAST_LIGHT_PALETTE,
} from '@/design-system/tokens/colors';
import { resolveSurfaceTokens } from '@/design-system/tokens/surfaces';
import { FOCUS_RING_TOKENS, TOUCH_TARGET_TOKENS } from '@/design-system/tokens/accessibility';
import { MOTION_TOKENS } from '@/design-system/tokens/motion';
import { Z_INDEX_TOKENS } from '@/design-system/tokens/zIndex';
import { detectPlatformFromUA } from '@/platform/capabilities';

export type ThemeMode = 'light' | 'dark' | 'system';
export type FontScaleMode = 'compact' | 'default' | 'large' | 'xlarge' | 'double';
export type MotionMode = 'system' | 'reduce' | 'full';
export type TransparencyMode = 'system' | 'reduce' | 'full';
export type ContrastMode = 'system' | 'more' | 'standard';
export type AuroraBackdropMode = 'live' | 'low_power' | 'static';
export type DensityMode = 'compact' | 'comfortable' | 'spacious';
export type PlatformDesignLanguage = 'auto' | 'apple' | 'material' | 'fluent';
export type ResolvedPlatformDesign = 'apple' | 'material' | 'fluent';

export interface AppearanceSettings {
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  fontScale: FontScaleMode;
  motionMode: MotionMode;
  resolvedReduceMotion: boolean;
  transparencyMode: TransparencyMode;
  resolvedReduceTransparency: boolean;
  contrastMode: ContrastMode;
  resolvedHighContrast: boolean;
  auroraMode: AuroraBackdropMode;
  resolvedAuroraMode: AuroraBackdropMode;
  density: DensityMode;
  platformDesign: PlatformDesignLanguage;
  resolvedPlatformDesign: ResolvedPlatformDesign;
  isLargeText: boolean;
}

const THEME_KEY = 'minadental_appearance_theme_v2';
const FONT_SCALE_KEY = 'minadental_appearance_font_scale_v2';
const MOTION_KEY = 'minadental_appearance_motion_v2';
const TRANSPARENCY_KEY = 'minadental_appearance_transparency_v1';
const CONTRAST_KEY = 'minadental_appearance_contrast_v1';
const AURORA_KEY = 'minadental_appearance_aurora_v2';
const DENSITY_KEY = 'minadental_appearance_density_v1';
const PLATFORM_DESIGN_KEY = 'minadental_appearance_platform_design_v1';
const APPEARANCE_EVENT = 'minadental-appearance-changed';

const FONT_SCALE_PX: Record<FontScaleMode, string> = {
  compact: '14.5px',
  default: '16px',
  large: '18px',
  xlarge: '20px',
  double: '32px',
};

export const DENSITY_TOKENS: Record<
  DensityMode,
  { cardPad: string; sectionGap: string; rowGap: string; touchMin: string }
> = {
  compact: {
    cardPad: '0.625rem',
    sectionGap: '0.5rem',
    rowGap: '0.375rem',
    touchMin: `${TOUCH_TARGET_TOKENS.sharedMinCssPx}px`,
  },
  comfortable: {
    cardPad: '0.875rem',
    sectionGap: '0.75rem',
    rowGap: '0.625rem',
    touchMin: `${TOUCH_TARGET_TOKENS.sharedMinCssPx}px`,
  },
  spacious: {
    cardPad: '1.125rem',
    sectionGap: '1rem',
    rowGap: '0.875rem',
    touchMin: `${TOUCH_TARGET_TOKENS.sharedMinCssPx}px`,
  },
};

export function getThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // ignore storage access failure
  }
  return 'light';
}

export function getFontScaleMode(): FontScaleMode {
  if (typeof window === 'undefined') return 'default';
  try {
    const val = localStorage.getItem(FONT_SCALE_KEY);
    if (
      val === 'compact' ||
      val === 'default' ||
      val === 'large' ||
      val === 'xlarge' ||
      val === 'double'
    ) {
      return val;
    }
  } catch {
    // ignore
  }
  return 'default';
}

export function getMotionMode(): MotionMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = localStorage.getItem(MOTION_KEY);
    if (val === 'system' || val === 'reduce' || val === 'full') return val;
  } catch {
    // ignore
  }
  return 'system';
}

export function getAuroraBackdropMode(): AuroraBackdropMode {
  if (typeof window === 'undefined') return 'live';
  try {
    const val = localStorage.getItem(AURORA_KEY);
    if (val === 'live' || val === 'low_power' || val === 'static') return val;
  } catch {
    // ignore
  }
  return 'live';
}

export function getDensityMode(): DensityMode {
  if (typeof window === 'undefined') return 'comfortable';
  try {
    const val = localStorage.getItem(DENSITY_KEY);
    if (val === 'compact' || val === 'comfortable' || val === 'spacious') return val;
  } catch {
    // ignore
  }
  return 'comfortable';
}

export function getPlatformDesignLanguage(): PlatformDesignLanguage {
  if (typeof window === 'undefined') return 'auto';
  try {
    const val = localStorage.getItem(PLATFORM_DESIGN_KEY);
    if (val === 'auto' || val === 'apple' || val === 'material' || val === 'fluent') return val;
  } catch {
    // ignore
  }
  return 'auto';
}

export function resolvePlatformDesign(
  mode: PlatformDesignLanguage,
  userAgent?: string
): ResolvedPlatformDesign {
  if (mode !== 'auto') return mode;
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const info = detectPlatformFromUA(ua, {
    viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 390,
  });
  if (info.platform === 'ios' || info.platform === 'ipad' || info.platform === 'macos') return 'apple';
  if (info.platform === 'android') return 'material';
  if (info.platform === 'windows') return 'fluent';
  return 'apple';
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function resolveReduceMotion(mode: MotionMode): boolean {
  if (mode === 'reduce') return true;
  if (mode === 'full') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export function getTransparencyMode(): TransparencyMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = localStorage.getItem(TRANSPARENCY_KEY);
    if (val === 'system' || val === 'reduce' || val === 'full') return val;
  } catch {
    // ignore
  }
  return 'system';
}

export function getContrastMode(): ContrastMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = localStorage.getItem(CONTRAST_KEY);
    if (val === 'system' || val === 'more' || val === 'standard') return val;
  } catch {
    // ignore
  }
  return 'system';
}

export function resolveReduceTransparency(mode: TransparencyMode): boolean {
  if (mode === 'reduce') return true;
  if (mode === 'full') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  }
  return false;
}

export function resolveHighContrast(mode: ContrastMode): boolean {
  if (mode === 'more') return true;
  if (mode === 'standard') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-contrast: more)').matches;
  }
  return false;
}

export function resolveEffectiveAuroraMode(
  auroraMode: AuroraBackdropMode,
  reduceMotion: boolean
): AuroraBackdropMode {
  if (reduceMotion || auroraMode === 'static') return 'static';
  if (auroraMode === 'low_power') return 'low_power';
  if (typeof navigator !== 'undefined') {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return 'low_power';
  }
  return 'live';
}

export function getAppearanceSettings(): AppearanceSettings {
  const themeMode = getThemeMode();
  const fontScale = getFontScaleMode();
  const motionMode = getMotionMode();
  const resolvedReduceMotion = resolveReduceMotion(motionMode);
  const transparencyMode = getTransparencyMode();
  const resolvedReduceTransparency = resolveReduceTransparency(transparencyMode);
  const contrastMode = getContrastMode();
  const resolvedHighContrast = resolveHighContrast(contrastMode);
  const auroraMode = getAuroraBackdropMode();
  const density = getDensityMode();
  const platformDesign = getPlatformDesignLanguage();

  return {
    themeMode,
    resolvedTheme: resolveTheme(themeMode),
    fontScale,
    motionMode,
    resolvedReduceMotion,
    transparencyMode,
    resolvedReduceTransparency,
    contrastMode,
    resolvedHighContrast,
    auroraMode,
    resolvedAuroraMode: resolveEffectiveAuroraMode(auroraMode, resolvedReduceMotion),
    density,
    platformDesign,
    resolvedPlatformDesign: resolvePlatformDesign(platformDesign),
    isLargeText: fontScale === 'large' || fontScale === 'xlarge' || fontScale === 'double',
  };
}

export function applyAppearanceToDocument(
  settings: AppearanceSettings = getAppearanceSettings()
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.resolvedTheme);
  root.classList?.toggle('dark', settings.resolvedTheme === 'dark');
  root.setAttribute('data-theme-mode', settings.themeMode);
  root.setAttribute('data-font-scale', settings.fontScale);
  root.setAttribute('data-large-text', settings.isLargeText ? 'true' : 'false');
  root.setAttribute('data-text-scale-200', settings.fontScale === 'double' ? 'true' : 'false');
  root.setAttribute('data-reduce-motion', settings.resolvedReduceMotion ? 'true' : 'false');
  root.setAttribute(
    'data-reduce-transparency',
    settings.resolvedReduceTransparency ? 'true' : 'false'
  );
  root.setAttribute('data-high-contrast', settings.resolvedHighContrast ? 'true' : 'false');
  root.setAttribute('data-aurora-mode', settings.resolvedAuroraMode);
  root.setAttribute('data-density', settings.density);
  root.setAttribute('data-platform-design', settings.resolvedPlatformDesign);
  const resolvedFontPx = FONT_SCALE_PX[settings.fontScale] || '16px';
  root.style.fontSize = resolvedFontPx;
  root.style.setProperty('--md-font-scale', String(parseFloat(resolvedFontPx) / 16));

  const densityTok = DENSITY_TOKENS[settings.density] ?? DENSITY_TOKENS.comfortable;
  root.style.setProperty('--md-density-card-pad', densityTok.cardPad);
  root.style.setProperty('--md-density-section-gap', densityTok.sectionGap);
  root.style.setProperty('--md-density-row-gap', densityTok.rowGap);
  root.style.setProperty('--md-touch-min', densityTok.touchMin);

  const focusTok = FOCUS_RING_TOKENS[settings.resolvedTheme];
  root.style.setProperty('--focus-ring-color', focusTok.color);
  root.style.setProperty('--focus-ring-offset-color', focusTok.offsetColor);

  const surfaceTok = resolveSurfaceTokens(settings.resolvedPlatformDesign, settings.resolvedTheme, {
    reduceTransparency: settings.resolvedReduceTransparency || settings.resolvedHighContrast,
  });
  root.style.setProperty('--surface-glass-bg', surfaceTok.glassBg);
  root.style.setProperty('--surface-glass-elevated', surfaceTok.glassElevated);
  root.style.setProperty('--surface-glass-border', surfaceTok.glassBorder);
  root.style.setProperty('--surface-specular', surfaceTok.specularHighlight);
  root.style.setProperty('--surface-blur', surfaceTok.blurRadius);
  root.style.setProperty('--surface-shadow', surfaceTok.elevationShadow);
  root.style.setProperty('--surface-header-bg', surfaceTok.headerBg);
  root.style.setProperty('--surface-dock-bg', surfaceTok.dockBg);
  root.style.setProperty('--radius-card', surfaceTok.cardRadius);
  root.style.setProperty('--radius-btn', surfaceTok.controlRadius);

  const palette = settings.resolvedHighContrast
    ? settings.resolvedTheme === 'dark'
      ? HIGH_CONTRAST_DARK_PALETTE
      : HIGH_CONTRAST_LIGHT_PALETTE
    : settings.resolvedTheme === 'dark'
    ? DARK_PALETTE
    : CORE_PALETTE;
  root.style.setProperty('--md-primary', palette.primary);
  root.style.setProperty('--md-on-primary', palette.onPrimary);
  root.style.setProperty('--md-navy', palette.navy);
  root.style.setProperty('--md-bg', palette.background);
  root.style.setProperty('--md-surface', palette.surface);
  root.style.setProperty('--md-surface-subtle', palette.mutedSurface);
  root.style.setProperty('--md-text', palette.text);
  root.style.setProperty('--md-ink', palette.text);
  root.style.setProperty('--md-secondary', palette.secondary);
  root.style.setProperty('--md-ink-secondary', palette.secondary);
  root.style.setProperty('--md-critical', palette.critical);
  root.style.setProperty('--md-on-critical', palette.onCritical);
  root.style.setProperty('--md-warning', palette.warning);
  root.style.setProperty('--md-success', palette.success);
  root.style.setProperty('--md-border', palette.border);

  // GE-0027 Single Source of Truth Z-Index & Motion CSS Variable Sync
  root.style.setProperty('--z-sticky-header', String(Z_INDEX_TOKENS.stickyHeader));
  root.style.setProperty('--z-navigation-rail', String(Z_INDEX_TOKENS.navigationRail));
  root.style.setProperty('--z-floating-dock', String(Z_INDEX_TOKENS.floatingDock));
  root.style.setProperty('--z-overlay-base', String(Z_INDEX_TOKENS.overlayBase));
  root.style.setProperty('--z-overlay-step', String(Z_INDEX_TOKENS.overlayStep));
  root.style.setProperty('--z-toast', String(Z_INDEX_TOKENS.toast));

  const reducedMotion = settings.resolvedReduceMotion;
  root.style.setProperty('--md-motion-fast', `${reducedMotion ? MOTION_TOKENS.reducedDurationMs : MOTION_TOKENS.durationFastMs}ms`);
  root.style.setProperty('--md-motion-base', `${reducedMotion ? MOTION_TOKENS.reducedDurationMs : MOTION_TOKENS.durationBaseMs}ms`);
  root.style.setProperty('--md-motion-slow', `${reducedMotion ? MOTION_TOKENS.reducedDurationMs : MOTION_TOKENS.durationSlowMs}ms`);
  root.style.setProperty('--ease-out', MOTION_TOKENS.easingStandard);
  root.style.setProperty('--ease-press', MOTION_TOKENS.easingPress);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute(
      'content',
      settings.resolvedTheme === 'dark' ? DARK_PALETTE.background : CORE_PALETTE.background
    );
  }
}

function notifyAppearanceChanged(): void {
  const next = getAppearanceSettings();
  applyAppearanceToDocument(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: next }));
  }
}

export function setThemeMode(mode: ThemeMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(THEME_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setFontScaleMode(scale: FontScaleMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(FONT_SCALE_KEY, scale);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setMotionMode(mode: MotionMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(MOTION_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setAuroraBackdropMode(mode: AuroraBackdropMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(AURORA_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setDensityMode(mode: DensityMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(DENSITY_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setPlatformDesignLanguage(mode: PlatformDesignLanguage): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(PLATFORM_DESIGN_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setTransparencyMode(mode: TransparencyMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(TRANSPARENCY_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

export function setContrastMode(mode: ContrastMode): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(CONTRAST_KEY, mode);
  } catch {
    // ignore
  }
  notifyAppearanceChanged();
}

let initialized = false;

export function initAppearanceEngine(): () => void {
  const settings = getAppearanceSettings();
  applyAppearanceToDocument(settings);

  if (typeof window === 'undefined' || initialized) {
    return () => {};
  }
  initialized = true;

  const darkMq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const transMq = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
  const contrastMq = window.matchMedia?.('(prefers-contrast: more)');
  const onSystemChange = () => notifyAppearanceChanged();

  darkMq?.addEventListener?.('change', onSystemChange);
  motionMq?.addEventListener?.('change', onSystemChange);
  transMq?.addEventListener?.('change', onSystemChange);
  contrastMq?.addEventListener?.('change', onSystemChange);

  return () => {
    darkMq?.removeEventListener?.('change', onSystemChange);
    motionMq?.removeEventListener?.('change', onSystemChange);
    transMq?.removeEventListener?.('change', onSystemChange);
    contrastMq?.removeEventListener?.('change', onSystemChange);
    initialized = false;
  };
}

export function useAppearanceSettings(): AppearanceSettings {
  const [state, setState] = useState<AppearanceSettings>(() => getAppearanceSettings());

  useEffect(() => {
    const reconcileLatest = () => {
      const latest = getAppearanceSettings();
      applyAppearanceToDocument(latest);
      setState((prev) =>
        prev.themeMode === latest.themeMode &&
        prev.resolvedTheme === latest.resolvedTheme &&
        prev.fontScale === latest.fontScale &&
        prev.motionMode === latest.motionMode &&
        prev.resolvedReduceMotion === latest.resolvedReduceMotion &&
        prev.transparencyMode === latest.transparencyMode &&
        prev.resolvedReduceTransparency === latest.resolvedReduceTransparency &&
        prev.contrastMode === latest.contrastMode &&
        prev.resolvedHighContrast === latest.resolvedHighContrast &&
        prev.auroraMode === latest.auroraMode &&
        prev.resolvedAuroraMode === latest.resolvedAuroraMode &&
        prev.density === latest.density &&
        prev.platformDesign === latest.platformDesign &&
        prev.resolvedPlatformDesign === latest.resolvedPlatformDesign
          ? prev
          : latest
      );
    };

    reconcileLatest();

    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<AppearanceSettings>)?.detail;
      const latest = detail || getAppearanceSettings();
      setState(latest);
    };
    const onStorage = () => reconcileLatest();

    window.addEventListener(APPEARANCE_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return state;
}
