import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SELECTED_HOME_SERVICES,
  MAX_SELECTED_HOME_SERVICES,
  MOBILE_FAVORITES_PAGE_SIZE,
  normalizeSelectedHomeServices,
  loadSelectedHomeServices,
  saveSelectedHomeServices,
  moveSelectedHomeServiceByStep,
} from '../src/lib/navigationStack';
import {
  CORE_PALETTE,
  DARK_PALETTE,
  HIGH_CONTRAST_LIGHT_PALETTE,
  HIGH_CONTRAST_DARK_PALETTE,
  meetsWcagAA,
  resolveSurfaceTokens,
  BREAKPOINT_TOKENS,
  resolveViewportClass,
} from '../src/design-system/tokens';
import { buildShellBreadcrumbs } from '../src/app/shell/ShellBreadcrumbs';

export interface TestCaseResult {
  name: string;
  passed: boolean;
  error?: string;
}

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

export async function runAllGe0035AdaptiveShellTests(): Promise<TestCaseResult[]> {
  const results: TestCaseResult[] = [];

  const runCase = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err) {
      results.push({
        name,
        passed: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  await runCase(
    'GE-0035 #1 (UX-001/UX-002/UX-009): 8 favorite modules cap, non-destructive v2->v3 migration & non-drag step reorder',
    () => {
      assert(MAX_SELECTED_HOME_SERVICES === 8, 'MAX_SELECTED_HOME_SERVICES must be 8');
      assert(MOBILE_FAVORITES_PAGE_SIZE === 4, 'MOBILE_FAVORITES_PAGE_SIZE must be 4 (4+4 mobile pager)');
      assert(DEFAULT_SELECTED_HOME_SERVICES.length === 8, 'DEFAULT_SELECTED_HOME_SERVICES must contain 8 defaults');

      // Normalization enforces uniqueness and max 8
      const norm = normalizeSelectedHomeServices([
        'patients',
        'patients',
        'appointments',
        'treatments',
        'finance',
        'calendar',
        'lab',
        'implants',
        'reminders',
        'inventory',
        'settings',
      ]);
      assert(norm.length === 8, `Expected max 8 normalized items, got ${norm.length}`);
      assert(new Set(norm).size === 8, 'Normalized favorite services must be unique');

      // Non-destructive v2 -> v3 migration using mocked localStorage
      const store = new Map<string, string>();
      const origStorage = (globalThis as Record<string, unknown>).localStorage;
      (globalThis as Record<string, unknown>).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
      };
      try {
        // Case A: legacy v2 custom preference must be preserved
        store.set('minadental_home_selected_services_v2', JSON.stringify(['lab', 'implants', 'patients']));
        const migratedCustom = loadSelectedHomeServices();
        assert(
          JSON.stringify(migratedCustom) === JSON.stringify(['lab', 'implants', 'patients']),
          `Custom legacy v2 preference must be preserved, got ${JSON.stringify(migratedCustom)}`
        );

        // Case B: legacy v2 untouched default 4 upgrades cleanly to 8 defaults
        store.clear();
        store.set(
          'minadental_home_selected_services_v2',
          JSON.stringify(['patients', 'appointments', 'treatments', 'finance'])
        );
        const migratedDefault = loadSelectedHomeServices();
        assert(
          migratedDefault.length === 8 && migratedDefault[0] === 'patients' && migratedDefault[7] === 'reminders',
          `Default legacy v2 must upgrade cleanly to 8 defaults, got ${JSON.stringify(migratedDefault)}`
        );

        // Non-drag step reorder
        const initial = saveSelectedHomeServices(['patients', 'appointments', 'treatments', 'finance']);
        const movedDown = moveSelectedHomeServiceByStep(initial, 0, 1);
        assert(
          movedDown[0] === 'appointments' && movedDown[1] === 'patients',
          'moveSelectedHomeServiceByStep(+1) must swap item downward'
        );
        const movedUp = moveSelectedHomeServiceByStep(movedDown, 1, -1);
        assert(
          movedUp[0] === 'patients' && movedUp[1] === 'appointments',
          'moveSelectedHomeServiceByStep(-1) must swap item upward'
        );
      } finally {
        if (origStorage === undefined) {
          delete (globalThis as Record<string, unknown>).localStorage;
        } else {
          (globalThis as Record<string, unknown>).localStorage = origStorage;
        }
      }
    }
  );

  await runCase(
    'GE-0035 #2 (UX-004/UX-007): Design System 2.0 High Contrast palettes, Reduced Transparency surfaces & breakpoint tokens',
    () => {
      assert(
        meetsWcagAA(HIGH_CONTRAST_LIGHT_PALETTE.text, HIGH_CONTRAST_LIGHT_PALETTE.background),
        'HIGH_CONTRAST_LIGHT_PALETTE text/background must pass WCAG AA'
      );
      assert(
        meetsWcagAA(HIGH_CONTRAST_DARK_PALETTE.text, HIGH_CONTRAST_DARK_PALETTE.background),
        'HIGH_CONTRAST_DARK_PALETTE text/background must pass WCAG AA'
      );
      const reducedLight = resolveSurfaceTokens('apple', 'light', { reduceTransparency: true });
      const reducedDark = resolveSurfaceTokens('apple', 'dark', { reduceTransparency: true });
      assert(reducedLight.blurRadius === '0px' && reducedDark.blurRadius === '0px', 'Reduced transparency surfaces must disable backdrop blur');
      assert(
        BREAKPOINT_TOKENS.narrowMobilePx === 320 &&
          BREAKPOINT_TOKENS.desktopPx === 1024 &&
          resolveViewportClass(390) === 'compact' &&
          resolveViewportClass(1440) === 'wide',
        'Breakpoint tokens must define standard 9-viewport thresholds and viewport classes'
      );

      const settingsSrc = readSource('src/components/sections/SettingsSection.tsx');
      assert(
        settingsSrc.includes('appearance_transparency_reduce') || settingsSrc.includes('appearance_transparency_${id}'),
        'SettingsSection must expose Reduced Transparency toggle controls'
      );
      assert(
        settingsSrc.includes('appearance_contrast_more') || settingsSrc.includes('appearance_contrast_${id}'),
        'SettingsSection must expose High Contrast toggle controls'
      );
    }
  );

  await runCase(
    'GE-0035 #3 (UX-005/UX-006/UX-011/UX-012): Permanent PriorityAction, physical RTL safe-area, unclipped FloatingDock focus rings, expandable sidebar & breadcrumbs',
    () => {
      const dashSrc = readSource('src/features/dashboard/DashboardPage.tsx');
      assert(!dashSrc.includes('showPriorityAlert'), 'DashboardPage must never conditionally hide PriorityAction by viewport height');
      assert(dashSrc.includes('data-priority-always-visible="true"'), 'DashboardPage must declare permanent priority visibility');

      const cssSrc = readSource('src/index.css');
      assert(
        cssSrc.includes('padding-left: var(--safe-left);') && cssSrc.includes('padding-right: var(--safe-right);'),
        'index.css .app-shell-viewport must use physical padding-left/right for safe-area insets in RTL'
      );
      assert(!cssSrc.includes('padding-inline-start: var(--safe-left)'), 'index.css must NOT map --safe-left to logical padding-inline-start');

      const dockSrc = readSource('src/navigation/FloatingDock.tsx');
      assert(!dockSrc.includes('sm:px-2.5'), 'FloatingDock must NOT override safe-area-inset-left/right with sm:px-2.5 in landscape');
      assert(!dockSrc.includes('overflow-hidden'), 'FloatingDock must NOT use overflow-hidden that clips focus-visible rings');

      const railSrc = readSource('src/navigation/NavigationRail.tsx');
      assert(railSrc.includes('data-testid="sidebar_expand_toggle"'), 'NavigationRail must expose expandable desktop sidebar toggle');

      const shellSrc = readSource('src/app/AppShell.tsx');
      const shellLines = shellSrc.split('\n').length;
      assert(shellLines <= 300, `AppShell.tsx must remain <= 300 lines (got ${shellLines})`);
      assert(shellSrc.includes('<ShellBreadcrumbs'), 'AppShell must render ShellBreadcrumbs for Tablet/Desktop deep routes');

      // Breadcrumb trail verification
      assert(buildShellBreadcrumbs('dashboard').length === 0, 'Dashboard has no breadcrumb trail');
      const customizeTrail = buildShellBreadcrumbs('customize_services');
      assert(customizeTrail.length === 3 && customizeTrail[1].route === 'services', 'customize_services breadcrumb trail must link to home and services');
      const patientFormTrail = buildShellBreadcrumbs('patient_form');
      assert(patientFormTrail.length === 3 && patientFormTrail[1].route === 'patients', 'patient_form breadcrumb trail must link to home and patients');
    }
  );

  await runCase(
    'GE-0035 #4 (UX-008): Zero hardcoded Dr. Mehdi Amiri / manager / assistant identity fallbacks in shell, guardian & clinical panels',
    () => {
      const filesToAudit = [
        'src/navigation/NavigationRail.tsx',
        'src/app/shell/AdaptiveTopBar.tsx',
        'src/lib/supabaseGuardian.ts',
        'src/app/AppProviders.tsx',
        'src/app/OverlayManager.tsx',
        'src/components/PalmerChart.tsx',
        'src/features/patients/ClinicalNotesPanel.tsx',
        'src/features/patients/PatientClinicalTabs.tsx',
        'src/components/sections/Lab.tsx',
      ];
      for (const rel of filesToAudit) {
        const src = readSource(rel);
        assert(!src.includes('دکتر مهدی امیری'), `${rel} must NOT contain hardcoded fallback identity 'دکتر مهدی امیری'`);
      }

      const topBarSrc = readSource('src/app/shell/AdaptiveTopBar.tsx');
      assert(!topBarSrc.includes("|| 'مدیر'"), "AdaptiveTopBar must NOT fall back to 'مدیر'");
      const railSrc = readSource('src/navigation/NavigationRail.tsx');
      assert(!railSrc.includes("|| 'assistant'"), "NavigationRail must NOT fall back to 'assistant'");
      assert(railSrc.includes('کاربر احرازنشده'), 'NavigationRail must display honest unauthenticated label');
    }
  );

  await runCase(
    'GE-0035 #5 (FIX 1/FIX 2): Semantic foreground tokens (--md-on-primary/--md-on-critical) >=4.5:1 across themes & collapsed sidebar vertical header',
    () => {
      for (const [name, p] of [
        ['CORE_PALETTE', CORE_PALETTE],
        ['DARK_PALETTE', DARK_PALETTE],
        ['HIGH_CONTRAST_LIGHT_PALETTE', HIGH_CONTRAST_LIGHT_PALETTE],
        ['HIGH_CONTRAST_DARK_PALETTE', HIGH_CONTRAST_DARK_PALETTE],
      ] as const) {
        assert(meetsWcagAA(p.onPrimary, p.primary), `${name}.onPrimary must meet WCAG AA >=4.5:1 on ${name}.primary`);
        assert(meetsWcagAA(p.onCritical, p.critical), `${name}.onCritical must meet WCAG AA >=4.5:1 on ${name}.critical`);
      }

      const cssSrc = readSource('src/index.css');
      assert(cssSrc.includes('--md-on-primary'), 'src/index.css must define --md-on-primary');
      assert(cssSrc.includes('--md-on-critical'), 'src/index.css must define --md-on-critical');

      const prioritySrc = readSource('src/features/dashboard/PriorityAction.tsx');
      assert(prioritySrc.includes('--md-on-primary'), 'PriorityAction must use --md-on-primary');
      assert(prioritySrc.includes('--md-on-critical'), 'PriorityAction must use --md-on-critical');
      assert(!prioritySrc.includes('text-white'), 'PriorityAction CTA must NOT hardcode text-white');

      const railSrc = readSource('src/navigation/NavigationRail.tsx');
      assert(railSrc.includes('flex-col items-center justify-center gap-2'), 'NavigationRail collapsed header must stack vertically');
      assert(railSrc.includes('data-testid="sidebar_brand_home_btn"'), 'NavigationRail must expose sidebar_brand_home_btn');

      const mascotSrc = readSource('src/components/ui/MascotTooth.tsx');
      assert(mascotSrc.includes('pointer-events-none'), 'MascotTooth decorative SVG must use pointer-events-none');
    }
  );

  return results;
}
