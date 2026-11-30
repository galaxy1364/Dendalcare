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
import { getMutationOutcome, verifyServerMutation } from '../src/lib/supabaseGuardian';
import { computeMascotMood } from '../src/app/providers/NotificationReadModel';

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
    'GE-0036B #7 (CONTINUITY 060 / REG-026 & REG-027 / Mina Living Tooth Limbless Contract / NEXT-001..NEXT-010 / Zero Feature Loss): TS2345 recovery, strict getMutationOutcome, limbless 7-state tooth mascot, QUALITY_GATES.md & 19-route/30-domain inventory',
    () => {
      // 1. REG-026 / ENT-001 / ENT-002 / ENT-011: Reminders.tsx TS2345 fix & unified financialCommandService + strict getMutationOutcome
      const remindersSrc = readSource('src/components/sections/Reminders.tsx');
      assert(
        remindersSrc.includes('res: Parameters<typeof getMutationOutcome>[0]'),
        'REG-026: Reminders.tsx applyMutationFeedback must use res: Parameters<typeof getMutationOutcome>[0]'
      );
      assert(
        remindersSrc.includes('clearOrBounceInstrumentCommand') &&
          remindersSrc.includes('postInstallmentPaymentCommand') &&
          !remindersSrc.includes(".from('installments').update"),
        'ENT-011 / UI-021: Reminders.tsx quick check clearing and installment payment must route through atomic financialCommandService without split installments.update'
      );

      // Verify getMutationOutcome and verifyServerMutation reject empty, null-data, and unconfirmed responses
      assert(
        getMutationOutcome(null) === 'error' &&
          getMutationOutcome(undefined) === 'error' &&
          getMutationOutcome({}) === 'error' &&
          getMutationOutcome({ data: null, error: null }) === 'error' &&
          getMutationOutcome({ data: [], error: null }) === 'error' &&
          getMutationOutcome({ data: [{ id: '1' }], error: null, serverConfirmed: false }) === 'error' &&
          getMutationOutcome({ data: [{ id: '1' }], error: null, ok: false }) === 'error' &&
          getMutationOutcome({ data: [{ id: '1' }], error: null, status: 500 }) === 'error' &&
          verifyServerMutation({}) === false &&
          verifyServerMutation({ data: null, error: null }) === false,
        'ENT-002: getMutationOutcome and verifyServerMutation must reject null, empty {}, null-data without confirmation, ok=false, serverConfirmed=false, and non-2xx statuses'
      );
      assert(
        getMutationOutcome({ data: [{ id: '1' }], error: null }) === 'confirmed' &&
          getMutationOutcome({ affectedRows: 1, error: null }) === 'confirmed' &&
          getMutationOutcome({ serverConfirmed: true, error: null }) === 'confirmed' &&
          getMutationOutcome({ queuedOffline: true, status: 202, error: null }) === 'queued_offline',
        'ENT-002: getMutationOutcome must confirm valid non-empty/serverConfirmed responses and report queued_offline for 202/queuedOffline'
      );

      // 2. NEXT-001..NEXT-008: Android WebView & backup hardening + notification PHI privacy filter
      const webViewKt = readSource('app/src/main/java/com/example/ui/DentalCareWebView.kt');
      assert(
        webViewKt.includes('allowFileAccess = false') &&
          webViewKt.includes('allowFileAccessFromFileURLs = false') &&
          webViewKt.includes('allowUniversalAccessFromFileURLs = false') &&
          webViewKt.includes('MIXED_CONTENT_NEVER_ALLOW') &&
          !webViewKt.includes('MIXED_CONTENT_ALWAYS_ALLOW') &&
          webViewKt.includes('isTrustedMainFrameOrigin') &&
          webViewKt.includes('sanitizeBundledAssetPath'),
        'NEXT-001..005: DentalCareWebView.kt must enforce least-privilege file access, mixed content, JS bridge origin check, and path sanitization'
      );

      const manifestXml = readSource('app/src/main/AndroidManifest.xml');
      const netSecXml = readSource('app/src/main/res/xml/network_security_config.xml');
      const backupXml = readSource('app/src/main/res/xml/backup_rules.xml');
      const extractXml = readSource('app/src/main/res/xml/data_extraction_rules.xml');
      assert(
        manifestXml.includes('android:usesCleartextTraffic="false"') &&
          netSecXml.includes('cleartextTrafficPermitted="false"') &&
          backupXml.includes('path="app_webview"') &&
          extractXml.includes('path="app_webview"'),
        'NEXT-003/006/007: Android manifest, network security config, and backup rules must enforce loopback-only cleartext and exclude sensitive WebView domains'
      );

      const notifSrc = readSource('src/lib/deviceNotifications.ts');
      assert(
        notifSrc.includes('sanitizeNotificationPrivacyText') && notifSrc.includes('[شماره محفوظ]'),
        'NEXT-008: deviceNotifications.ts must redact phone numbers and national IDs from OS lock-screen notifications'
      );

      // 3. Section 03 FINAL BRAND CONTRACT: Mina Living Tooth (Limbless Single Anatomical Tooth Silhouette)
      const mascotSrc = readSource('src/components/ui/MascotTooth.tsx');
      assert(
        mascotSrc.includes('data-mascot-contract="mina-living-tooth"') &&
          mascotSrc.includes('data-mascot-limbless="true"') &&
          mascotSrc.includes('data-mascot-frameless="true"') &&
          mascotSrc.includes("mood = 'neutral'"),
        'ENT-004: MascotTooth.tsx must enforce mina-living-tooth limbless contract with neutral default mood'
      );
      assert(
        !mascotSrc.includes('data-mascot-part="arm-left"') &&
          !mascotSrc.includes('data-mascot-part="arm-right"') &&
          !mascotSrc.includes('mascot-arm-left') &&
          !mascotSrc.includes('mascot-arm-right'),
        'ENT-004: MascotTooth.tsx MUST NOT contain arms, hands, legs, or human body parts'
      );
      for (const facialPart of [
        'data-mascot-part="whole-tooth"',
        'data-mascot-part="tooth-silhouette"',
        'data-mascot-part="facial-expression"',
        'data-mascot-part="eye-left"',
        'data-mascot-part="eye-right"',
        'data-mascot-part="eyebrow-left"',
        'data-mascot-part="eyebrow-right"',
        'data-mascot-part="mouth"',
        'data-mascot-part="teardrop"',
        'data-mascot-part="celebration-confetti"',
        'data-mascot-eye-direction=',
      ]) {
        assert(mascotSrc.includes(facialPart), `ENT-004: MascotTooth.tsx must include facial animation feature ${facialPart}`);
      }
      assert(
        computeMascotMood([], 0, { isOnline: true, isAuthorized: true, isDataReady: false }) === 'neutral',
        'ENT-004: computeMascotMood must default to neutral when isDataReady is false'
      );

      // 4. REG-027 Triple Verification & Zero Feature Loss Registry
      const qualityGatesMd = readSource('docs/engineering/QUALITY_GATES.md');
      const regRegistryMd = readSource('docs/engineering/REGRESSION_REGISTRY.md');
      const featureRegistryMd = readSource('FEATURE_RECOVERY_REGISTRY.md');
      assert(
        qualityGatesMd.includes('REG-027') &&
          qualityGatesMd.includes('GATE A') &&
          qualityGatesMd.includes('GATE B') &&
          qualityGatesMd.includes('GATE C') &&
          qualityGatesMd.includes('ENT-018') &&
          regRegistryMd.includes('REG-027'),
        'REG-027: QUALITY_GATES.md and REGRESSION_REGISTRY.md must codify Triple Verification (GATE A/B/C) and ENT-001..ENT-018'
      );
      assert(
        featureRegistryMd.includes('PR16') &&
          featureRegistryMd.includes('PR17') &&
          featureRegistryMd.includes('PR18') &&
          featureRegistryMd.includes('Mina Living Tooth') &&
          featureRegistryMd.includes('19-Route Inventory') &&
          featureRegistryMd.includes('30 Operational Enterprise Domains'),
        'ENT-008/015: FEATURE_RECOVERY_REGISTRY.md must document PR16/PR17/PR18 recovery, Mina Living Tooth supersession, 19 routes, and 30 domains'
      );

      const intelSrc = readSource('src/next/intelligence/minaIntelligenceContracts.ts');
      const labSrc = readSource('src/next/showcase/MinaDentalNextComponentLab.tsx');
      assert(
        intelSrc.includes('autonomousClinicalAiEnabled: false') &&
          labSrc.includes('data-synthetic-only="true"'),
        'ENT-014: Mina Intelligence Foundation and Component Lab must disable autonomous clinical AI and use synthetic data only'
      );
    }
  );

  await runCase(
    'GE-0036C #8: Compact Adaptive Shell, live Jalali calendar top dock, mobile dashboard hierarchy & zero automatic identity mutations',
    () => {
      // 1. AdaptiveTopBar Compact Top Dock (64-72px, live Jalali date + Tehran time, no branch text dump)
      const topBarSrc = readSource('src/app/shell/AdaptiveTopBar.tsx');
      assert(topBarSrc.includes('toJalaliShortStr') && topBarSrc.includes('getTehranTimeStr'), 'AdaptiveTopBar must render live Persian Jalali date and Tehran time');
      assert(topBarSrc.includes('min-h-[64px]') && topBarSrc.includes('max-h-[72px]'), 'AdaptiveTopBar must enforce 64-72px target header height');
      assert(topBarSrc.includes('onOpenCalendar'), 'AdaptiveTopBar date control must link to CalendarSection');
      assert(!topBarSrc.includes('کاربر آنلاین'), 'AdaptiveTopBar must remove online-user text from top dock');

      // 2. Dashboard Mobile Hierarchy: Banner -> Favorites (4+4) -> QuickActions -> SmartBrief -> PriorityAction
      const dashSrc = readSource('src/features/dashboard/DashboardPage.tsx');
      const favIdx = dashSrc.indexOf('<FavoriteModules');
      const quickIdx = dashSrc.indexOf('<QuickActionsRow');
      const briefIdx = dashSrc.indexOf('<SmartBrief');
      const priorityIdx = dashSrc.indexOf('<PriorityAction');
      assert(favIdx !== -1 && quickIdx !== -1 && briefIdx !== -1 && priorityIdx !== -1, 'DashboardPage must include all 4 core components');
      assert(dashSrc.includes('order-2 xl:order-2') && dashSrc.includes('order-3 xl:order-1'), 'DashboardPage must place 8 FavoriteModules at order-2 on mobile for immediate viewport visibility');

      // 3. SmartBrief Compact Overview (Target 96-128 CSS px)
      const briefSrc = readSource('src/features/dashboard/SmartBrief.tsx');
      assert(briefSrc.includes('dashboard_smart_summary'), 'SmartBrief must provide dashboard_smart_summary testid');
      assert(briefSrc.includes('dashboard_refresh_btn') && briefSrc.includes('smart_overview_reports_btn'), 'SmartBrief must retain refresh and reports actions');
      assert(briefSrc.includes('UNAVAILABLE_METRIC_FA'), 'SmartBrief must never substitute unknown values with zero');

      // 4. SectionStatusBanner Sanitized Diagnostics
      const bannerSrc = readSource('src/components/shared/SectionStatusBanner.tsx');
      assert(bannerSrc.includes('sanitized_error_diagnostics'), 'SectionStatusBanner must format unauthorized database diagnostics cleanly');

      // 5. SettingsSection: Zero unauthorized automatic identity mutations
      const settingsSrc = readSource('src/components/sections/SettingsSection.tsx');
      assert(!settingsSrc.includes('مینا مازندرانی'), 'SettingsSection must have ZERO automatic database mutations replacing clinic/physician identity');
    }
  );

  await runCase(
    'GE-0036D #9: Universal UI Control Architecture, UI-001..UI-004 Recovery & REG-028..REG-031 Compliance',
    () => {
      // 1. UI-001: AdaptiveTopBar non-truncation and responsive height
      const topBarSrc = readSource('src/app/shell/AdaptiveTopBar.tsx');
      assert(!topBarSrc.includes('whitespace-nowrap truncate'), 'UI-001: AdaptiveTopBar clinic title must not use truncate class');
      assert(topBarSrc.includes('sm:max-h-[72px]'), 'UI-001: AdaptiveTopBar must use flexible responsive height');

      // 2. UI-002: QBankTile semantic button with aria-labelledby and aria-describedby
      const tileSrc = readSource('src/components/ui/QBankTile.tsx');
      assert(tileSrc.includes('aria-labelledby=') && tileSrc.includes('titleId'), 'UI-002: QBankTile must link visible label via aria-labelledby');
      assert(tileSrc.includes('aria-describedby={hasDesc ? descId : undefined}'), 'UI-002: QBankTile must separate dynamic count into aria-describedby');
      assert(tileSrc.includes('<button'), 'UI-002: QBankTile must use native semantic button');

      // 3. UI-003: Branch synchronization in authorized context interface
      const releaseGateSrc = readSource('tests/e2e/release-gate.spec.ts');
      assert(releaseGateSrc.includes("data-active-branch', 'true'"), 'UI-003: release-gate test must assert active branch on authorized switcher');

      // 4. UI-004: Floating point LayoutUnit precision tolerance
      const p0Src = readSource('tests/e2e/p0-enterprise-foundation.spec.ts');
      assert(p0Src.includes('rect.width + 0.001'), 'UI-004: Touch target assertion must apply documented 0.001px numerical tolerance');

      // 5. REG-028..REG-031 in REGRESSION_REGISTRY.md
      const regSrc = readSource('docs/engineering/REGRESSION_REGISTRY.md');
      assert(regSrc.includes('REG-028') && regSrc.includes('REG-029') && regSrc.includes('REG-030') && regSrc.includes('REG-031'), 'REGRESSION_REGISTRY.md must document REG-028..REG-031');

      // 6. UI_CONTROL_REGISTRY.md exists and documents modules
      const controlRegistry = readSource('docs/engineering/UI_CONTROL_REGISTRY.md');
      assert(controlRegistry.includes('UI_CONTROL_REGISTRY.md') && controlRegistry.includes('Dashboard') && controlRegistry.includes('topbar_branch_subtitle'), 'UI_CONTROL_REGISTRY.md must document full inventory');
    }
  );

  return results;
}

