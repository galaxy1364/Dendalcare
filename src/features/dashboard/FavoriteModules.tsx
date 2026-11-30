import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Grid3X3, SlidersHorizontal } from 'lucide-react';
import { QBankTile } from '@/components/ui/QBankTile';
import { ContextMenuTrigger } from '@/components/ui/ContextMenu';
import { getModuleToken } from '@/design-system/tokens';
import { ModuleDuotoneIcon } from '@/design-system/icons/DentalDuotoneIcons';
import {
  MAX_SELECTED_HOME_SERVICES,
  MOBILE_FAVORITES_PAGE_SIZE,
  type AppRouteId,
} from '@/lib/navigationStack';
import { SECTIONS, type SectionId } from '@/lib/sections';
import { PlatformHapticAdapter } from '@/platform/haptics';
import type { DashboardMetrics } from './dashboard.types';

interface FavoriteModulesProps {
  selectedServices: SectionId[];
  metrics: DashboardMetrics;
  draggingIndex: number | null;
  setDraggingIndex: (idx: number | null) => void;
  onReorderDrop: (targetIdx: number) => void;
  onMoveToFirst: (idx: number) => void;
  onMoveByStep?: (idx: number, delta: -1 | 1) => void;
  onNavigate: (route: AppRouteId) => void;
}

/**
 * GE-0035 UX-001 / UX-002 / UX-003 / UX-009:
 * - Up to 8 personalized favorite modules on Home (2 pages x 4 tiles on Mobile with smooth RTL horizontal scroll-snap)
 * - Accessible Prev/Next page buttons + live page indicator (`۱ از ۲`) + ArrowLeft/ArrowRight keyboard support
 * - Tablet & Desktop show all up-to-8 favorites in a clean multi-column grid
 * - Non-drag reorder via ContextMenu (move earlier/later/first) + visible >=48px Customize button
 * - Every interactive control strictly >= 48x48 CSS px using Design System 2.0 semantic tokens
 */
export function FavoriteModules({
  selectedServices,
  metrics,
  draggingIndex,
  setDraggingIndex,
  onReorderDrop,
  onMoveToFirst,
  onMoveByStep,
  onNavigate,
}: FavoriteModulesProps) {
  const cappedServices = useMemo(
    () => selectedServices.slice(0, MAX_SELECTED_HOME_SERVICES),
    [selectedServices]
  );

  const mobilePages = useMemo(() => {
    const pages: SectionId[][] = [];
    for (let i = 0; i < cappedServices.length; i += MOBILE_FAVORITES_PAGE_SIZE) {
      pages.push(cappedServices.slice(i, i + MOBILE_FAVORITES_PAGE_SIZE));
    }
    return pages.length > 0 ? pages : [[]];
  }, [cappedServices]);

  const pagerRef = useRef<HTMLDivElement>(null);
  const [activePage, setActivePage] = useState(0);
  const totalPages = mobilePages.length;

  useEffect(() => {
    if (activePage >= totalPages) {
      setActivePage(Math.max(0, totalPages - 1));
    }
  }, [activePage, totalPages]);

  const scrollToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      setActivePage(clamped);
      const container = pagerRef.current;
      if (!container) return;
      const slide = container.querySelector<HTMLElement>(`[data-favorites-page="${clamped}"]`);
      if (slide && typeof slide.scrollIntoView === 'function') {
        const reducedMotion =
          typeof window !== 'undefined' &&
          (document.documentElement.dataset.reducedMotion === 'true' ||
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        slide.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          inline: 'start',
          block: 'nearest',
        });
      }
      PlatformHapticAdapter.selection();
    },
    [totalPages]
  );

  const handlePagerScroll = useCallback(() => {
    const container = pagerRef.current;
    if (!container || totalPages <= 1) return;
    const width = container.clientWidth;
    if (width <= 0) return;
    const rawOffset = Math.abs(container.scrollLeft);
    const idx = Math.max(0, Math.min(totalPages - 1, Math.round(rawOffset / width)));
    setActivePage((prev) => (prev === idx ? prev : idx));
  }, [totalPages]);

  const renderTile = (id: SectionId, globalIdx: number, compactMode: boolean) => {
    const sec = SECTIONS.find((s) => s.id === id);
    if (!sec) return null;
    const tok = getModuleToken(id);
    const badgeVal = metrics.serviceValues[id];

    const menuItems = [
      {
        id: 'open',
        label: `باز کردن ${sec.label}`,
        onSelect: () => onNavigate(id),
      },
      ...(globalIdx > 0 && onMoveByStep
        ? [
            {
              id: 'move_earlier',
              label: 'جابه‌جایی به جایگاه قبل',
              onSelect: () => onMoveByStep(globalIdx, -1),
            },
          ]
        : []),
      ...(globalIdx < cappedServices.length - 1 && onMoveByStep
        ? [
            {
              id: 'move_later',
              label: 'جابه‌جایی به جایگاه بعد',
              onSelect: () => onMoveByStep(globalIdx, 1),
            },
          ]
        : []),
      ...(globalIdx > 0
        ? [
            {
              id: 'move_first',
              label: 'انتقال به جایگاه اول',
              onSelect: () => onMoveToFirst(globalIdx),
            },
          ]
        : []),
      {
        id: 'customize',
        label: 'سفارشی‌سازی خدمات خانه (تا ۸ مورد)',
        onSelect: () => onNavigate('customize_services'),
      },
    ];

    return (
      <ContextMenuTrigger
        key={id}
        title={sec.label}
        items={menuItems}
        className={`rounded-[22px] transition-opacity ${
          draggingIndex === globalIdx ? 'opacity-60' : 'opacity-100'
        }`}
      >
        <div
          draggable
          onDragStart={() => {
            setDraggingIndex(globalIdx);
            PlatformHapticAdapter.selection();
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onReorderDrop(globalIdx);
          }}
          onDragEnd={() => setDraggingIndex(null)}
          className="h-full"
        >
          <QBankTile
            compact={compactMode}
            color={tok.primary}
            darkColor={tok.primaryDark}
            surfaceBg={tok.surfaceTintStart}
            surfaceBgEnd={tok.surfaceTintEnd}
            borderColor={tok.surfaceBorder}
            label={sec.label}
            value={badgeVal}
            testId={`dashboard_tile_${id}`}
            icon={
              <ModuleDuotoneIcon
                id={id}
                size={28}
                primaryColor="#142E43"
                secondaryColor={tok.primary}
              />
            }
            onClick={() => onNavigate(id)}
          />
        </div>
      </ContextMenuTrigger>
    );
  };

  return (
    <section
      aria-label="خدمات برگزیده کلینیک"
      data-testid="dashboard_favorite_modules"
      data-favorites-count={String(cappedServices.length)}
      data-favorites-cap={String(MAX_SELECTED_HOME_SERVICES)}
      className="space-y-2.5"
    >
      {/* Header Row: Title + Count + Accessible >=48px Customize & All Services Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[14px] font-black text-[var(--md-text)] tracking-tight">
            خدمات برگزیده
          </h3>
          <span
            data-testid="favorites_count_badge"
            className="px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-[var(--md-secondary)]"
          >
            {cappedServices.length.toLocaleString('fa-IR')} از {MAX_SELECTED_HOME_SERVICES.toLocaleString('fa-IR')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="favorites_customize_btn"
            aria-label="چیدمان و سفارشی‌سازی خدمات برگزیده"
            onClick={() => {
              PlatformHapticAdapter.selection();
              onNavigate('customize_services');
            }}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
          >
            <SlidersHorizontal size={15} className="text-[var(--md-primary)]" aria-hidden="true" />
            <span>چیدمان</span>
          </button>

          <button
            type="button"
            data-testid="home_open_all_services_btn"
            onClick={() => {
              PlatformHapticAdapter.selection();
              onNavigate('services');
            }}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-primary)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
          >
            <Grid3X3 size={15} aria-hidden="true" />
            <span>همه خدمات</span>
            <ChevronLeft size={14} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile (<640px): 2-Page RTL Horizontal Scroll-Snap Pager (4 tiles per page) + Accessible Controls */}
      <div
        className="sm:hidden space-y-2"
        onKeyDown={(e) => {
          if (totalPages <= 1) return;
          // In RTL: ArrowLeft advances forward to page 2; ArrowRight returns to page 1
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            scrollToPage(activePage + 1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            scrollToPage(activePage - 1);
          }
        }}
      >
        <div
          ref={pagerRef}
          dir="rtl"
          role="region"
          aria-roledescription="carousel"
          aria-label="صفحه‌بندی خدمات برگزیده کلینیک"
          data-testid="favorites_rtl_pager"
          data-active-page={String(activePage)}
          data-total-pages={String(totalPages)}
          onScroll={handlePagerScroll}
          className="favorites-rtl-pager gap-3"
        >
          {mobilePages.map((pageItems, pageIdx) => (
            <div
              key={`fav-page-${pageIdx}`}
              data-favorites-page={pageIdx}
              data-testid={`favorites_mobile_page_${pageIdx + 1}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`صفحه ${(pageIdx + 1).toLocaleString('fa-IR')} از ${totalPages.toLocaleString('fa-IR')}`}
              className="favorites-page-slide"
            >
              <div
                data-mobile-layout="4-compact-row-with-accessible-fallback"
                className="favorites-page-grid favorites-mobile-page-grid grid grid-cols-4 gap-1.5"
              >
                {pageItems.map((id, localIdx) =>
                  renderTile(id, pageIdx * MOBILE_FAVORITES_PAGE_SIZE + localIdx, true)
                )}
              </div>
            </div>
          ))}
        </div>

        {totalPages > 1 && (
          <div
            data-testid="favorites_pager_controls"
            className="flex items-center justify-between gap-2 pt-0.5"
          >
            <button
              type="button"
              data-testid="favorites_page_prev"
              disabled={activePage === 0}
              onClick={() => scrollToPage(activePage - 1)}
              aria-label="صفحه قبل خدمات برگزیده"
              className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 transition-transform"
            >
              <ChevronRight size={15} strokeWidth={2.5} aria-hidden="true" />
              <span>صفحه قبل</span>
            </button>

            <div className="flex items-center gap-2" aria-live="polite">
              <span
                data-testid="favorites_page_indicator"
                className="text-xs font-extrabold text-[var(--md-secondary)] tabular-nums"
              >
                صفحه {(activePage + 1).toLocaleString('fa-IR')} از {totalPages.toLocaleString('fa-IR')}
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {mobilePages.map((_, idx) => (
                  <span
                    key={`dot-${idx}`}
                    className={`h-2 rounded-full transition-all ${
                      idx === activePage
                        ? 'w-5 bg-[var(--md-primary)]'
                        : 'w-2 bg-[var(--md-border)]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="favorites_page_next"
              disabled={activePage >= totalPages - 1}
              onClick={() => scrollToPage(activePage + 1)}
              aria-label="صفحه بعد خدمات برگزیده"
              className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 transition-transform"
            >
              <span>صفحه بعد</span>
              <ChevronLeft size={15} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Tablet & Desktop (>=640px): All up-to-8 Favorite Modules in Clean Multi-Column Grid */}
      <div
        data-testid="favorites_desktop_grid"
        className="hidden sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5"
      >
        {cappedServices.map((id, idx) => renderTile(id, idx, false))}
      </div>
    </section>
  );
}
