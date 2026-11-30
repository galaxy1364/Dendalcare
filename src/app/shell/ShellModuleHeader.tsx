import { Building2 } from 'lucide-react';
import type { AppRouteId } from '@/lib/navigationStack';
import type { ShellSectionMeta } from './shellMetadata';

const BRANCH_SENSITIVE_ROUTES: ReadonlySet<AppRouteId> = new Set([
  'patients',
  'appointments',
  'calendar',
  'treatments',
  'implants',
  'lab',
  'finance',
  'inventory',
  'reminders',
  'reports',
  'patient_form',
  'appointment_form',
  'treatment_form',
  'settings',
]);

interface ShellModuleHeaderProps {
  activeRoute: AppRouteId;
  section: ShellSectionMeta;
  branchId: string;
  branchName: string;
  onOpenBranchSettings: () => void;
}

/**
 * GE-0036E (UI-020 / REG-033) Contextual Module Header:
 * - Renders the semantic page title (<h1>) inside module content rather than duplicating it in the global top dock.
 * - Keeps active branch identity clearly discoverable before sensitive clinical and financial operations.
 * - Preserves compact layout and >= 48px touch targets.
 */
export function ShellModuleHeader({
  activeRoute,
  section,
  branchId,
  branchName,
  onOpenBranchSettings,
}: ShellModuleHeaderProps) {
  if (activeRoute === 'dashboard') return null;

  const showBranchBadge = BRANCH_SENSITIVE_ROUTES.has(activeRoute);

  return (
    <div
      data-testid="contextual_module_header"
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-[18px] bg-[var(--md-surface)]/90 border border-[var(--md-border)] shadow-xs"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          aria-hidden="true"
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: section.color }}
        />
        <h1
          data-testid="contextual_module_title"
          className="text-sm sm:text-base font-black text-[var(--md-ink)] leading-snug"
        >
          {section.label}
        </h1>
      </div>

      {showBranchBadge && (
        <button
          type="button"
          data-testid="contextual_branch_badge"
          data-branch-id={branchId}
          onClick={onOpenBranchSettings}
          aria-label={`شعبه فعال: ${branchName}`}
          title="تغییر یا بررسی شعبه فعال در تنظیمات"
          className="inline-flex items-center gap-1.5 min-h-[48px] px-3 py-1.5 rounded-xl bg-[var(--md-surface-subtle)] hover:bg-[var(--md-surface)] border border-[var(--md-border)] text-xs font-bold text-[var(--md-ink)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color,#065A56)]"
        >
          <Building2 size={14} className="text-[var(--md-primary)] shrink-0" aria-hidden="true" />
          <span>{branchName}</span>
        </button>
      )}
    </div>
  );
}
