import type { TableDataStatus } from '@/lib/useRealtimeTable';

export const DATA_STATE_CONTRACT_VERSION = '1.0.0' as const;

export type DataStateCategory =
  | 'loading'
  | 'empty'
  | 'ready'
  | 'partial'
  | 'unauthorized'
  | 'offline'
  | 'error';

export const UNAVAILABLE_METRIC_SYMBOL = '—';
export const UNAVAILABLE_METRIC_LABEL_FA = 'داده ناکافی';

/**
 * GE-0036F.01 TASK 03 — Canonical Data State Mapper
 * Maps granular TableDataStatus + staleness into the 7 strict operational states:
 * Loading, Empty, Ready, Partial, Unauthorized, Offline, Error.
 */
export function mapTableStatusToDataState(
  status: TableDataStatus,
  isStale = false
): DataStateCategory {
  switch (status) {
    case 'loading':
      return 'loading';
    case 'empty':
      return isStale ? 'partial' : 'empty';
    case 'ready':
      return isStale ? 'partial' : 'ready';
    case 'partial':
      return 'partial';
    case 'unauthorized':
      return 'unauthorized';
    case 'offline':
    case 'locked_offline':
      return 'offline';
    case 'error':
    case 'timeout':
    case 'migration_required':
      return 'error';
  }
}

/**
 * Returns true ONLY when underlying table data is genuinely accessible and complete enough
 * to render exact numeric KPIs or zero counts (ready or empty, not stale).
 * NEVER returns true for loading, partial, unauthorized, offline, locked_offline, timeout, error, or migration_required.
 */
export function isDataAccessibleForMetrics(
  status: TableDataStatus,
  isStale = false
): boolean {
  if (isStale) return false;
  return status === 'ready' || status === 'empty';
}

/**
 * Returns true ONLY when an empty UI state ("نوبتی ثبت نشده", "پرونده‌ای یافت نشد", "تسویه کامل")
 * is factually justified.
 * Strictly prohibits rendering Empty / Zero / Settled states when data is loading, partial,
 * unauthorized, offline, locked_offline, timed out, errored, or missing migrations.
 */
export function shouldRenderTrueEmptyState(
  status: TableDataStatus,
  itemCount: number,
  isStale = false
): boolean {
  if (itemCount > 0) return false;
  if (isStale) return false;
  return status === 'empty' || status === 'ready';
}

/**
 * Fail-closed aggregator across multiple table statuses in composite views (e.g., Finance, Dashboard).
 * Priority: migration_required > unauthorized > locked_offline > error > timeout > offline > partial > loading > ready > empty.
 */
export function combineTableStatuses(statuses: TableDataStatus[]): TableDataStatus {
  if (statuses.length === 0) return 'loading';
  const priority: TableDataStatus[] = [
    'migration_required',
    'unauthorized',
    'locked_offline',
    'error',
    'timeout',
    'offline',
    'partial',
    'loading',
  ];
  for (const level of priority) {
    if (statuses.includes(level)) return level;
  }
  if (statuses.every((s) => s === 'empty')) return 'empty';
  return 'ready';
}

export interface NonAccessibleStateCopy {
  category: DataStateCategory;
  titleFa: string;
  subtitleFa: string;
  testId: string;
}

/**
 * Provides truthful Persian copy when a list or financial panel cannot show records
 * because data is loading, partial, unauthorized, offline, or errored.
 */
export function getNonAccessibleStateCopyFa(
  status: TableDataStatus,
  domainLabelFa: string,
  isStale = false
): NonAccessibleStateCopy {
  const category = mapTableStatusToDataState(status, isStale);

  if (status === 'loading') {
    return {
      category,
      titleFa: `در حال بارگذاری ${domainLabelFa}...`,
      subtitleFa: 'تا تکمیل دریافت داده از سرور، آمار یا وضعیت خالی نمایش داده نمی‌شود.',
      testId: 'data_state_loading_panel',
    };
  }

  if (status === 'unauthorized') {
    return {
      category,
      titleFa: `عدم دسترسی مجاز به ${domainLabelFa}`,
      subtitleFa: 'برای حفظ حریم خصوصی، اطلاعات بدون احراز هویت نمایش داده نمی‌شود و به‌معنای صفر یا نبود رکورد نیست.',
      testId: 'data_state_unauthorized_panel',
    };
  }

  if (status === 'locked_offline') {
    return {
      category,
      titleFa: `حافظه آفلاین ${domainLabelFa} قفل است`,
      subtitleFa: 'برای مشاهده اطلاعات رمزنگاری‌شده به اینترنت متصل شوید و دوباره وارد شوید.',
      testId: 'data_state_locked_offline_panel',
    };
  }

  if (status === 'offline') {
    return {
      category,
      titleFa: `دسترسی آفلاین محدود به ${domainLabelFa}`,
      subtitleFa: 'اتصال سرور برقرار نیست؛ نبود رکورد در این حالت به‌معنای خالی بودن یا تسویه کامل نیست.',
      testId: 'data_state_offline_panel',
    };
  }

  if (status === 'partial' || isStale) {
    return {
      category,
      titleFa: `داده‌های ${domainLabelFa} ناقص است (Partial)`,
      subtitleFa: 'همه رکوردها از سرور دریافت نشده‌اند؛ برای جلوگیری از خطای تصمیم‌گیری، وضعیت تسویه یا صفر نمایش داده نمی‌شود.',
      testId: 'data_state_partial_panel',
    };
  }

  if (status === 'migration_required') {
    return {
      category,
      titleFa: `نیازمند به‌روزرسانی ساختار دیتابیس برای ${domainLabelFa}`,
      subtitleFa: 'پیش از اعمال مایگریشن امنیتی، اطلاعات قابل نمایش نیست.',
      testId: 'data_state_migration_required_panel',
    };
  }

  if (status === 'timeout') {
    return {
      category,
      titleFa: `پاسخ سرور برای ${domainLabelFa} به پایان مهلت رسید`,
      subtitleFa: 'عدم دریافت پاسخ به‌معنای صفر یا نبود اطلاعات نیست؛ لطفاً دوباره تلاش کنید.',
      testId: 'data_state_timeout_panel',
    };
  }

  return {
    category,
    titleFa: `خطا در دریافت ${domainLabelFa}`,
    subtitleFa: 'اطلاعات در دسترس نیست و به‌عنوان صفر یا نبود رکورد تلقی نمی‌شود. لطفاً دوباره تلاش کنید.',
    testId: 'data_state_error_panel',
  };
}
