import type { ReactNode } from 'react';
import {
  Cloud,
  CloudOff,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { MascotTooth, type MascotMood } from '@/components/ui/MascotTooth';
import { useRovingTabIndex } from '@/platform/focusEngine';

export interface AdaptiveGridProps {
  children: ReactNode;
  className?: string;
  /** Responsive columns across compact/medium/expanded viewports */
  columns?: '1-2-3' | '2-2-4' | '1-2-2' | '2-3-4';
  testId?: string;
}

const GRID_CLASS_MAP: Record<NonNullable<AdaptiveGridProps['columns']>, string> = {
  '1-2-3': 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  '2-2-4': 'grid-cols-2 md:grid-cols-2 xl:grid-cols-4',
  '1-2-2': 'grid-cols-1 lg:grid-cols-2',
  '2-3-4': 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4',
};

/**
 * Density-aware responsive grid primitive (Compact / Medium / Expanded / Wide).
 */
export function AdaptiveGrid({
  children,
  className = '',
  columns = '1-2-3',
  testId,
}: AdaptiveGridProps) {
  return (
    <div
      data-testid={testId}
      className={`grid ${GRID_CLASS_MAP[columns]} gap-[var(--md-density-row-gap,10px)] ${className}`}
    >
      {children}
    </div>
  );
}

export interface AdaptiveSplitViewProps {
  primary: ReactNode;
  detail?: ReactNode;
  hasDetail?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Canonical Adaptive Split View:
 * - On Expanded/Wide screens (>=1024px): side-by-side master + detail panes
 * - On Compact/Medium screens: single focused pane without horizontal squeeze
 */
export function AdaptiveSplitView({
  primary,
  detail,
  hasDetail = Boolean(detail),
  className = '',
  testId,
}: AdaptiveSplitViewProps) {
  return (
    <div
      data-testid={testId}
      className={`grid grid-cols-1 ${
        hasDetail ? 'lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]' : ''
      } gap-[var(--md-density-section-gap,12px)] items-start ${className}`}
    >
      <div className="min-w-0">{primary}</div>
      {hasDetail && detail && (
        <aside className="min-w-0 lg:sticky lg:top-2 rounded-[22px] bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] p-[var(--md-density-card-pad,14px)] shadow-sm">
          {detail}
        </aside>
      )}
    </div>
  );
}

export type UnifiedStateKind = 'loading' | 'empty' | 'error' | 'offline' | 'unauthorized';

export interface UnifiedStateViewProps {
  kind: UnifiedStateKind;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  testId?: string;
}

const STATE_MASCOT_MOOD: Record<UnifiedStateKind, MascotMood> = {
  loading: 'thinking',
  empty: 'happy',
  error: 'sad',
  offline: 'offline',
  unauthorized: 'neutral',
};

/**
 * GE-0003 Unified Loading / Empty / Error / Offline / Unauthorized State Panel
 * with Duolingo-style emotional iridescent tooth mascot & WCAG 2.2 AA contrast.
 */
export function UnifiedStateView({
  kind,
  title,
  subtitle,
  actionLabel,
  onAction,
  testId,
}: UnifiedStateViewProps) {
  return (
    <div
      data-testid={testId || `unified_state_${kind}`}
      role={kind === 'error' || kind === 'unauthorized' ? 'alert' : 'status'}
      className="flex flex-col items-center justify-center text-center py-8 px-5 rounded-[24px] bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] shadow-sm animate-fade-in"
    >
      <div className="mb-3">
        <MascotTooth mood={STATE_MASCOT_MOOD[kind]} size={56} interactive={false} />
      </div>

      <div className="flex items-center justify-center gap-1.5 mb-1">
        {kind === 'loading' && <Loader2 size={16} className="animate-spin text-indigo-600 dark:text-indigo-400" />}
        {kind === 'error' && <ShieldAlert size={16} className="text-rose-600 dark:text-rose-400" />}
        {kind === 'offline' && <CloudOff size={16} className="text-amber-600 dark:text-amber-400" />}
        <h3 className="text-sm font-black text-[#14283B] dark:text-[#F1F5F9]">{title}</h3>
      </div>

      {subtitle && (
        <p className="text-xs font-medium text-[#526779] dark:text-[#9FB1C1] max-w-sm leading-relaxed">
          {subtitle}
        </p>
      )}

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 min-h-[var(--md-touch-min,48px)] px-4 py-2 rounded-2xl bg-[#087C76] hover:bg-[#066560] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition-transform"
        >
          <RefreshCw size={14} />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

export interface ContextualActionItem {
  id: string;
  label: string;
  icon: ReactNode;
  accent?: string;
  onClick: () => void;
}

export interface ContextualToolbarProps {
  sectionLabel: string;
  isOnline: boolean;
  syncPulse: boolean;
  offlineQueueCount: number;
  actions: ContextualActionItem[];
  onOpenSyncStatus?: () => void;
}

/**
 * GE-0003 Smart Contextual Toolbar + Unified Online/Offline/Sync Status Strip
 * - RTL roving arrow-key navigation
 * - Zero clipping or horizontal overflow across 360px mobile to 1440px desktop
 */
export function ContextualToolbar({
  sectionLabel,
  isOnline,
  syncPulse,
  offlineQueueCount,
  actions,
  onOpenSyncStatus,
}: ContextualToolbarProps) {
  const roving = useRovingTabIndex(actions.length + 1, 0);
  if (actions.length === 0) return null;

  return (
    <div
      role="toolbar"
      aria-label={`ابزارهای سریع ${sectionLabel}`}
      data-testid="smart_contextual_toolbar"
      onKeyDown={(e) => roving.onContainerKeyDown(e)}
      className="rounded-[var(--radius-card,18px)] bg-white/95 dark:bg-[#11202E]/95 border border-[#D8E2EA] dark:border-[#25394D] px-2.5 py-1.5 flex items-center justify-between gap-2 shadow-xs"
    >
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 py-0.5">
        {actions.map((action, idx) => (
          <button
            key={action.id}
            type="button"
            tabIndex={roving.getTabIndex(idx)}
            data-testid={`contextual_action_${action.id}`}
            onClick={() => {
              roving.setActiveIndex(idx);
              action.onClick();
            }}
            className="min-h-[48px] px-3 py-1.5 rounded-[var(--radius-btn,12px)] bg-[#F4F7F9] dark:bg-[#162738] hover:bg-[#E7EFF5] dark:hover:bg-[#1E3348] border border-[#D8E2EA] dark:border-[#25394D] text-[#14283B] dark:text-[#F1F5F9] text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 transition-colors active:scale-95"
          >
            <span
              aria-hidden="true"
              className="w-5 h-5 rounded-lg flex items-center justify-center shrink-0"
              style={{
                background: action.accent ? `${action.accent}18` : 'rgba(8,124,118,0.12)',
                color: action.accent || '#087C76',
              }}
            >
              {action.icon}
            </span>
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        tabIndex={roving.getTabIndex(actions.length)}
        onClick={() => {
          roving.setActiveIndex(actions.length);
          onOpenSyncStatus?.();
        }}
        data-testid="unified_sync_status_pill"
        aria-label={
          !isOnline
            ? 'وضعیت آفلاین'
            : offlineQueueCount > 0
            ? `${offlineQueueCount} مورد در صف همگام‌سازی`
            : 'همگام‌سازی ابری متصل'
        }
        className={`min-h-[48px] min-w-[48px] px-3 py-1.5 rounded-full text-xs font-black inline-flex items-center justify-center gap-1 shrink-0 border transition-colors ${
          !isOnline
            ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
            : offlineQueueCount > 0
            ? 'bg-[#E2F5F3] dark:bg-[#0E2A2B] border-[#B8E5E1] dark:border-[#1D4E4F] text-[#065A56] dark:text-[#5EEAD4]'
            : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
        }`}
      >
        {!isOnline ? (
          <>
            <CloudOff size={14} aria-hidden="true" />
            <span className="hidden sm:inline">آفلاین</span>
          </>
        ) : offlineQueueCount > 0 ? (
          <>
            <UploadCloud size={14} aria-hidden="true" />
            <span className="tabular-nums">{offlineQueueCount.toLocaleString('fa-IR')}</span>
          </>
        ) : syncPulse ? (
          <>
            <Sparkles size={14} className="animate-pulse" aria-hidden="true" />
            <span className="hidden sm:inline">در حال همگام‌سازی</span>
          </>
        ) : (
          <>
            <Cloud size={14} aria-hidden="true" />
            <span className="hidden sm:inline">متصل</span>
          </>
        )}
      </button>
    </div>
  );
}
