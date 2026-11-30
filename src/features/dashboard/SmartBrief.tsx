import { AlertTriangle, ArrowUpLeft, CalendarCheck2, RefreshCw, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import { toJalaliStr } from '@/lib/jalali';
import { PlatformHapticAdapter } from '@/platform/haptics';
import type { SmartDailyBriefSummary } from '@/services/intelligence/clinicIntelligence';
import type { AppRouteId } from '@/lib/navigationStack';
import type { DeepLinkPayload } from '@/navigation/DeepLinkHandler';
import type { DashboardPriorityAction } from './dashboard.types';

interface SmartBriefProps {
  brief: SmartDailyBriefSummary;
  todayIso: string;
  todayCollected: number | null;
  monthNetProfit: number | null;
  todayApptsCount: number;
  confirmedApptsCount: number;
  monthLabel: string;
  financialDataComplete: boolean;
  appointmentsDataAccessible?: boolean;
  isLoading?: boolean;
  /** Rendered inline when the standalone PriorityAction card is hidden on compact viewports */
  hiddenUrgentAction?: DashboardPriorityAction | null;
  onRefresh?: () => void;
  onNavigate: (route: AppRouteId, deepLink?: Omit<DeepLinkPayload, 'section'>) => void;
}

const fmt = (n: number) => Number(n || 0).toLocaleString('fa-IR');
const UNAVAILABLE_METRIC_FA = 'داده ناکافی'; // GE36-011 Persian unavailable indicator (replaces raw 'N/A')
const fmtNullable = (n: number | null) => (n === null ? UNAVAILABLE_METRIC_FA : fmt(n));

/**
 * GE-0036C Compact Smart Clinic Overview Card (Target 96–128 CSS px):
 * - Minimum 12px typography & unrounded >= 48 CSS px touch targets across interactive controls
 * - Adaptive layout preventing vertical bloating at 390px (96–128px normal height)
 * - Accessible expandable/truncated reason text & unclipped critical urgent alert strip
 * - Clean Dark Mode contrast & truthful financial status
 */
export function SmartBrief({
  brief,
  todayIso,
  todayCollected,
  monthNetProfit,
  todayApptsCount,
  confirmedApptsCount,
  monthLabel,
  financialDataComplete,
  appointmentsDataAccessible = true,
  isLoading = false,
  hiddenUrgentAction = null,
  onRefresh,
  onNavigate,
}: SmartBriefProps) {
  const isCritical = brief.priority === 'critical';
  const isHigh = brief.priority === 'high';

  const badgeStyles = isCritical
    ? 'bg-[#FFF1F2] text-[#AD293C] border-[#FECDD3] dark:bg-[#3A1622] dark:text-[#FDA4AF] dark:border-[#6E263A]'
    : isHigh
    ? 'bg-[#FFFBEB] text-[#92510C] border-[#FDE68A] dark:bg-[#382711] dark:text-[#FCD34D] dark:border-[#6B481B]'
    : 'bg-white/95 text-[#065A56] border-[#A7E6DF] dark:bg-[#13313A] dark:text-[#5EEAD4] dark:border-[#245966]';

  return (
    <section
      data-testid="dashboard_smart_summary"
      className="rounded-[20px] p-2 sm:p-2.5 border border-[#BDE2E8] dark:border-[#28455E] shadow-[0_8px_24px_-12px_rgba(8,124,118,0.28)] bg-gradient-to-br from-[#E6FAF7] via-[#EEF4FF] to-[#F7EEFF] dark:from-[#122638] dark:via-[#162742] dark:to-[#1F2142]"
    >
      {/* Top row: Headline, source badge, consolidated refresh & reports controls */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="smart_brief_insight_btn"
          onClick={() => {
            PlatformHapticAdapter.selection();
            onNavigate(brief.destination.section, {
              recordId: brief.destination.recordId,
              subTab: brief.destination.subTab,
              date: brief.destination.filters?.date,
            });
          }}
          className="min-h-[48px] flex-1 flex items-center gap-2 text-right active:scale-[0.99] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76] rounded-[14px] min-w-0"
        >
          <div
            aria-hidden="true"
            className={`w-[36px] h-[36px] rounded-[12px] border flex items-center justify-center shrink-0 shadow-xs ${
              isCritical
                ? 'bg-[#FFF1F2] text-[#AD293C] border-[#FECDD3] dark:bg-[#3A1622] dark:text-[#FDA4AF] dark:border-[#6E263A]'
                : isHigh
                ? 'bg-[#FFFBEB] text-[#92510C] border-[#FDE0A6] dark:bg-[#382711] dark:text-[#FCD34D] dark:border-[#6B481B]'
                : 'bg-gradient-to-br from-[#087C76] to-[#0284C7] text-white border-white/60 dark:border-[#245966]'
            }`}
          >
            {isCritical ? <AlertTriangle size={16} /> : <Sparkles size={16} />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[13px] sm:text-[14px] font-black text-[#12283B] dark:text-[#F8FAFC] leading-tight truncate">
                {brief.headline}
              </span>
              <span className={`text-[11px] font-bold px-1.5 py-0.2 rounded-full border ${badgeStyles}`}>
                {brief.source}
              </span>
            </div>
            <p className="text-[11.5px] font-semibold text-[#476075] dark:text-[#CBD5E1] leading-tight truncate mt-0.5">
              {brief.reason ? `${brief.reason} • ` : ''}{toJalaliStr(todayIso)}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {onRefresh && (
            <button
              type="button"
              data-testid="dashboard_refresh_btn"
              aria-label="به‌روزرسانی اطلاعات داشبورد"
              onClick={() => {
                PlatformHapticAdapter.selection();
                onRefresh();
              }}
              className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-[var(--md-touch-min)] h-[var(--md-touch-min)] rounded-[12px] bg-white/95 dark:bg-[#1A3147] border border-[#C6DCE8] dark:border-[#32516D] text-[#065A56] dark:text-[#5EEAD4] flex items-center justify-center shadow-xs active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76]"
            >
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            data-testid="smart_overview_reports_btn"
            onClick={() => {
              PlatformHapticAdapter.selection();
              onNavigate('reports');
            }}
            className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 py-1.5 rounded-[12px] bg-white/95 dark:bg-[#1A3147] border border-[#C6DCE8] dark:border-[#32516D] text-[#065A56] dark:text-[#5EEAD4] text-[12px] font-black flex items-center justify-center gap-1 shrink-0 shadow-xs active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76]"
          >
            <span>گزارش</span>
            <ArrowUpLeft size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Compact urgent alert pill when PriorityAction is hidden on short viewports */}
      {hiddenUrgentAction && (
        <button
          type="button"
          data-testid="smart_brief_compact_urgent_alert"
          onClick={() => {
            PlatformHapticAdapter.selection();
            onNavigate(hiddenUrgentAction.target, {
              subTab: hiddenUrgentAction.subTab,
              recordId: hiddenUrgentAction.recordId,
            });
          }}
          className="mt-2 w-full min-h-[var(--md-touch-min)] px-3 py-1.5 rounded-[12px] bg-[#FFF1F2] dark:bg-[#3A1622] border border-[#FECDD3] dark:border-[#6E263A] text-[#AD293C] dark:text-[#FDA4AF] flex flex-wrap items-center justify-between gap-2 text-right active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#AD293C]"
        >
          <span className="text-[12px] font-black flex items-start gap-1.5 min-w-[min(100%,11rem)] flex-1 leading-snug">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{hiddenUrgentAction.title}</span>
          </span>
          <span className="text-[12px] font-black shrink-0 flex items-center gap-0.5">
            {hiddenUrgentAction.cta}
            <ArrowUpLeft size={13} aria-hidden="true" />
          </span>
        </button>
      )}

      {/* Compact inline summary strip (3 real metrics) */}
      <div className="smart-brief-kpi-grid grid grid-cols-1 min-[350px]:grid-cols-3 gap-1.5 mt-1.5">
        <button
          type="button"
          data-testid="smart_brief_kpi_appointments"
          onClick={() => {
            PlatformHapticAdapter.selection();
            onNavigate('appointments');
          }}
          className="min-h-[48px] rounded-[12px] px-2 py-1 bg-white/95 dark:bg-[#0F2030]/95 border border-white/90 dark:border-[#253E54] text-right active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76]"
        >
          <span className="text-[11px] font-bold text-[#476075] dark:text-[#CBD5E1] flex items-center gap-1 leading-tight">
            <CalendarCheck2 size={12} className="text-[#065A56] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
            <span>نوبت امروز</span>
          </span>
          <p className="text-[13.5px] font-black text-[#12283B] dark:text-[#F8FAFC] tabular-nums leading-tight mt-0.5">
            {appointmentsDataAccessible ? (
              <>
                {fmt(todayApptsCount)}{' '}
                <span className="text-[11.5px] font-bold text-[#065A56] dark:text-[#2DD4BF]">
                  ({fmt(confirmedApptsCount)})
                </span>
              </>
            ) : (
              UNAVAILABLE_METRIC_FA
            )}
          </p>
        </button>

        <button
          type="button"
          data-testid="smart_brief_kpi_collected"
          onClick={() => {
            PlatformHapticAdapter.selection();
            onNavigate('finance', { subTab: 'payments' });
          }}
          className="min-h-[48px] rounded-[12px] px-2 py-1 bg-white/95 dark:bg-[#0F2030]/95 border border-white/90 dark:border-[#253E54] text-right active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76]"
        >
          <span className="text-[11px] font-bold text-[#476075] dark:text-[#CBD5E1] flex items-center gap-1 leading-tight">
            <Wallet size={12} className="text-[#176B52] dark:text-[#34D399] shrink-0" aria-hidden="true" />
            <span>وصولی امروز</span>
          </span>
          <p className="text-[13.5px] font-black text-[#176B52] dark:text-[#34D399] tabular-nums leading-tight mt-0.5">
            {fmtNullable(todayCollected)}
            {todayCollected !== null && (
              <span className="text-[11px] font-bold text-[#476075] dark:text-[#CBD5E1]"> ت</span>
            )}
          </p>
        </button>

        <button
          type="button"
          data-testid="smart_brief_kpi_profit"
          onClick={() => {
            PlatformHapticAdapter.selection();
            onNavigate('reports');
          }}
          className="min-h-[48px] rounded-[12px] px-2 py-1 bg-white/95 dark:bg-[#0F2030]/95 border border-white/90 dark:border-[#253E54] text-right active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C76]"
        >
          <span
            title={`سود ${monthLabel}`}
            className="text-[11px] font-bold text-[#476075] dark:text-[#CBD5E1] flex items-center gap-1 leading-tight"
          >
            <TrendingUp size={12} className="text-[#5B3CC4] dark:text-[#C4B5FD] shrink-0" aria-hidden="true" />
            <span>سود {(monthLabel || '').trim().split(/\s+/)[0] || 'ماه'}</span>
          </span>
          <p className="text-[13.5px] font-black text-[#5B3CC4] dark:text-[#C4B5FD] tabular-nums leading-tight mt-0.5">
            {financialDataComplete ? fmtNullable(monthNetProfit) : UNAVAILABLE_METRIC_FA}
            {financialDataComplete && monthNetProfit !== null && (
              <span className="text-[11px] font-bold text-[#476075] dark:text-[#CBD5E1]"> ت</span>
            )}
          </p>
        </button>
      </div>
    </section>
  );
}
