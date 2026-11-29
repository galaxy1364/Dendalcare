import { ChevronLeft, Home } from 'lucide-react';
import type { AppRouteId } from '@/lib/navigationStack';
import { getSection } from '@/lib/sections';

export interface BreadcrumbItem {
  id: string;
  label: string;
  route?: AppRouteId;
}

export function buildShellBreadcrumbs(activeRoute: AppRouteId): BreadcrumbItem[] {
  if (activeRoute === 'dashboard') return [];

  const home: BreadcrumbItem = { id: 'home', label: 'خانه', route: 'dashboard' };

  switch (activeRoute) {
    case 'services':
      return [home, { id: 'services', label: 'همه خدمات کلینیک' }];
    case 'customize_services':
      return [
        home,
        { id: 'services', label: 'همه خدمات', route: 'services' },
        { id: 'customize_services', label: 'چیدمان صفحه اصلی' },
      ];
    case 'reports':
      return [
        home,
        { id: 'finance', label: 'مالی و صندوق', route: 'finance' },
        { id: 'reports', label: 'گزارش مالی و عملکرد' },
      ];
    case 'patient_form':
      return [
        home,
        { id: 'patients', label: 'بیماران', route: 'patients' },
        { id: 'patient_form', label: 'ثبت بیمار جدید' },
      ];
    case 'appointment_form':
      return [
        home,
        { id: 'appointments', label: 'نوبت‌دهی', route: 'appointments' },
        { id: 'appointment_form', label: 'ثبت نوبت جدید' },
      ];
    case 'treatment_form':
      return [
        home,
        { id: 'treatments', label: 'درمان‌ها', route: 'treatments' },
        { id: 'treatment_form', label: 'ثبت درمان جدید' },
      ];
    default: {
      const section = getSection(activeRoute);
      return [home, { id: activeRoute, label: section.label }];
    }
  }
}

interface ShellBreadcrumbsProps {
  activeRoute: AppRouteId;
  onNavigate: (route: AppRouteId) => void;
}

/**
 * GE-0035 Tablet & Desktop Breadcrumb Navigation:
 * - Visible on md+ (>=768px) for all non-dashboard routes to preserve spatial orientation
 * - All clickable ancestors enforce >=48px touch height and WCAG 2.2 AA focus rings
 */
export function ShellBreadcrumbs({ activeRoute, onNavigate }: ShellBreadcrumbsProps) {
  const items = buildShellBreadcrumbs(activeRoute);
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="مسیر صفحه"
      data-testid="shell_breadcrumbs"
      dir="rtl"
      className="hidden md:flex items-center flex-wrap gap-1 px-2.5 py-0.5 rounded-2xl bg-[var(--md-surface)]/80 border border-[var(--md-border)] text-xs"
    >
      <ol className="flex items-center flex-wrap gap-1 list-none m-0 p-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={item.id} className="flex items-center gap-1">
              {idx > 0 && (
                <ChevronLeft
                  size={14}
                  className="text-[var(--md-ink-muted)] shrink-0"
                  aria-hidden="true"
                />
              )}
              {isLast || !item.route ? (
                <span
                  aria-current="page"
                  data-testid={`breadcrumb_current_${item.id}`}
                  className="inline-flex items-center min-h-[48px] px-2 font-black text-[var(--md-ink)]"
                >
                  {item.label}
                </span>
              ) : (
                <button
                  type="button"
                  data-testid={`breadcrumb_link_${item.id}`}
                  onClick={() => onNavigate(item.route!)}
                  className="inline-flex items-center gap-1.5 min-h-[48px] min-w-[48px] px-2.5 rounded-xl font-bold text-[var(--md-ink-secondary)] hover:text-[var(--md-primary)] hover:bg-[var(--md-surface-subtle)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color,#065A56)]"
                >
                  {idx === 0 && <Home size={14} aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
