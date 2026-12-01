import { AlertCircle, Clock, Database, Lock, RefreshCw, WifiOff, Inbox } from 'lucide-react';
import type { TableDataStatus } from '@/lib/useRealtimeTable';

interface SectionStatusBannerProps {
  status: TableDataStatus;
  isStale?: boolean;
  errorMessage?: string | null;
  emptyText?: string;
  migrationTables?: string[];
  onRetry?: () => void;
}

const BANNER_CONTAINER_LAYOUT =
  'rounded-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs font-bold';
const BANNER_TEXT_COL = 'flex items-start gap-2 min-w-[min(100%,13rem)] flex-1';
const BANNER_BTN_BASE =
  'min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] max-w-full px-3.5 py-2 rounded-btn font-bold flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug shrink-0 transition-colors active:scale-95';

export function SectionStatusBanner({
  status,
  isStale = false,
  errorMessage,
  emptyText = 'هنوز رکوردی ثبت نشده است.',
  migrationTables,
  onRetry,
}: SectionStatusBannerProps) {
  if (status === 'ready' && !isStale) return null;

  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="section_status_loading"
        className="rounded-card px-3.5 py-2.5 bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] flex items-center gap-2.5 text-xs font-semibold text-[#526779] dark:text-[#9FB1C1]"
      >
        <span
          aria-hidden="true"
          className="w-[16px] h-[16px] rounded-full border-2 border-[#087C76] border-t-transparent animate-spin shrink-0"
        />
        <span className="leading-relaxed">در حال دریافت اطلاعات به‌روز از سرور کلینیک...</span>
      </div>
    );
  }

  if (status === 'migration_required') {
    const tablesText =
      migrationTables && migrationTables.length > 0
        ? ` (${migrationTables.slice(0, 4).join('، ')}${migrationTables.length > 4 ? ' و ...' : ''})`
        : '';
    return (
      <div
        role="alert"
        data-testid="section_status_migration_required"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
      >
        <div className={BANNER_TEXT_COL}>
          <Database size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            {errorMessage ||
              `به‌روزرسانی ساختار دیتابیس (Migration امنیتی tenant_id/branch_id) پیش از نمایش آمار الزامی است${tablesText}.`}
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_migration_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>بررسی مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'unauthorized') {
    const rawMsg = errorMessage || '';
    const isPermissionDenied = /permission denied|42501|not authorized|rls/i.test(rawMsg);
    const resolveUnauthorizedMessage = (): string => {
      if (!isPermissionDenied) {
        return rawMsg || 'دسترسی این نقش به اطلاعات این بخش محدود است. لطفاً با حساب مجاز وارد شوید.';
      }
      if (/appointments/i.test(rawMsg)) {
        return 'دسترسی به نوبت‌های کلینیک نیازمند ورود با حساب کاربری مجاز است.';
      }
      if (/finance_transactions|payments|installments|checks|safteh/i.test(rawMsg)) {
        return 'دسترسی به اطلاعات مالی کلینیک نیازمند ورود با حساب کاربری مجاز است.';
      }
      if (/patients/i.test(rawMsg)) {
        return 'دسترسی ناشناس به پرونده بیماران برای امنیت داده‌ها مسدود است. لطفاً با حساب کاربری مجاز کلینیک وارد شوید.';
      }
      return 'دسترسی ناشناس به پرونده بیماران و اطلاعات کلینیک مسدود است. لطفاً با حساب کاربری مجاز کلینیک وارد شوید.';
    };

    return (
      <div
        role="alert"
        data-testid="section_status_unauthorized"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
      >
        <div className={BANNER_TEXT_COL}>
          <Lock size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-1 flex-1">
            <p className="leading-relaxed">{resolveUnauthorizedMessage()}</p>
            {isPermissionDenied && rawMsg && (
              <div
                data-testid="sanitized_error_diagnostics"
                className="text-[11px] font-medium opacity-75 break-words"
                dir="ltr"
              >
                {rawMsg}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 max-w-full min-w-0">
          <button
            type="button"
            data-testid="section_status_open_auth_btn"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('minadental-open-auth-modal'));
              }
            }}
            className={`${BANNER_BTN_BASE} bg-[#AD293C] hover:bg-[#931E30] text-white`}
          >
            <Lock size={14} aria-hidden="true" />
            <span>ورود با حساب کلینیک</span>
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('minadental-retry-auth-verification'));
                }
                onRetry();
              }}
              data-testid="section_status_unauthorized_retry"
              className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>بررسی مجدد</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (status === 'locked_offline') {
    return (
      <div
        role="alert"
        data-testid="section_status_locked_offline"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
      >
        <div className={BANNER_TEXT_COL}>
          <Lock size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            {errorMessage ||
              'حافظه رمزنگاری‌شده آفلاین پس از بارگذاری مجدد قفل شده است. برای مشاهده داده‌ها به اینترنت متصل شوید.'}
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_locked_offline_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>اتصال مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'partial') {
    return (
      <div
        role="status"
        data-testid="section_status_partial"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFFBEB] dark:bg-[#291E0B] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
      >
        <div className={BANNER_TEXT_COL}>
          <Database size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            {errorMessage ||
              'داده‌های نمایشی بخشی از رکوردها هستند (Partial). شاخص‌های مالی تا تکمیل همگام‌سازی سرور به‌صورت ناقص علامت‌گذاری شده‌اند.'}
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_partial_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>تلاش مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'offline') {
    return (
      <div
        role="status"
        data-testid="section_status_offline"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFFBEB] dark:bg-[#291E0B] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
      >
        <div className={BANNER_TEXT_COL}>
          <WifiOff size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            حالت آفلاین — نمایش نسخه رمزنگاری‌شده محلی (داده‌ها ممکن است به‌روز نباشند)
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_offline_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>تلاش مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'timeout') {
    return (
      <div
        role="alert"
        data-testid="section_status_timeout"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFFBEB] dark:bg-[#291E0B] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
      >
        <div className={BANNER_TEXT_COL}>
          <Clock size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            {errorMessage || 'پاسخ سرور در زمان مجاز دریافت نشد (Timeout). لطفاً دوباره تلاش کنید.'}
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_timeout_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FDE68A] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>تلاش مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'error' || isStale) {
    return (
      <div
        role="alert"
        data-testid="section_status_error"
        className={`${BANNER_CONTAINER_LAYOUT} bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
      >
        <div className={BANNER_TEXT_COL}>
          <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            {errorMessage || 'خطا در ارتباط با سرور کلینیک. داده‌های نمایش‌داده‌شده ممکن است ناقص باشند.'}
          </span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="section_status_error_retry"
            className={`${BANNER_BTN_BASE} bg-white dark:bg-[#11202E] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF]`}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>تلاش مجدد</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'empty') {
    return (
      <div
        role="status"
        data-testid="section_status_empty"
        className="rounded-card px-3.5 py-3 bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] flex items-center gap-2.5 text-xs font-semibold text-[#526779] dark:text-[#9FB1C1]"
      >
        <Inbox size={16} className="shrink-0 text-[#087C76] dark:text-[#5EEAD4]" aria-hidden="true" />
        <span className="leading-relaxed">{emptyText}</span>
      </div>
    );
  }

  return null;
}
