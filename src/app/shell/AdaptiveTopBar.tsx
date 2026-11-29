import { Bell, ChevronRight, FolderKanban, Search, User } from 'lucide-react';
import { ROLE_LABELS, type ClinicUserAccount } from '@/lib/cloudSyncEngine';
import type { AppRouteId } from '@/lib/navigationStack';
import { PlatformHapticAdapter } from '@/platform/haptics';
import type { EffectiveClinicRole } from '@/services/permissions/accessControl';
import { MascotTooth, type MascotMood } from '@/components/ui/MascotTooth';
import type { ShellSectionMeta } from './shellMetadata';

interface AdaptiveTopBarProps {
  activeRoute: AppRouteId;
  section: ShellSectionMeta;
  canGoBack: boolean;
  mascotMood: MascotMood;
  currentUser: ClinicUserAccount;
  isAuthenticated?: boolean;
  effectiveRole: EffectiveClinicRole;
  branchName: string;
  onlinePeersCount: number;
  notifCount: number;
  syncPulse: boolean;
  onGoBack: () => void;
  onGoHome: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenUserModal: () => void;
  onOpenProjectFolder: () => void;
}

/**
 * GE-0027 / GE-0035 Adaptive Header Bar (320px–1920px):
 * - Enforces strict unrounded 48 CSS px touch targets on ALL interactive buttons even at 320px (ZERO shrinking)
 * - ZERO overflow-hidden on outer control bar so any layout violation is exposed rather than silently clipped
 * - Physical safe-area-inset-left/right padding preserved across RTL & LTR landscape viewports
 * - Renders honest unauthenticated identity instead of hardcoded fallback names/roles
 */
export function AdaptiveTopBar({
  activeRoute,
  section,
  canGoBack,
  mascotMood,
  currentUser,
  isAuthenticated = false,
  effectiveRole,
  branchName,
  onlinePeersCount,
  notifCount,
  syncPulse,
  onGoBack,
  onGoHome,
  onOpenSearch,
  onOpenNotifications,
  onOpenUserModal,
  onOpenProjectFolder,
}: AdaptiveTopBarProps) {
  const displayUserName =
    isAuthenticated && (currentUser.fullName || currentUser.name)
      ? currentUser.fullName || currentUser.name
      : 'کاربر احرازنشده';
  const displayRoleLabel =
    isAuthenticated && effectiveRole !== 'unauthorized'
      ? ROLE_LABELS[effectiveRole]
      : 'فاقد نشست فعال';

  return (
    <header
      className="shrink-0 bg-[#F4F7F9]/95 dark:bg-[var(--md-bg)]/95 liquid-glass-header border-b border-[var(--md-border)]/80 pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] md:pl-[max(1rem,env(safe-area-inset-left))] md:pr-[max(1rem,env(safe-area-inset-right))] py-1"
      style={{ zIndex: 'var(--z-sticky-header, 20)' }}
    >
      <div className="adaptive-shell-container">
        <div
          data-testid="adaptive_topbar_inner"
          className="liquid-glass-bar adaptive-topbar-inner rounded-[18px] md:rounded-[20px] px-1.5 sm:px-3 py-1 flex items-center justify-between gap-1 sm:gap-2 text-[var(--md-ink)]"
        >
          <div className="adaptive-topbar-brand flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            {canGoBack && (
              <button
                type="button"
                data-testid="topbar_back_button"
                onClick={onGoBack}
                aria-label="بازگشت به صفحه قبل"
                title="بازگشت"
                className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-[var(--md-touch-min)] h-[var(--md-touch-min)] rounded-[var(--radius-btn)] bg-[var(--md-surface-subtle)] border border-[var(--md-border)] flex items-center justify-center text-[var(--md-ink)] shrink-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color,#065A56)]"
              >
                <ChevronRight size={19} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              data-testid="topbar_brand_logo_button"
              className={`inline-flex items-center justify-center min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-[var(--md-touch-min)] h-[var(--md-touch-min)] shrink-0 bg-transparent cursor-pointer active:scale-95 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color,#065A56)] rounded-xl ${
                canGoBack ? 'max-[359px]:hidden' : ''
              }`}
              onClick={onGoHome}
              aria-label="مینادنتال - صفحه اصلی"
            >
              <MascotTooth mood={mascotMood} size={42} interactive={false} />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1
                  data-testid="topbar_clinic_title"
                  className="text-[clamp(0.8125rem,3.4vw,1.0625rem)] font-black leading-tight text-[var(--md-ink)] whitespace-nowrap truncate"
                >
                  <span className="md:hidden">
                    {activeRoute === 'dashboard' ? 'مینادنتال' : section.label}
                  </span>
                  <span className="hidden md:inline">{section.label}</span>
                </h1>
                <span
                  data-testid="topbar_user_identity_badge"
                  className="hidden lg:inline-flex text-xs font-bold px-2 py-0.5 rounded-md text-white truncate max-w-[175px]"
                  style={{ background: isAuthenticated ? section.color : '#475569' }}
                >
                  {displayUserName}
                </span>
              </div>
              <p
                data-testid="topbar_branch_subtitle"
                className="text-xs font-medium text-[var(--md-ink-secondary)] leading-tight truncate mt-0.5"
              >
                <span>{branchName}</span>
                <span className="hidden md:inline"> • {onlinePeersCount.toLocaleString('fa-IR')} کاربر آنلاین</span>
              </p>
            </div>
          </div>

          <div className="adaptive-topbar-actions flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              className="topbar-btn bg-[#F2FAFF] dark:bg-[var(--md-surface-subtle)] border border-[#B5DBF7] dark:border-[var(--md-border)]"
              onClick={() => {
                PlatformHapticAdapter.selection();
                onOpenSearch();
              }}
              aria-label="جستجوی سراسری و پوشه‌ها"
              title="جستجوی سراسری (Ctrl+K)"
              data-testid="topbar_global_search_button"
            >
              <Search size={17} className="text-[#0369A1] dark:text-[#38BDF8]" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="topbar-btn bg-[#FFF5F7] dark:bg-[var(--md-surface-subtle)] border border-[#FECDD3] dark:border-[var(--md-border)] flex"
              onClick={() => {
                PlatformHapticAdapter.selection();
                onOpenNotifications();
              }}
              aria-label="مرکز اعلان‌ها و یادآوری‌ها"
              title="اعلان‌ها و یادآوری‌ها"
              data-testid="topbar_notifications_button"
            >
              <Bell size={17} className="text-[var(--md-critical)]" aria-hidden="true" />
              {notifCount > 0 && (
                <span className="notif-dot">
                  {notifCount > 99 ? '99+' : notifCount.toLocaleString('fa-IR')}
                </span>
              )}
            </button>

            <button
              type="button"
              className="topbar-btn relative bg-[var(--md-surface-subtle)] border border-[var(--md-border)]"
              onClick={() => {
                PlatformHapticAdapter.selection();
                onOpenUserModal();
              }}
              aria-label={`حساب کاربری: ${displayUserName}`}
              title={`${displayUserName} (${displayRoleLabel})`}
              data-testid="topbar_user_avatar_button"
            >
              <User size={18} className="text-[var(--md-primary)]" aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute bottom-[5px] right-[5px] w-[8px] h-[8px] rounded-full border border-white"
                style={{ background: isAuthenticated && currentUser.avatarColor ? currentUser.avatarColor : '#64748B' }}
              />
            </button>

            <button
              type="button"
              className="topbar-btn relative bg-[#FFFDF5] dark:bg-[var(--md-surface-subtle)] border border-[#FDE0A6] dark:border-[var(--md-border)]"
              onClick={() => {
                PlatformHapticAdapter.selection();
                onOpenProjectFolder();
              }}
              aria-label="پوشه پروژه مینادنتال"
              title="ابزارها، کالرآیدی، نصب و همگام‌سازی"
              data-testid="topbar_project_folder_button"
            >
              <FolderKanban size={18} className="text-[var(--md-warning)]" aria-hidden="true" />
              {syncPulse && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-[5px] right-[5px] w-[8px] h-[8px] rounded-full bg-[var(--md-success)] border border-white"
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
