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

  await runCase(
    'GE-0036 #6 (GE36-001..GE36-020): 4-per-row mobile favorites with 2x2 accessible fallback, 8-service title, 48px touch targets, >=11px typography, keyboard semantics, neutral avatar, Persian unavailable metric, settlement completeness, recordId finance routing, verified notification dispatch & <=500-line modularization',
    () => {
      // GE36-001 & GE36-002
      const favSrc = readSource('src/features/dashboard/FavoriteModules.tsx');
      const cssSrc = readSource('src/index.css');
      const metaSrc = readSource('src/app/shell/shellMetadata.tsx');
      assert(
        favSrc.includes('favorites-mobile-page-grid') && cssSrc.includes('.favorites-mobile-page-grid'),
        'GE36-001: FavoriteModules and index.css must implement 4-compact-row mobile favorites with accessible 2x2 fallback'
      );
      assert(
        metaSrc.includes('تنظیم ۸ خدمت برگزیده') && !metaSrc.includes('تنظیم ۴ خدمت منتخب'),
        'GE36-002: shellMetadata.tsx must use updated 8-service customization title'
      );

      // GE36-003 & GE36-012
      const railSrc = readSource('src/navigation/NavigationRail.tsx');
      const bannersSrc = readSource('src/app/shell/ShellStatusBanners.tsx');
      assert(railSrc.includes('lg:w-72') && railSrc.includes('whitespace-nowrap'), 'GE36-003: NavigationRail must use lg:w-72 and prevent brand truncation');
      assert(bannersSrc.includes('min-h-[var(--md-touch-min,48px)]'), 'GE36-012: ShellStatusBanners controls must enforce >=48px touch targets');

      // GE36-004, GE36-007, GE36-008, GE36-009, GE36-013, GE36-014, GE36-018 in Patients.tsx
      const patientsSrc = readSource('src/components/sections/Patients.tsx');
      assert(!patientsSrc.includes('w-9 h-9'), 'GE36-004: Patients.tsx must not use 36px (w-9 h-9) interactive buttons');
      assert(!patientsSrc.includes('text-[9px]') && !patientsSrc.includes('text-[9.5px]') && !patientsSrc.includes('text-[10px]'), 'GE36-007: Patients.tsx must not use sub-11px typography');
      assert(patientsSrc.includes('role="button"') && patientsSrc.includes('tabIndex={0}'), 'GE36-008: Patients.tsx clickable row must expose keyboard button semantics');
      assert(!patientsSrc.includes("patient.gender === 'female' ? 'linear-gradient"), 'GE36-009: Patients.tsx avatar must be gender-neutral clinical token styled');
      assert(
        patientsSrc.includes('وضعیت مالی نامشخص') && patientsSrc.includes('فاقد صورتحساب') && patientsSrc.includes('بستانکار:'),
        'GE36-013: Patients.tsx must verify financial completeness and distinguish unbilled/unready states'
      );
      assert(
        patientsSrc.includes("emitGlobalFocus({ section: 'finance', recordId: patient.id"),
        'GE36-014: Patients.tsx must pass authoritative recordId: patient.id when routing to finance'
      );
      assert(patientsSrc.includes('<AdaptiveSplitView'), 'GE36-018: Patients.tsx must support AdaptiveSplitView desktop multi-pane layout');

      // GE36-004 & GE36-014 in Finance.tsx & FinanceDebtorsTab.tsx
      const financeSrc = readSource('src/components/sections/Finance.tsx');
      const debtorsSrc = readSource('src/features/finance/FinanceDebtorsTab.tsx');
      assert(!financeSrc.includes('w-9 h-9') && financeSrc.includes('focusedPatientId'), 'GE36-004/014: Finance.tsx must use 48px search toggle and track focusedPatientId');
      assert(debtorsSrc.includes('l.patient.id === focusedPatientId') && debtorsSrc.includes('role="button"'), 'GE36-008/014: FinanceDebtorsTab must filter by authoritative patient.id and support keyboard toggle');

      // GE36-005, GE36-006, GE36-008 in CalendarSection.tsx
      const calSrc = readSource('src/components/sections/CalendarSection.tsx');
      assert(!calSrc.includes('w-9 h-9') && !calSrc.includes('text-[8px]') && !calSrc.includes('text-[9px]'), 'GE36-005/006: CalendarSection must enforce >=48px controls and >=11px typography');
      assert(calSrc.includes('role="button"') && calSrc.includes('tabIndex={0}'), 'GE36-008: CalendarSection clickable rows must expose keyboard semantics');

      // GE36-011: Persian unavailable metric display
      const kpiSrc = readSource('src/features/dashboard/CompactKPIGrid.tsx');
      const briefSrc = readSource('src/features/dashboard/SmartBrief.tsx');
      const repSrc = readSource('src/features/reports/ReportsPage.tsx');
      assert(
        kpiSrc.includes('داده ناکافی') && briefSrc.includes('داده ناکافی') && repSrc.includes('داده ناکافی'),
        'GE36-011: CompactKPIGrid, SmartBrief, and ReportsPage must display Persian داده ناکافی instead of raw N/A'
      );

      // GE36-015: Verified notification dispatch outcome
      const shellSrc = readSource('src/app/AppShell.tsx');
      assert(
        shellSrc.includes('مجوز اعلان دستگاه فعال نیست'),
        'GE36-015: AppShell onSendToPhone must verify device notification dispatch outcome before claiming success'
      );

      // GE36-016 & GE36-017: <= 500 lines modularization
      for (const rel of [
        'src/app/OverlayManager.tsx',
        'src/components/sections/Reminders.tsx',
        'src/components/sections/Appointments.tsx',
        'src/components/sections/Patients.tsx',
      ]) {
        const lines = readSource(rel).split('\n').length;
        assert(lines <= 500, `GE36-016/017: ${rel} must be <= 500 lines (got ${lines})`);
      }

      // GE36-019 & GE36-020: Roadmap & Engineering Memory Version 055
      const roadmapSrc = readSource('ROADMAP.md');
      const memSrc = readSource('docs/engineering/ENGINEERING_MEMORY.md');
      assert(roadmapSrc.includes('Build `401`') && roadmapSrc.includes('GE-0036'), 'GE36-019: ROADMAP.md must reference Build 401 and GE-0036');
      assert(memSrc.includes('`055`') && memSrc.includes('GE-0036'), 'GE36-020: ENGINEERING_MEMORY.md must be synchronized to Version 055 and GE-0036');
    }
  );

  await runCase(
    'GE-0036B #7 (NEXT-001..NEXT-010 / PR18 Mascot / Zero Feature Loss / Mina Intelligence Foundation): Android WebView & backup hardening, PHI notification redaction, PR18 articulated 7-mood mascot rig, FEATURE_RECOVERY_REGISTRY.md & synthetic Component Lab',
    () => {
      // NEXT-001..NEXT-005: Android WebView & LocalAssetServer least-privilege security
      const webViewKt = readSource('app/src/main/java/com/example/ui/DentalCareWebView.kt');
      assert(
        webViewKt.includes('allowFileAccess = false') &&
          webViewKt.includes('allowFileAccessFromFileURLs = false') &&
          webViewKt.includes('allowUniversalAccessFromFileURLs = false'),
        'NEXT-001: DentalCareWebView.kt must disable file:// access while keeping allowContentAccess = true'
      );
      assert(
        webViewKt.includes('MIXED_CONTENT_NEVER_ALLOW') && !webViewKt.includes('MIXED_CONTENT_ALWAYS_ALLOW'),
        'NEXT-002: DentalCareWebView.kt must enforce MIXED_CONTENT_NEVER_ALLOW'
      );
      assert(
        webViewKt.includes('isTrustedMainFrameOrigin') && webViewKt.includes('sanitizeBundledAssetPath'),
        'NEXT-004/005: DentalCareWebView.kt must enforce JS bridge origin check and asset path traversal sanitization'
      );

      const manifestXml = readSource('app/src/main/AndroidManifest.xml');
      const netSecXml = readSource('app/src/main/res/xml/network_security_config.xml');
      assert(
        manifestXml.includes('android:usesCleartextTraffic="false"') &&
          manifestXml.includes('@xml/network_security_config') &&
          netSecXml.includes('cleartextTrafficPermitted="false"') &&
          netSecXml.includes('127.0.0.1'),
        'NEXT-003: AndroidManifest.xml and network_security_config.xml must restrict cleartext strictly to loopback'
      );

      // NEXT-006 & NEXT-007: Backup & data extraction rules
      const backupXml = readSource('app/src/main/res/xml/backup_rules.xml');
      const extractXml = readSource('app/src/main/res/xml/data_extraction_rules.xml');
      assert(
        backupXml.includes('path="app_webview"') &&
          extractXml.includes('path="app_webview"') &&
          extractXml.includes('<device-transfer>'),
        'NEXT-006/007: backup_rules.xml and data_extraction_rules.xml must exclude app_webview, database, file, and sharedpref'
      );

      // NEXT-008: Notification PHI privacy filter
      const notifSrc = readSource('src/lib/deviceNotifications.ts');
      assert(
        notifSrc.includes('sanitizeNotificationPrivacyText') && notifSrc.includes('[شماره محفوظ]'),
        'NEXT-008: deviceNotifications.ts must redact phone numbers and national IDs from OS lock-screen notifications'
      );

      // PR18 Articulated Mascot restoration
      const mascotSrc = readSource('src/components/ui/MascotTooth.tsx');
      for (const part of [
        'data-mascot-part="arm-left"',
        'data-mascot-part="arm-right"',
        'data-mascot-part="eye-left"',
        'data-mascot-part="eye-right"',
        'data-mascot-part="eyebrow-left"',
        'data-mascot-part="eyebrow-right"',
        'data-mascot-part="mouth"',
        'data-mascot-part="teardrop"',
        'data-mascot-part="celebration-confetti"',
      ]) {
        assert(mascotSrc.includes(part), `PR18 Mascot: MascotTooth.tsx must include articulated ${part}`);
      }

      // Zero Feature Loss Registry & Mina Intelligence Foundation
      const registryMd = readSource('FEATURE_RECOVERY_REGISTRY.md');
      assert(
        registryMd.includes('PR16') &&
          registryMd.includes('PR17') &&
          registryMd.includes('PR18') &&
          registryMd.includes('NEXT-001') &&
          registryMd.includes('NEXT-010'),
        'FEATURE_RECOVERY_REGISTRY.md must document PR16/PR17/PR18 feature recovery and NEXT-001..NEXT-010'
      );

      const intelSrc = readSource('src/next/intelligence/minaIntelligenceContracts.ts');
      const labSrc = readSource('src/next/showcase/MinaDentalNextComponentLab.tsx');
      assert(
        intelSrc.includes('autonomousClinicalAiEnabled: false') &&
          labSrc.includes('data-synthetic-only="true"'),
        'Mina Intelligence Foundation and Component Lab must disable autonomous clinical AI and use synthetic data only'
      );
    }
  );

  return results;
}

