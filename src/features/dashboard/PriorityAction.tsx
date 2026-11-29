import { AlertTriangle, CalendarClock, ChevronLeft, Sparkles } from 'lucide-react';
import { PlatformHapticAdapter } from '@/platform/haptics';
import type { DashboardPriorityAction } from './dashboard.types';

interface PriorityActionProps {
  item: DashboardPriorityAction;
  onActivate: () => void;
}

/**
 * GE-0035 UX-005 — Permanently visible high-priority clinical/operational alert card.
 * Never hidden or unmounted due to viewport height; uses semantic tokens & >= 48px target.
 */
export function PriorityAction({ item, onActivate }: PriorityActionProps) {
  const accent = item.urgent ? 'var(--md-critical)' : 'var(--md-primary)';
  const accentText = item.urgent ? 'var(--md-on-critical, #FFFFFF)' : 'var(--md-on-primary, #FFFFFF)';
  const cardTone = item.urgent
    ? {
        bg: 'var(--md-critical-bg, #FFF1F2)',
        border: 'var(--md-critical-border, #FECDD3)',
      }
    : {
        bg: 'var(--md-surface)',
        border: 'var(--md-border)',
      };

  return (
    <button
      type="button"
      data-testid="dashboard_priority_action"
      data-priority-urgent={item.urgent ? 'true' : 'false'}
      onClick={() => {
        PlatformHapticAdapter.selection();
        onActivate();
      }}
      className="priority-action-card w-full text-right rounded-[var(--radius-card,20px)] px-3.5 py-2.5 min-h-[60px] flex items-center justify-between gap-2.5 border shadow-sm active:scale-[0.99] transition-transform"
      style={{
        ['--pa-light-bg' as string]: cardTone.bg,
        ['--pa-light-border' as string]: cardTone.border,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          aria-hidden="true"
          className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 border border-[var(--md-border)] bg-[var(--md-surface)]"
          style={{ color: accent }}
        >
          {item.urgent ? (
            <AlertTriangle size={18} strokeWidth={2.3} />
          ) : item.target === 'appointments' ? (
            <CalendarClock size={18} strokeWidth={2.3} />
          ) : (
            <Sparkles size={18} strokeWidth={2.3} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-black text-[var(--md-text)] leading-snug line-clamp-1">
            {item.title}
          </p>
          <p className="text-[12px] font-semibold text-[var(--md-secondary)] leading-snug line-clamp-1 mt-0.5">
            {item.subtitle}
          </p>
        </div>
      </div>

      <span
        data-testid="dashboard_priority_cta"
        className="shrink-0 min-h-[40px] px-3 py-1.5 rounded-[var(--radius-btn,12px)] text-xs font-extrabold flex items-center gap-1 shadow-sm"
        style={{ background: accent, color: accentText }}
      >
        <span>{item.cta}</span>
        <ChevronLeft size={14} strokeWidth={2.5} aria-hidden="true" />
      </span>
    </button>
  );
}
