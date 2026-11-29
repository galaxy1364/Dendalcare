import { useState } from 'react';
import { SECTIONS, type SectionId } from '@/lib/sections';
import type { AppRouteId } from '@/lib/navigationStack';
import { MascotTooth, type MascotMood } from '@/components/ui/MascotTooth';
import { PlatformHapticAdapter } from '@/platform/haptics';
import {
  FolderKanban,
  Keyboard,
  User,
  Monitor,
  Tablet,
  Search,
  BellRing,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import type { ClinicUserAccount, ClinicUserRole } from '@/lib/cloudSyncEngine';
import { ROLE_LABELS } from '@/lib/cloudSyncEngine';
import type { PlatformInfo } from '@/platform/capabilities';
import { canAccessRoute, type EffectiveClinicRole } from '@/services/permissions/accessControl';
import { ModuleDuotoneIcon } from '@/design-system/icons/DentalDuotoneIcons';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'minadental_sidebar_collapsed_v1';

function loadSidebarCollapsed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(collapsed));
    }
  } catch {
    // ignore storage failures
  }
}

interface NavigationRailProps {
  active: AppRouteId;
  onChange: (id: AppRouteId) => void;
  onBack?: () => void;
  canGoBack?: boolean;
  mascotMood: MascotMood;
  currentUser: ClinicUserAccount;
  isAuthenticated?: boolean;
  effectiveRole?: ClinicUserRole | EffectiveClinicRole;
  platformInfo: PlatformInfo;
  notifCount?: number;
  onOpenUserModal: () => void;
  onOpenProjectFolder: () => void;
  onOpenShortcuts: () => void;
  onOpenGlobalSearch: () => void;
  onOpenNotifications: () => void;
}

const SECTION_GROUPS: { title: string; ids: SectionId[] }[] = [
  { title: 'کارتابل روزانه', ids: ['dashboard', 'patients', 'appointments', 'treatments', 'finance'] },
  { title: 'بخش‌های بالینی و پیگیری', ids: ['calendar', 'lab', 'implants', 'inventory', 'reminders'] },
  { title: 'مدیریت کلینیک', ids: ['staff', 'messages', 'settings'] },
];

export function NavigationRail({
  active,
  onChange,
  onBack,
  canGoBack = false,
  mascotMood,
  currentUser,
  isAuthenticated = false,
  effectiveRole,
  platformInfo,
  notifCount = 0,
  onOpenUserModal,
  onOpenProjectFolder,
  onOpenShortcuts,
  onOpenGlobalSearch,
  onOpenNotifications,
}: NavigationRailProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => loadSidebarCollapsed());
  const resolvedRole = effectiveRole ?? currentUser?.role;
  const displayName =
    isAuthenticated && currentUser?.fullName?.trim()
      ? currentUser.fullName.trim()
      : 'کاربر احرازنشده';
  const displayRole =
    isAuthenticated && resolvedRole && resolvedRole !== 'unauthorized'
      ? ROLE_LABELS[resolvedRole as ClinicUserRole] || 'نقش نامشخص'
      : 'نقش نامشخص';

  const handleSelect = (id: AppRouteId) => {
    PlatformHapticAdapter.selection();
    onChange(id);
  };

  const handleToggleCollapse = () => {
    PlatformHapticAdapter.selection();
    setCollapsed((prev) => {
      const next = !prev;
      saveSidebarCollapsed(next);
      return next;
    });
  };

  // Expanded desktop shows labels at lg+; collapsed desktop stays rail-width (w-20)
  const labelVisibility = collapsed ? 'hidden' : 'hidden lg:block';
  const inlineLabelVisibility = collapsed ? 'hidden' : 'hidden lg:inline';
  const rowAlignment = collapsed ? 'justify-center' : 'justify-center lg:justify-start';
  const rowSpaceBetween = collapsed ? 'justify-center' : 'justify-center lg:justify-between';

  return (
    <aside
      data-testid="adaptive_desktop_sidebar"
      data-sidebar-collapsed={collapsed ? 'true' : 'false'}
      aria-label="منوی اصلی دسکتاپ و تبلت"
      className={`hidden md:flex shrink-0 w-20 ${
        collapsed ? 'lg:w-20' : 'lg:w-72'
      } h-full flex-col bg-[#142E43] border-l border-white/10 text-white z-30 shadow-xl transition-[width] duration-200 motion-reduce:transition-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-visible`}
    >
      {/* Brand Header & Expand/Collapse Toggle (vertically stacked when collapsed; full spacious brand row when expanded — GE36-003) */}
      <div
        className={`px-2 ${
          collapsed
            ? 'flex-col items-center justify-center gap-2'
            : 'flex-col lg:px-3.5 items-stretch gap-2'
        } pt-3 pb-3 border-b border-white/10 flex`}
      >
        <div
          className={`flex items-center ${
            collapsed
              ? 'flex-col items-center justify-center gap-2'
              : 'justify-center lg:justify-between gap-2'
          } min-w-0`}
        >
          <button
            type="button"
            data-testid="sidebar_brand_home_btn"
            onClick={() => handleSelect('dashboard')}
            aria-label="مینادنتال - صفحه اصلی"
            className={`flex items-center ${
              collapsed ? 'justify-center w-12' : 'justify-center lg:justify-start lg:flex-1'
            } gap-2.5 min-w-[48px] min-h-[48px] text-right group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 rounded-xl ${
              collapsed ? 'shrink-0' : 'min-w-0'
            }`}
          >
            <div className="w-12 h-12 shrink-0 flex items-center justify-center pointer-events-none">
              <MascotTooth mood={mascotMood} size={44} interactive={false} />
            </div>
            <div className={`${labelVisibility} min-w-0 flex-1`}>
              <p
                data-testid="sidebar_brand_title"
                className="text-base font-black text-white leading-snug whitespace-nowrap"
              >
                مینادنتال
              </p>
              <p className="text-xs text-slate-300 font-medium flex items-center gap-1 mt-0.5 leading-snug">
                {platformInfo.formFactor === 'tablet' ? (
                  <Tablet size={12} className="shrink-0" aria-hidden="true" />
                ) : (
                  <Monitor size={12} className="shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{platformInfo.labelFa}</span>
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={handleToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'باز کردن منوی کناری' : 'جمع کردن منوی کناری'}
            title={collapsed ? 'باز کردن منوی کناری' : 'جمع کردن منوی کناری'}
            data-testid="sidebar_expand_toggle"
            className="hidden lg:flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-slate-100 min-w-[48px] min-h-[48px] w-12 h-12 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            {collapsed ? (
              <PanelRightOpen size={17} aria-hidden="true" />
            ) : (
              <PanelRightClose size={17} aria-hidden="true" />
            )}
          </button>
        </div>

        {!collapsed && (
          <div className="hidden lg:flex items-center justify-between gap-1.5">
            {canGoBack && onBack && (
              <button
                type="button"
                data-testid="sidebar_back_btn"
                onClick={() => {
                  PlatformHapticAdapter.selection();
                  onBack();
                }}
                aria-label="بازگشت به صفحه قبل"
                title="بازگشت به صفحه قبل"
                className="flex-1 min-w-[48px] min-h-[48px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center gap-1.5 text-xs font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
              >
                <ChevronRight size={17} aria-hidden="true" />
                <span>بازگشت</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                PlatformHapticAdapter.lightImpact();
                onOpenShortcuts();
              }}
              aria-label="راهنمای کلیدهای میانبر (F1)"
              title="کلیدهای میانبر (F1)"
              data-testid="sidebar_shortcuts_btn"
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-200 min-w-[48px] min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
            >
              <Keyboard size={14} aria-hidden="true" />
              <span>راهنمای میانبرها (F1)</span>
            </button>
          </div>
        )}
      </div>

      {/* Global Search & Notifications Strip */}
      <div className={`px-2 ${collapsed ? '' : 'lg:px-3'} pt-2.5 pb-1 space-y-1.5`}>
        <button
          type="button"
          onClick={() => {
            PlatformHapticAdapter.lightImpact();
            onOpenGlobalSearch();
          }}
          data-testid="sidebar_global_search_btn"
          aria-label="جستجوی سراسری و پوشه‌ها"
          title="جستجوی سراسری و پوشه‌ها (Ctrl+K)"
          className={`w-full flex items-center ${rowSpaceBetween} gap-2 px-2.5 py-2 rounded-btn bg-[#087C76]/30 hover:bg-[#087C76]/45 border border-teal-400/30 text-white min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300`}
        >
          <span className="flex items-center gap-2">
            <Search size={17} className="shrink-0" aria-hidden="true" />
            <span className={`${inlineLabelVisibility} text-xs font-bold`}>جستجوی سراسری</span>
          </span>
          <span className={`${inlineLabelVisibility} text-xs font-mono bg-white/10 px-1.5 py-0.5 rounded`}>
            ⌘K
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            PlatformHapticAdapter.impact('medium');
            onOpenNotifications();
          }}
          data-testid="sidebar_notifications_btn"
          aria-label="مرکز اعلان‌ها و یادآوری‌ها"
          title="مرکز اعلان‌ها و یادآوری‌ها"
          className={`w-full flex items-center ${rowSpaceBetween} gap-2 px-2.5 py-2 rounded-btn bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-100 min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300`}
        >
          <span className="flex items-center gap-2">
            <BellRing size={17} className="shrink-0" aria-hidden="true" />
            <span className={`${inlineLabelVisibility} text-xs font-bold`}>مرکز اعلان‌ها</span>
          </span>
          {notifCount > 0 && (
            <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#AD293C] text-white text-xs font-bold flex items-center justify-center tabular-nums">
              {notifCount > 99 ? '99+' : notifCount.toLocaleString('fa-IR')}
            </span>
          )}
        </button>
      </div>

      {/* Scrollable Navigation Groups */}
      <nav
        aria-label="بخش‌های کلینیک"
        className={`flex-1 overflow-y-auto px-2 ${collapsed ? '' : 'lg:px-3'} py-2 space-y-4 desktop-scroll`}
      >
        {canAccessRoute(resolvedRole, 'services') && (
          <button
            type="button"
            onClick={() => handleSelect('services')}
            aria-label="همه خدمات و گزارش نوبت"
            title="همه خدمات و گزارش نوبت"
            aria-current={active === 'services' ? 'page' : undefined}
            data-testid="sidebar_nav_services"
            className={`w-full flex items-center ${rowAlignment} gap-2.5 px-2.5 py-2 rounded-btn min-h-[48px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
              active === 'services'
                ? 'bg-white/15 text-white'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-teal-500/25 text-teal-200 border border-teal-400/35">
              <ModuleDuotoneIcon id="services" size={20} primaryColor="#FFFFFF" secondaryColor="#2DD4BF" />
            </span>
            <span className={`${labelVisibility} text-xs font-bold truncate`}>همه خدمات و گزارش نوبت</span>
          </button>
        )}

        {canAccessRoute(resolvedRole, 'reports') && (
          <button
            type="button"
            onClick={() => handleSelect('reports')}
            aria-label="گزارش مالی و عملکرد"
            title="گزارش مالی و عملکرد"
            aria-current={active === 'reports' ? 'page' : undefined}
            data-testid="sidebar_nav_reports"
            className={`w-full flex items-center ${rowAlignment} gap-2.5 px-2.5 py-2 rounded-btn min-h-[48px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
              active === 'reports'
                ? 'bg-white/15 text-white'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-indigo-500/25 text-indigo-200 border border-indigo-400/35">
              <ModuleDuotoneIcon id="reports" size={20} primaryColor="#FFFFFF" secondaryColor="#A5B4FC" />
            </span>
            <span className={`${labelVisibility} text-xs font-bold truncate`}>گزارش مالی و عملکرد</span>
          </button>
        )}

        {SECTION_GROUPS.map((group) => {
          const visibleIds = group.ids.filter((id) => canAccessRoute(resolvedRole, id));
          if (visibleIds.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              <p className={`${labelVisibility} px-2.5 text-xs font-semibold text-slate-300 mb-1`}>
                {group.title}
              </p>
              {visibleIds.map((id) => {
                const sec = SECTIONS.find((s) => s.id === id);
                if (!sec) return null;
                const Icon = sec.icon;
                const isActive = active === id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => handleSelect(sec.id)}
                    aria-label={sec.label}
                    aria-current={isActive ? 'page' : undefined}
                    title={sec.label}
                    data-testid={`sidebar_nav_${sec.id}`}
                    className={`w-full flex items-center ${rowAlignment} gap-2.5 px-2.5 py-2 rounded-btn min-h-[48px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
                      isActive
                        ? 'bg-white/15 text-white'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                    style={isActive ? { boxShadow: `inset -3px 0 0 ${sec.color}` } : undefined}
                  >
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        background: isActive ? `${sec.color}35` : 'rgba(255,255,255,0.06)',
                        color: isActive ? '#FFFFFF' : '#CBD5E1',
                        border: isActive ? `1px solid ${sec.color}` : '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <Icon size={18} strokeWidth={isActive ? 2.3 : 2} aria-hidden="true" />
                    </span>
                    <span className={`${labelVisibility} text-xs font-bold truncate`}>{sec.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Bottom Workspace Controls */}
      <div className={`p-2 ${collapsed ? '' : 'lg:p-3'} border-t border-white/10 space-y-1.5`}>
        <button
          type="button"
          onClick={() => {
            PlatformHapticAdapter.lightImpact();
            onOpenProjectFolder();
          }}
          data-testid="sidebar_project_folder_btn"
          aria-label="ابزارها و پوشه برنامه"
          title="ابزارها و پوشه برنامه"
          className={`w-full flex items-center ${rowAlignment} gap-2.5 px-2.5 py-2 rounded-btn min-h-[48px] bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/25 text-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300`}
        >
          <FolderKanban size={18} className="shrink-0" aria-hidden="true" />
          <span className={`${labelVisibility} text-xs font-bold truncate`}>ابزارها و نصب</span>
        </button>

        <button
          type="button"
          onClick={() => {
            PlatformHapticAdapter.lightImpact();
            onOpenUserModal();
          }}
          data-testid="sidebar_user_profile_btn"
          aria-label={`پروفایل کاربری: ${displayName}`}
          title={`${displayName} (${displayRole})`}
          className={`w-full flex items-center ${rowAlignment} gap-2.5 px-2.5 py-2 rounded-btn min-h-[48px] bg-white/8 hover:bg-white/15 border border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300`}
        >
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 font-bold text-xs"
            style={{ background: isAuthenticated && currentUser?.avatarColor ? currentUser.avatarColor : '#475569' }}
          >
            <User size={16} aria-hidden="true" />
          </span>
          <div className={`${labelVisibility} min-w-0 text-right`}>
            <p className="text-xs font-bold text-white truncate" data-testid="sidebar_user_display_name">
              {displayName}
            </p>
            <p className="text-xs text-slate-300 truncate" data-testid="sidebar_user_display_role">
              {displayRole}
            </p>
          </div>
        </button>
      </div>
    </aside>
  );
}
