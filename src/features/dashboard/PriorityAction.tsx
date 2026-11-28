import { AlertTriangle, ArrowUpLeft, CalendarDays, Target } from 'lucide-react';
import { PlatformHapticAdapter } from '@/platform/haptics';
import type { AppRouteId } from '@/lib/navigationStack';
import type { DeepLinkPayload } from '@/navigation/DeepLinkHandler';
import type { DashboardPriorityAction, DashboardRevenueMetrics } from './dashboard.types';

interface PriorityActionProps {
  action: DashboardPriorityAction;
  revenue: DashboardRevenueMetrics;
  onNavigate: (route: AppRouteId, deepLink?: Omit<DeepLinkPayload, 'section'>) => void;
}

const fmt = (n: number) => Number(n || 0).toLocaleString('fa-IR');

export function PriorityAction({ action, revenue, onNavigate }: PriorityActionProps) {
  const hasRealDailyTarget =
    revenue.dailyRevenueTarget !== null && revenue.dailyGoalProgressPct !== null;

  return (
    <button
      type="button"
      data-testid="dashboard_priority_action"
      onClick={() => {
        PlatformHapticAdapter.impact('medium');
        onNavigate(action.target, {
          subTab: action.subTab,
          recordId: action.recordId,
        });
      }}
      className="priority-action-card w-full min-h-[56px] rounded-[20px] px-3.5 py-2.5 border shadow-sm flex flex-wrap items-center justify-between gap-2.5 text-right active:scale-[0.99] transition-transform"
      style={{
        ['--pa-light-bg' as string]: action.bg,
        ['--pa-light-border' as string]: action.border,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-[min(100%,13rem)] flex-1">
        <div
          aria-hidden="true"
          className="w-[40px] h-[40px] rounded-[14px] flex items-center justify-center text-white shrink-0 shadow-sm"
          style={{ background: action.color }}
        >
          {action.urgent ? <AlertTriangle size={18} /> : <CalendarDays size={18} />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9] leading-snug">
            {action.title}
          </p>
          <p className="text-[12px] font-medium text-[#476075] dark:text-[#CBD5E1] leading-snug mt-0.5">
            {action.subtitle}
          </p>
          {hasRealDailyTarget && (
            <div className="flex items-center gap-1.5 mt-1">
              <Target size={11} className="text-[#065A56] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
              <div className="flex-1 h-1.5 rounded-full bg-white/80 dark:bg-[#0F2030] border border-[#D8E2EA] dark:border-[#253E54] overflow-hidden max-w-[140px]">
                <div
                  className="h-full rounded-full bg-[#087C76] dark:bg-[#2DD4BF]"
                  style={{ width: `${revenue.dailyGoalProgressPct}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-[#14283B] dark:text-[#E2E8F0] tabular-nums">
                هدف روز: ٪{fmt(revenue.dailyGoalProgressPct!)}
              </span>
            </div>
          )}
        </div>
      </div>

      <span className="min-h-[38px] px-3 py-1.5 rounded-[12px] bg-white dark:bg-[#11202E] text-[12px] font-bold shrink-0 border border-[#CBD5E1] dark:border-[#32516D] text-[#065A56] dark:text-[#5EEAD4] flex items-center gap-1 shadow-sm">
        <span>{action.cta}</span>
        <ArrowUpLeft size={13} aria-hidden="true" />
      </span>
    </button>
  );
}
