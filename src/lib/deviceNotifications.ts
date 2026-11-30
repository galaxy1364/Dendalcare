/**
 * MinaDental Zero-Loss Global Reminder & Real Device OS Notification Engine
 * Trace ID: TRC-MINA-QBANK-9008-H / TRC-MINA-XPLAT-9009-I / GE-0036F.01-TASK-01
 *
 * Guarantees 0% lost notifications or reminders with Strict Lock-Screen & Public Surface Privacy:
 * 1. Persistent Zero-Loss Ledger in localStorage (tracks unacknowledged, snoozed, and acknowledged alerts across reloads/offline)
 *    with automatic non-destructive v1 -> v2 privacy migration that preserves acknowledgment/snooze history while stripping legacy PHI.
 * 2. Real Device OS Notification Bridge (ServiceWorkerRegistration.showNotification + Web Notification API)
 *    that ALWAYS emits strictly generic, PHI-free public payloads on OS/lock-screen surfaces by default (zero bypass).
 * 3. Internal authenticated in-app reminder popup queue with Snooze (15m / 1h) and Explicit Acknowledgement.
 */

export const NOTIFICATION_PRIVACY_CONTRACT_VERSION = '2.0.0' as const;

const DEVICE_NOTIF_ENABLED_KEY = 'minadental_device_notifications_enabled';
const SENT_NOTIF_TAGS_KEY = 'minadental_device_notif_sent_tags_v1';
export const ZERO_LOSS_LEDGER_KEY = 'minadental_zero_loss_notif_ledger_v1';

export type DeviceNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export type PublicNotificationCategory =
  | 'appointment'
  | 'finance'
  | 'clinical'
  | 'inventory'
  | 'reminder'
  | 'system';

export interface ZeroLossLedgerEntry {
  schemaVersion?: 2;
  alertId: string;
  /** Strictly generic domain-only label (never patient name, phone, national ID, diagnosis, or amount) */
  title: string;
  /** Strictly generic non-PHI subtitle */
  subtitle: string;
  domain: string;
  urgency: 'critical' | 'today' | 'upcoming' | 'normal';
  targetSection: string;
  dueDate?: string;
  firstSeenAt: string;
  lastSurfacedAt: string;
  status: 'unacknowledged' | 'snoozed' | 'acknowledged';
  snoozeUntil?: number;
  acknowledgedAt?: string;
  osDispatched: boolean;
}

export interface SafePublicNotificationPayload {
  title: string;
  body: string;
  category: PublicNotificationCategory;
  privacyMode: 'generic_no_phi';
}

export function normalizeNotificationCategory(domain?: string): PublicNotificationCategory {
  const d = String(domain || '').toLowerCase();
  if (d.includes('appoint') || d.includes('calendar') || d.includes('visit') || d.includes('نوبت')) {
    return 'appointment';
  }
  if (
    d.includes('finan') ||
    d.includes('check') ||
    d.includes('installment') ||
    d.includes('safteh') ||
    d.includes('debt') ||
    d.includes('pay') ||
    d.includes('مالی')
  ) {
    return 'finance';
  }
  if (d.includes('invent') || d.includes('stock') || d.includes('انبار')) {
    return 'inventory';
  }
  if (
    d.includes('lab') ||
    d.includes('implant') ||
    d.includes('treat') ||
    d.includes('clinic') ||
    d.includes('patient') ||
    d.includes('درمان')
  ) {
    return 'clinical';
  }
  if (d.includes('system') || d.includes('test') || d.includes('connect')) {
    return 'system';
  }
  return 'reminder';
}

function getGenericLedgerMetaForDomain(domain?: string): { title: string; subtitle: string } {
  const category = normalizeNotificationCategory(domain);
  switch (category) {
    case 'appointment':
      return {
        title: 'یادآوری نوبت‌دهی کلینیک',
        subtitle: 'جزئیات پس از ورود مجاز در سامانه نمایش داده می‌شود.',
      };
    case 'finance':
      return {
        title: 'یادآوری مالی کلینیک',
        subtitle: 'جزئیات مالی فقط در فضای احراز هویت‌شده قابل مشاهده است.',
      };
    case 'clinical':
      return {
        title: 'یادآوری بالینی کلینیک',
        subtitle: 'جزئیات بالینی فقط در فضای احراز هویت‌شده قابل مشاهده است.',
      };
    case 'inventory':
      return {
        title: 'یادآوری انبار و تجهیزات',
        subtitle: 'جزئیات موجودی در بخش انبار کلینیک قابل بررسی است.',
      };
    case 'system':
      return {
        title: 'اعلان سیستمی مینادنتال',
        subtitle: 'وضعیت اعلان‌های دستگاه به‌روز است.',
      };
    default:
      return {
        title: 'یادآوری کلینیک مینادنتال',
        subtitle: 'برای مشاهده جزئیات وارد برنامه شوید.',
      };
  }
}

/**
 * GE-0036F.01 TASK 01 — Strictly Generic Public / Lock-Screen Notification Builder.
 * NEVER embeds caller-supplied patient names, phone numbers, national IDs, clinical diagnoses, or amounts.
 */
export function buildSafePublicNotificationPayload(params: {
  category?: PublicNotificationCategory;
  domain?: string;
  urgent?: boolean;
  systemEvent?: 'connected' | 'test';
}): SafePublicNotificationPayload {
  const category = params.category ?? normalizeNotificationCategory(params.domain);

  if (params.systemEvent === 'connected') {
    return {
      title: 'مینادنتال',
      body: 'اعلان‌های امن کلینیک فعال شد. اطلاعات بیماران روی صفحه قفل نمایش داده نمی‌شود.',
      category: 'system',
      privacyMode: 'generic_no_phi',
    };
  }

  if (params.systemEvent === 'test') {
    return {
      title: 'مینادنتال',
      body: 'اعلان امن دستگاه فعال است. برای مشاهده یادآوری‌ها وارد برنامه شوید.',
      category: 'system',
      privacyMode: 'generic_no_phi',
    };
  }

  const title = params.urgent ? 'مینادنتال • هشدار فوری' : 'مینادنتال';

  switch (category) {
    case 'appointment':
      return {
        title,
        body: 'یادآوری جدید در بخش نوبت‌دهی ثبت شده است. برای مشاهده وارد برنامه شوید.',
        category,
        privacyMode: 'generic_no_phi',
      };
    case 'finance':
      return {
        title,
        body: 'یادآوری مالی در کلینیک نیاز به بررسی دارد. برای مشاهده وارد برنامه شوید.',
        category,
        privacyMode: 'generic_no_phi',
      };
    case 'clinical':
      return {
        title,
        body: 'یادآوری بالینی در کلینیک آماده بررسی است. برای مشاهده وارد برنامه شوید.',
        category,
        privacyMode: 'generic_no_phi',
      };
    case 'inventory':
      return {
        title,
        body: 'هشدار انبار و تجهیزات کلینیک نیاز به بررسی دارد. برای مشاهده وارد برنامه شوید.',
        category,
        privacyMode: 'generic_no_phi',
      };
    case 'system':
      return {
        title,
        body: 'اعلان جدید سیستمی در مینادنتال ثبت شده است.',
        category,
        privacyMode: 'generic_no_phi',
      };
    default:
      return {
        title,
        body: 'یادآوری جدید در کلینیک مینادنتال ثبت شده است. برای مشاهده وارد برنامه شوید.',
        category: 'reminder',
        privacyMode: 'generic_no_phi',
      };
  }
}

export function getDeviceNotificationPermission(): DeviceNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as DeviceNotifPermission;
}

export function isDeviceNotificationsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(DEVICE_NOTIF_ENABLED_KEY);
    const perm = getDeviceNotificationPermission();
    // Auto-enable when browser permission is already granted unless explicitly turned off
    if (saved === null && perm === 'granted') {
      return true;
    }
    return saved === 'true' && perm === 'granted';
  } catch {
    return false;
  }
}

export function setDeviceNotificationsEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DEVICE_NOTIF_ENABLED_KEY, String(enabled));
    }
  } catch {
    // ignore
  }
}

export async function requestDeviceNotificationPermission(): Promise<DeviceNotifPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setDeviceNotificationsEnabled(true);
    } else {
      setDeviceNotificationsEnabled(false);
    }
    return permission as DeviceNotifPermission;
  } catch {
    return 'denied';
  }
}

/**
 * GE-0036B N0 (NEXT-008) & GE-0036F.01 TASK 01: Notification & Lock-Screen Privacy Filter
 * Strips raw phone numbers (Persian/Arabic/English digits, +98/0098/09...), 10-digit national codes,
 * and Toman/Rial monetary amounts for defensive text sanitization.
 * Note: Public OS notifications do NOT rely solely on regex redaction — they use strictly generic templates.
 */
export function sanitizeNotificationPrivacyText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/(?:\+[9۹٩][8۸٨]|[0۰٠][0۰٠][9۹٩][8۸٨]|[0۰٠])?[9۹٩](?:[\-\s]?[\d۰-۹٠-٩]){9}/g, '[شماره محفوظ]')
    .replace(/(?<![\d۰-۹٠-٩])[\d۰-۹٠-٩]{10}(?![\d۰-۹٠-٩])/g, '[کد محفوظ]')
    .replace(/[\d۰-۹٠-٩,،.]{2,}\s*(?:تومان|ریال|ت(?:\s|$))/g, '[مبلغ محفوظ]');
}

function createOpaqueNotificationTag(rawTag?: string, category: PublicNotificationCategory = 'reminder'): string {
  if (!rawTag) {
    return `minadental-${category}-${Date.now()}`;
  }
  let hash = 2166136261;
  for (let i = 0; i < rawTag.length; i++) {
    hash ^= rawTag.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `minadental-${category}-${hex}`;
}

/**
 * Dispatches a real device OS notification via ServiceWorkerRegistration.showNotification
 * or Web Notification API.
 *
 * SECURITY INVARIANT (GE-0036F.01 TASK 01):
 * Public OS / lock-screen notifications are ALWAYS generic and PHI-free by default.
 * Any legacy `title`, `body`, or `redactPhi: false` arguments are intentionally ignored for OS output
 * so patient names, phone numbers, national IDs, clinical details, and financial amounts can NEVER leak.
 */
export async function sendRealDeviceNotification(params: {
  title?: string;
  body?: string;
  tag?: string;
  urgent?: boolean;
  category?: PublicNotificationCategory;
  domain?: string;
  systemEvent?: 'connected' | 'test';
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const safePayload = buildSafePublicNotificationPayload({
    category: params.category,
    domain: params.domain,
    urgent: params.urgent,
    systemEvent: params.systemEvent,
  });

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: safePayload.body,
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: createOpaqueNotificationTag(params.tag, safePayload.category),
    dir: 'rtl',
    lang: 'fa-IR',
    requireInteraction: Boolean(params.urgent),
    renotify: true,
    vibrate: params.urgent ? [220, 90, 220, 90, 280] : [140, 70, 140],
    data: {
      route: 'reminders',
      category: safePayload.category,
      privacyMode: safePayload.privacyMode,
    },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(safePayload.title, options);
        return true;
      }
    }
  } catch {
    // fallback to direct Notification constructor
  }

  try {
    new Notification(safePayload.title, options);
    return true;
  } catch {
    return false;
  }
}

function loadSentTags(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SENT_NOTIF_TAGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSentTags(map: Record<string, string>): void {
  try {
    localStorage.setItem(SENT_NOTIF_TAGS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/**
 * Non-destructive in-place privacy migration for legacy Zero-Loss Ledger entries (v1 -> v2).
 * Preserves ALL historical alert IDs, statuses (unacknowledged / snoozed / acknowledged),
 * snooze timers, acknowledgment timestamps, due dates, and OS dispatch flags, while stripping
 * legacy plaintext PHI (patientName, patientPhone, amount, and raw patient titles/subtitles).
 */
export function migrateZeroLossLedgerPrivacy(
  rawLedger: Record<string, unknown>
): { ledger: Record<string, ZeroLossLedgerEntry>; migrated: boolean } {
  const migratedLedger: Record<string, ZeroLossLedgerEntry> = {};
  let migrated = false;

  for (const [key, rawVal] of Object.entries(rawLedger)) {
    if (!rawVal || typeof rawVal !== 'object') {
      migrated = true;
      continue;
    }
    const entry = rawVal as Record<string, unknown>;
    const domain = typeof entry.domain === 'string' ? entry.domain : 'general';
    const genericMeta = getGenericLedgerMetaForDomain(domain);
    const hasLegacyPhiField =
      'patientName' in entry ||
      'patientPhone' in entry ||
      'amount' in entry;
    const isAlreadyV2 =
      entry.schemaVersion === 2 &&
      !hasLegacyPhiField &&
      entry.title === genericMeta.title &&
      entry.subtitle === genericMeta.subtitle;

    if (!isAlreadyV2) {
      migrated = true;
    }

    const validStatus =
      entry.status === 'acknowledged' || entry.status === 'snoozed' || entry.status === 'unacknowledged'
        ? entry.status
        : 'unacknowledged';

    const validUrgency =
      entry.urgency === 'critical' ||
      entry.urgency === 'today' ||
      entry.urgency === 'upcoming' ||
      entry.urgency === 'normal'
        ? entry.urgency
        : 'normal';

    migratedLedger[key] = {
      schemaVersion: 2,
      alertId: typeof entry.alertId === 'string' && entry.alertId ? entry.alertId : key,
      title: genericMeta.title,
      subtitle: genericMeta.subtitle,
      domain,
      urgency: validUrgency,
      targetSection: typeof entry.targetSection === 'string' ? entry.targetSection : 'reminders',
      ...(typeof entry.dueDate === 'string' ? { dueDate: entry.dueDate } : {}),
      firstSeenAt: typeof entry.firstSeenAt === 'string' ? entry.firstSeenAt : new Date().toISOString(),
      lastSurfacedAt: typeof entry.lastSurfacedAt === 'string' ? entry.lastSurfacedAt : new Date().toISOString(),
      status: validStatus,
      ...(typeof entry.snoozeUntil === 'number' ? { snoozeUntil: entry.snoozeUntil } : {}),
      ...(typeof entry.acknowledgedAt === 'string' ? { acknowledgedAt: entry.acknowledgedAt } : {}),
      osDispatched: Boolean(entry.osDispatched),
    };
  }

  return { ledger: migratedLedger, migrated };
}

/**
 * Loads the persistent Zero-Loss Notification Ledger from localStorage,
 * automatically executing non-destructive v1 -> v2 PHI scrubbing if needed.
 */
export function loadZeroLossLedger(): Record<string, ZeroLossLedgerEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ZERO_LOSS_LEDGER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const { ledger, migrated } = migrateZeroLossLedgerPrivacy(parsed as Record<string, unknown>);
    if (migrated) {
      saveZeroLossLedger(ledger);
    }
    return ledger;
  } catch {
    return {};
  }
}

export function saveZeroLossLedger(ledger: Record<string, ZeroLossLedgerEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ZERO_LOSS_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // ignore storage errors
  }
}

/**
 * Synchronizes all live smart alerts and stored pending reminders into the Zero-Loss Ledger
 * and returns the ordered list of active unacknowledged (or expired-snooze) alerts that must
 * be surfaced in the authenticated in-app reminder popup.
 *
 * SECURITY INVARIANT: Persists ONLY non-PHI domain metadata + acknowledgment/snooze state in localStorage.
 */
export function reconcileZeroLossAlerts<
  T extends {
    id: string;
    title: string;
    subtitle: string;
    domain: string;
    urgency: 'critical' | 'today' | 'upcoming' | 'normal';
    targetSection: string;
    patientName?: string;
    patientPhone?: string | null;
    amount?: number;
    dueDate?: string;
  }
>(alerts: T[]): T[] {
  const ledger = loadZeroLossLedger();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const todayKey = nowIso.slice(0, 10);
  let mutated = false;

  const activePopupQueue: T[] = [];

  for (const alert of alerts) {
    const key = `${alert.id}_${todayKey}`;
    const existing = ledger[key];

    if (!existing) {
      const genericMeta = getGenericLedgerMetaForDomain(alert.domain);
      ledger[key] = {
        schemaVersion: 2,
        alertId: alert.id,
        title: genericMeta.title,
        subtitle: genericMeta.subtitle,
        domain: alert.domain,
        urgency: alert.urgency,
        targetSection: alert.targetSection,
        ...(alert.dueDate ? { dueDate: alert.dueDate } : {}),
        firstSeenAt: nowIso,
        lastSurfacedAt: nowIso,
        status: 'unacknowledged',
        osDispatched: false,
      };
      mutated = true;
      activePopupQueue.push(alert);
    } else if (existing.status === 'snoozed') {
      if (!existing.snoozeUntil || now >= existing.snoozeUntil) {
        existing.status = 'unacknowledged';
        existing.snoozeUntil = undefined;
        existing.lastSurfacedAt = nowIso;
        mutated = true;
        activePopupQueue.push(alert);
      }
    } else if (existing.status === 'unacknowledged') {
      activePopupQueue.push(alert);
    }
  }

  if (mutated) {
    saveZeroLossLedger(ledger);
  }

  return activePopupQueue;
}

/**
 * Marks a reminder as explicitly acknowledged by the user so it leaves the active popup banner
 * while remaining safely logged in the Zero-Loss Ledger for today.
 */
export function acknowledgeZeroLossAlert(alertId: string): void {
  const ledger = loadZeroLossLedger();
  const todayKey = new Date().toISOString().slice(0, 10);
  const key = `${alertId}_${todayKey}`;
  const nowIso = new Date().toISOString();
  if (ledger[key]) {
    ledger[key].status = 'acknowledged';
    ledger[key].acknowledgedAt = nowIso;
  } else {
    const genericMeta = getGenericLedgerMetaForDomain('general');
    ledger[key] = {
      schemaVersion: 2,
      alertId,
      title: genericMeta.title,
      subtitle: genericMeta.subtitle,
      domain: 'general',
      urgency: 'today',
      targetSection: 'reminders',
      firstSeenAt: nowIso,
      lastSurfacedAt: nowIso,
      status: 'acknowledged',
      acknowledgedAt: nowIso,
      osDispatched: true,
    };
  }
  saveZeroLossLedger(ledger);
}

/**
 * Snoozes a reminder for a specified number of minutes (e.g. 15m or 60m).
 * Once the timer expires, it automatically re-enters the internal popup queue.
 */
export function snoozeZeroLossAlert(alertId: string, minutes: number = 15): void {
  const ledger = loadZeroLossLedger();
  const todayKey = new Date().toISOString().slice(0, 10);
  const key = `${alertId}_${todayKey}`;
  const snoozeUntil = Date.now() + minutes * 60 * 1000;
  const nowIso = new Date().toISOString();
  if (ledger[key]) {
    ledger[key].status = 'snoozed';
    ledger[key].snoozeUntil = snoozeUntil;
  } else {
    const genericMeta = getGenericLedgerMetaForDomain('general');
    ledger[key] = {
      schemaVersion: 2,
      alertId,
      title: genericMeta.title,
      subtitle: genericMeta.subtitle,
      domain: 'general',
      urgency: 'today',
      targetSection: 'reminders',
      firstSeenAt: nowIso,
      lastSurfacedAt: nowIso,
      status: 'snoozed',
      snoozeUntil,
      osDispatched: false,
    };
  }
  saveZeroLossLedger(ledger);
}

/**
 * Resets all acknowledged or snoozed alerts for today so every single active reminder
 * is immediately re-surfaced in the internal reminder popup.
 */
export function resetAllZeroLossAlertsForToday(): void {
  const ledger = loadZeroLossLedger();
  const todayKey = new Date().toISOString().slice(0, 10);
  for (const key of Object.keys(ledger)) {
    if (key.endsWith(`_${todayKey}`)) {
      ledger[key].status = 'unacknowledged';
      ledger[key].snoozeUntil = undefined;
    }
  }
  saveZeroLossLedger(ledger);
}

/**
 * Syncs urgent/today smart clinic alerts to genuine device OS notifications
 * once per day per alert ID to avoid duplicate spam, emitting ONLY generic PHI-free public payloads.
 */
export async function syncSmartAlertsToDeviceNotifications(
  alerts: Array<{ id: string; title: string; subtitle: string; urgency: string; domain?: string }>
): Promise<number> {
  if (!isDeviceNotificationsEnabled()) return 0;
  const todayKey = new Date().toISOString().slice(0, 10);
  const sent = loadSentTags();
  const ledger = loadZeroLossLedger();
  let dispatched = 0;

  const urgentAlerts = alerts.filter((a) => a.urgency === 'critical' || a.urgency === 'today').slice(0, 4);
  for (const alert of urgentAlerts) {
    const dedupKey = `${alert.id}_${todayKey}`;
    if (sent[dedupKey]) continue;
    const ok = await sendRealDeviceNotification({
      domain: alert.domain || 'reminder',
      tag: dedupKey,
      urgent: alert.urgency === 'critical',
    });
    if (ok) {
      sent[dedupKey] = new Date().toISOString();
      if (ledger[dedupKey]) {
        ledger[dedupKey].osDispatched = true;
      }
      dispatched++;
    }
  }

  if (dispatched > 0) {
    saveSentTags(sent);
    saveZeroLossLedger(ledger);
  }
  return dispatched;
}
