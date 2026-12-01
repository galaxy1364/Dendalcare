#!/usr/bin/env node
/**
 * MinaDental Continuity 070 (GE-0036F — REG-050)
 * Automated Module Boundary & Versioned Contract Enforcement Gate
 *
 * Fails closed (exit 1) when:
 * - Declared publicContracts or uiPilot files in docs/architecture/MODULE_MANIFEST.json are missing.
 * - Appointments UI presentation/orchestration components import runtime `supabase` or `useRealtimeTable` directly.
 * - Appointments V2 Pilot couples back to V1 presentation (`components/sections/Appointments`).
 * - Pure Appointments domain/application port imports React or runtime Supabase.
 * - Versioned contract symbols are missing from the Appointments & Patients public ports.
 * - Closed cross-module direct table writes regress in StaffSection or CalendarSection.
 * - Domain/command contract modules reverse-import UI sections (`src/components/sections/*`).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'docs/architecture/MODULE_MANIFEST.json');

function readFileOrThrow(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required file: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function hasRuntimeSupabaseImport(src) {
  // Strip `import type { ... } from ...` statements before checking runtime imports
  const withoutTypeImports = src.replace(/^\s*import\s+type\s+[\s\S]*?;\s*$/gm, '');
  return /\bimport\s+[^;]*\bsupabase\b[^;]*from\s+['"]@\/lib\/supabase['"]/.test(withoutTypeImports);
}

function hasDirectUseRealtimeTableImport(src) {
  const withoutTypeImports = src.replace(/^\s*import\s+type\s+[\s\S]*?;\s*$/gm, '');
  return /\buseRealtimeTable\b/.test(withoutTypeImports);
}

export function evaluateModuleBoundaries(rootDir = ROOT) {
  const violations = [];
  const checks = [];

  const check = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) violations.push(`${name}: ${detail}`);
  };

  const manifestFull = path.join(rootDir, 'docs/architecture/MODULE_MANIFEST.json');
  if (!fs.existsSync(manifestFull)) {
    violations.push('manifest_exists: docs/architecture/MODULE_MANIFEST.json is missing');
    return { ok: false, checks, violations };
  }

  const manifest = JSON.parse(fs.readFileSync(manifestFull, 'utf8'));
  check(
    'manifest_structure',
    manifest.routesCount === 19 &&
      manifest.boundedAreasCount === 20 &&
      Array.isArray(manifest.boundedAreas) &&
      manifest.boundedAreas.length === 20,
    `routesCount=${manifest.routesCount}, boundedAreasCount=${manifest.boundedAreasCount}`
  );

  // 1. Verify all declared publicContracts & uiPilot anchors exist on disk
  const declaredContractFiles = new Set();
  for (const area of manifest.boundedAreas ?? []) {
    for (const rel of area.publicContracts ?? []) {
      declaredContractFiles.add(rel);
      const exists = fs.existsSync(path.join(rootDir, rel));
      check(`contract_exists:${area.id}:${rel}`, exists, exists ? 'present' : `missing ${rel}`);
    }
    if (area.uiPilot) {
      for (const [k, rel] of Object.entries(area.uiPilot)) {
        if (typeof rel === 'string' && rel.startsWith('src/')) {
          const exists = fs.existsSync(path.join(rootDir, rel));
          check(`ui_pilot_exists:${area.id}.${k}`, exists, exists ? 'present' : `missing ${rel}`);
        }
      }
      if (area.id === 'appointments') {
        check(
          'appointments_default_v1',
          area.uiPilot.defaultVersion === 'v1',
          `defaultVersion=${area.uiPilot.defaultVersion}`
        );
      }
    }
  }

  // 2. Appointments 3-layer separation (UI -> Application Port / Domain -> Data Access & Command Ports)
  const appointmentsV1Src = readFileOrThrow('src/components/sections/Appointments.tsx');
  const appointmentsV2Src = readFileOrThrow('src/features/appointments/AppointmentsV2PilotView.tsx');
  const appointmentsPortSrc = readFileOrThrow('src/features/appointments/appointmentsApplicationPort.ts');
  const appointmentsDataSrc = readFileOrThrow('src/features/appointments/useAppointmentsModuleData.ts');
  const appointmentsCardSrc = readFileOrThrow('src/features/appointments/AppointmentDayCardList.tsx');
  const appointmentsSubSrc = readFileOrThrow('src/features/appointments/AppointmentSubViews.tsx');
  const patientQuickCreateSrc = readFileOrThrow('src/features/patients/patientQuickCreatePort.ts');

  check(
    'appointments_v1_zero_runtime_supabase',
    !hasRuntimeSupabaseImport(appointmentsV1Src) && !appointmentsV1Src.includes('supabase.from('),
    'Appointments.tsx must not import runtime supabase or execute supabase.from(...)'
  );
  check(
    'appointments_v1_zero_direct_realtime_hook',
    !hasDirectUseRealtimeTableImport(appointmentsV1Src) &&
      appointmentsV1Src.includes('useAppointmentsModuleData'),
    'Appointments.tsx must access data exclusively via useAppointmentsModuleData'
  );
  check(
    'appointments_v1_uses_patient_quick_create_port',
    appointmentsV1Src.includes('quickCreatePatientCommand') &&
      !appointmentsV1Src.includes("from('patients').insert"),
    'Appointments.tsx must route caller-ID quick patient intake through quickCreatePatientCommand'
  );

  check(
    'appointments_v2_isolated_from_v1_and_supabase',
    !hasRuntimeSupabaseImport(appointmentsV2Src) &&
      !hasDirectUseRealtimeTableImport(appointmentsV2Src) &&
      !appointmentsV2Src.includes('components/sections/Appointments'),
    'AppointmentsV2PilotView.tsx must stay strictly isolated from V1 UI and Supabase/table hooks'
  );

  check(
    'appointments_port_pure_and_versioned',
    !hasRuntimeSupabaseImport(appointmentsPortSrc) &&
      !/from\s+['"]react['"]/.test(appointmentsPortSrc) &&
      /export const APPOINTMENTS_PORT_CONTRACT_VERSION\s*=/.test(appointmentsPortSrc) &&
      /export const APPOINTMENTS_PORT_SUPPORTED_VERSIONS\s*=/.test(appointmentsPortSrc) &&
      /export function readPersistedAppointmentsUiVersion\b/.test(appointmentsPortSrc) &&
      /export function rollbackAppointmentsUiVersionToV1\b/.test(appointmentsPortSrc),
    'appointmentsApplicationPort.ts must be pure (no React/Supabase runtime) and export versioned contract + rollback helpers'
  );

  check(
    'appointments_data_adapter_versioned',
    /export const APPOINTMENTS_DATA_ADAPTER_VERSION\s*=/.test(appointmentsDataSrc) &&
      /export function useAppointmentsModuleData\b/.test(appointmentsDataSrc),
    'useAppointmentsModuleData.ts must export APPOINTMENTS_DATA_ADAPTER_VERSION and hook'
  );

  check(
    'appointments_presentational_children_no_supabase',
    !hasRuntimeSupabaseImport(appointmentsCardSrc) && !hasRuntimeSupabaseImport(appointmentsSubSrc),
    'AppointmentDayCardList.tsx and AppointmentSubViews.tsx must have zero runtime supabase imports'
  );

  check(
    'patient_quick_create_port_versioned_and_rbac',
    /export const PATIENT_QUICK_CREATE_CONTRACT_VERSION\s*=/.test(patientQuickCreateSrc) &&
      patientQuickCreateSrc.includes("canPerformAction(input.actorRole, 'create_patient')"),
    'patientQuickCreatePort.ts must export contract version and enforce create_patient RBAC'
  );

  // 3. No reverse dependency from domain/command contracts to UI sections
  for (const rel of declaredContractFiles) {
    const src = readFileOrThrow(rel);
    const hasReverseUiImport = /from\s+['"]@\/components\/sections\//.test(src);
    check(
      `no_reverse_ui_import:${rel}`,
      !hasReverseUiImport,
      hasReverseUiImport ? `${rel} imports @/components/sections/*` : 'clean'
    );
  }

  // 4. Closed MOD-001 / MOD-002 / MOD-003 cross-module mutation boundaries must never regress
  const staffSrc = readFileOrThrow('src/components/sections/StaffSection.tsx');
  const calendarSrc = readFileOrThrow('src/components/sections/CalendarSection.tsx');
  check(
    'mod001_staff_no_split_finance_insert',
    !staffSrc.includes("from('finance_transactions').insert") &&
      staffSrc.includes('postStaffSalaryPaymentCommand'),
    'StaffSection.tsx must route salary posting through postStaffSalaryPaymentCommand'
  );
  check(
    'mod002_mod003_calendar_no_raw_cross_module_writes',
    !calendarSrc.includes("from('finance_transactions').insert") &&
      !calendarSrc.includes("from('reminders').insert") &&
      calendarSrc.includes('postGeneralFinanceTransactionCommand') &&
      calendarSrc.includes('createReminderCommand'),
    'CalendarSection.tsx must use Finance and Reminders public command ports'
  );

  return {
    ok: violations.length === 0,
    checksCount: checks.length,
    checks,
    violations,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = evaluateModuleBoundaries(ROOT);
  if (result.ok) {
    console.log(
      `✔ Module boundary & versioned contract verification PASSED (${result.checksCount} checks, 0 violations)`
    );
    process.exit(0);
  } else {
    console.error(
      `✖ Module boundary & versioned contract verification FAILED (${result.violations.length} violation(s)):`
    );
    for (const v of result.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
}
