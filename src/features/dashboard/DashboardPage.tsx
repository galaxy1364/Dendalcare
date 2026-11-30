import { useEffect, useRef, useState } from 'react';
import { SectionStatusBanner } from '@/components/shared/SectionStatusBanner';
import { MAX_SELECTED_HOME_SERVICES } from '@/lib/navigationStack';
import { MinaDentalNextComponentLab } from '@/next/showcase/MinaDentalNextComponentLab';
import { SmartBrief } from './SmartBrief';
import { PriorityAction } from './PriorityAction';
import { QuickActionsRow } from './QuickActionsRow';
import { FavoriteModules } from './FavoriteModules';
import { useDashboard } from './useDashboard';
import { isDataAccessibleForMetrics } from '@/lib/dataStateContract';
import { isDataAccessibleForMetrics } from '@/lib/dataStateContract';
import { isDataAccessibleForMetrics } from '@/lib/dataStateContract';

/**
 * GE-0035 / GE-0036B Enterprise Command Center Dashboard (`dashboard`):
 * 1. Truthful Status Banner (loading/stale/error/unauthorized)
 * 2. Smart Clinic Overview (`SmartBrief`) — live verified KPIs + Emotional Mascot
 * 3. Permanent Priority Action (`PriorityAction`) — UX-005: NEVER hidden or unmounted due to short viewport height!
 * 4. Quick Actions Row (`QuickActionsRow`) — role-filtered high-frequency actions (>=48px)
 * 5. 8 Favorite Modules (`FavoriteModules`) — UX-001/UX-002/UX-009: 2-page RTL mobile pager (4+4) + desktop 4-col grid
 * 6. Isolated MinaDental Next Component Lab (`MinaDentalNextComponentLab`) — on-demand / `?next_lab=1` visual verification showcase
 */
export function DashboardPage() {
  const {
    metrics,
    status,
    refreshAll,
    selectedServices,
    draggingIndex,
    setDraggingIndex,
    handleReorderDrop,
    handleMoveToFirst,
    handleMoveByStep,
    navigate,
    userRole,
  } = useDashboard();

  const shellRef = useRef<HTMLDivElement>(null);
  const [fitsViewport, setFitsViewport] = useState<boolean>(true);
  const [nextLabOpen, setNextLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.search.includes('next_lab=1') ||
      window.location.hash.includes('next_lab=1')
    );
  });

  // Measure viewport fit purely as a non-destructive diagnostic attribute (NEVER hides critical PriorityAction!)
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof window === 'undefined') return;

    const measureFit = () => {
      const scrollHost = el.closest('main');
      if (!scrollHost) return;
      const availableH = scrollHost.clientHeight;
      const contentH = el.scrollHeight;
      if (availableH <= 0) return;
      setFitsViewport(contentH <= availableH + 2);
    };

    const rafId = window.requestAnimationFrame(measureFit);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureFit);
      ro.observe(el);
      const scrollHost = el.closest('main');
      if (scrollHost) ro.observe(scrollHost);
    }
    window.addEventListener('resize', measureFit, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', measureFit);
    };
  }, [selectedServices.length, metrics.priorityAction.title, status.overall]);

  return (
    <div
      ref={shellRef}
      className="no-scroll-home-shell animate-fade-in-up pb-3 space-y-2.5"
      data-testid="no_scroll_home_viewport"
      data-home-cap-indicators="4"
      data-home-cap-services={String(MAX_SELECTED_HOME_SERVICES)}
      data-home-fits-viewport={fitsViewport ? 'true' : 'false'}
      data-priority-always-visible="true"
    >
      {nextLabOpen && (
        <MinaDentalNextComponentLab
          open={nextLabOpen}
          onClose={() => setNextLabOpen(false)}
        />
      )}

      <div
        data-testid="dashboard_adaptive_bento_grid"
        className="flex flex-col xl:grid xl:grid-cols-12 gap-2.5 items-start"
      >
        {/* 1. Mandatory authentication or critical safety notice when applicable */}
        <div className="w-full xl:col-span-12 order-1">
          <SectionStatusBanner
            status={status.overall}
            isStale={status.isStale}
            errorMessage={status.errorMessage}
            migrationTables={status.migrationRequiredTables}
            onRetry={refreshAll}
          />
        </div>

        {/* 2. 8 Personalized Favorite Modules (Order 2 on mobile: 4+4 RTL paging visible early!) */}
        <div className="w-full xl:col-span-7 order-2 xl:order-2 min-w-0">
          <FavoriteModules
            selectedServices={selectedServices}
            metrics={metrics}
            draggingIndex={draggingIndex}
            setDraggingIndex={setDraggingIndex}
            onReorderDrop={handleReorderDrop}
            onMoveToFirst={handleMoveToFirst}
            onMoveByStep={handleMoveByStep}
            onNavigate={(route) => navigate(route)}
          />
        </div>

        {/* 3, 4, 5. Compact Quick Actions + Compact SmartBrief + Permanent Priority Action */}
        <div className="w-full xl:col-span-5 order-3 xl:order-1 space-y-2.5 min-w-0">
          {/* 3. Role-Filtered Quick Actions Bar */}
          <QuickActionsRow userRole={userRole} onNavigate={navigate} />

          {/* 4. Smart Clinic Overview (Target 96–128 CSS px) */}
          <SmartBrief
            brief={metrics.smartBrief}
            todayIso={metrics.todayIso}
            todayCollected={metrics.revenue.todayCollected}
            monthNetProfit={metrics.revenue.monthNetProfit}
            todayApptsCount={metrics.todayApptsCount}
            confirmedApptsCount={metrics.confirmedApptsCount}
            monthLabel={metrics.monthLabel}
            financialDataComplete={metrics.financialDataComplete}
            appointmentsDataAccessible={isDataAccessibleForMetrics(
              status.sourceStatuses.appointments,
              status.isStale
            )}
            isLoading={status.isLoading}
            onRefresh={refreshAll}
            onNavigate={navigate}
          />

          {/* 5. Permanent Priority Action / Critical Alert (UX-005: NEVER disappears on short viewports) */}
          <PriorityAction
            item={metrics.priorityAction}
            onActivate={() =>
              navigate(
                metrics.priorityAction.target,
                metrics.priorityAction.subTab || metrics.priorityAction.recordId
                  ? {
                      subTab: metrics.priorityAction.subTab,
                      recordId: metrics.priorityAction.recordId,
                    }
                  : undefined
              )
            }
          />
        </div>
      </div>
    </div>
  );
}
