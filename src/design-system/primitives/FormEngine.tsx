import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useUpdateSafePointGuard } from '@/services/updates';
import {
  buildScopedClinicalDraftKey,
  configureClinicalDraftSessionScopeResolver,
  getActiveClinicalDraftSessionScope,
  normalizeClinicalDraftScope,
  type ClinicalDraftKeyInput,
  type ClinicalDraftScope,
} from '@/services/security/clinicalDraftScope';
import {
  clearProtectedClinicalDraft,
  getLastDraftVaultError,
  loadProtectedClinicalDraft,
  purgeAllProtectedClinicalDrafts,
  saveProtectedClinicalDraft,
} from '@/services/security/clinicalDraftVault';

export {
  buildScopedClinicalDraftKey,
  configureClinicalDraftSessionScopeResolver,
  getActiveClinicalDraftSessionScope,
  normalizeClinicalDraftScope,
  type ClinicalDraftKeyInput,
  type ClinicalDraftScope,
};

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;
export const DEFAULT_VOLATILE_DRAFT_TTL_MS = 30 * 60 * 1000;

interface VolatileClinicalDraftRecord {
  key: string;
  scope: ReturnType<typeof normalizeClinicalDraftScope>;
  values: Record<string, unknown>;
  updatedAt: number;
  expiresAt: number;
}

/**
 * GE-0028/GE-0029 Strictly Isolated Clinical Draft Store (OWASP PHI Protection)
 * - ZERO plaintext Web Storage or URLs.
 * - Tier 1: Volatile RAM store cleared immediately on logout, switch, and pagehide.
 * - Tier 2: Non-extractable AES-GCM 256 IndexedDB vault (`clinicalDraftVault`) for safe
 *   recovery across offline disconnect / abrupt reload while session remains valid,
 *   cryptographically wiped on sign-out, session expiry, unauthorized membership, or switch.
 */
const volatileClinicalDraftStore = new Map<string, VolatileClinicalDraftRecord>();

export function pruneExpiredVolatileClinicalDrafts(nowMs = Date.now()): number {
  let pruned = 0;
  for (const [k, rec] of volatileClinicalDraftStore.entries()) {
    if (rec.expiresAt <= nowMs) {
      volatileClinicalDraftStore.delete(k);
      pruned += 1;
    }
  }
  return pruned;
}

export function readVolatileClinicalDraft<T extends Record<string, unknown>>(
  draftKey?: ClinicalDraftKeyInput,
  nowMs = Date.now()
): Partial<T> | null {
  if (!draftKey) return null;
  pruneExpiredVolatileClinicalDrafts(nowMs);
  const key = buildScopedClinicalDraftKey(draftKey);
  const existing = volatileClinicalDraftStore.get(key);
  if (!existing || existing.expiresAt <= nowMs) {
    volatileClinicalDraftStore.delete(key);
    return null;
  }
  return { ...existing.values } as Partial<T>;
}

export function writeVolatileClinicalDraft<T extends Record<string, unknown>>(
  draftKey: ClinicalDraftKeyInput | undefined,
  values: T,
  options?: { ttlMs?: number; nowMs?: number }
): void {
  if (!draftKey) return;
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = Math.max(1000, options?.ttlMs ?? DEFAULT_VOLATILE_DRAFT_TTL_MS);
  const scope = normalizeClinicalDraftScope(draftKey);
  const key = buildScopedClinicalDraftKey(scope);
  volatileClinicalDraftStore.set(key, {
    key,
    scope,
    values: { ...values },
    updatedAt: nowMs,
    expiresAt: nowMs + ttlMs,
  });
}

export function clearVolatileClinicalDraft(draftKey?: ClinicalDraftKeyInput): void {
  if (!draftKey) return;
  volatileClinicalDraftStore.delete(buildScopedClinicalDraftKey(draftKey));
}

export function clearVolatileClinicalDraftsByScope(filter: {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  patientId?: string;
}): number {
  let removed = 0;
  for (const [k, rec] of volatileClinicalDraftStore.entries()) {
    const matchTenant = filter.tenantId === undefined || rec.scope.tenantId === filter.tenantId;
    const matchBranch = filter.branchId === undefined || rec.scope.branchId === filter.branchId;
    const matchUser = filter.userId === undefined || rec.scope.userId === filter.userId;
    const matchPatient = filter.patientId === undefined || rec.scope.patientId === filter.patientId;
    if (matchTenant && matchBranch && matchUser && matchPatient) {
      volatileClinicalDraftStore.delete(k);
      removed += 1;
    }
  }
  return removed;
}

export function clearAllVolatileClinicalDrafts(): void {
  volatileClinicalDraftStore.clear();
}

export function getVolatileClinicalDraftCount(): number {
  pruneExpiredVolatileClinicalDrafts();
  return volatileClinicalDraftStore.size;
}

let lifecycleCleanupBound = false;

export function bindClinicalDraftLifecycleCleanup(): void {
  if (typeof window === 'undefined' || lifecycleCleanupBound) return;
  lifecycleCleanupBound = true;

  const purgeVolatileOnly = () => {
    clearAllVolatileClinicalDrafts();
  };
  const purgeVolatileAndProtected = (reason: string) => {
    clearAllVolatileClinicalDrafts();
    void purgeAllProtectedClinicalDrafts(reason);
  };

  window.addEventListener('minadental-user-changed', () => purgeVolatileAndProtected('user_changed'));
  window.addEventListener('minadental-branch-changed', () => purgeVolatileAndProtected('branch_changed'));
  window.addEventListener('minadental-auth-changed', (evt: Event) => {
    const detail = (evt as CustomEvent<{ status?: string }>)?.detail;
    if (!detail || detail.status !== 'authenticated') {
      purgeVolatileAndProtected('auth_changed_non_authenticated');
    }
  });
  window.addEventListener('minadental-draft-vault-purged', purgeVolatileOnly);
  window.addEventListener('pagehide', purgeVolatileOnly);
}

export function resetClinicalDraftLifecycleBindingForTests(): void {
  lifecycleCleanupBound = false;
  clearAllVolatileClinicalDrafts();
}

/**
 * GE-0028 Synchronous Double-Submit / Idempotency Guard
 * Prevents duplicate clinical/financial writes caused by rapid double-click, double-Enter,
 * or slow network retries before React state commits `submitting = true`.
 */
export interface IdempotentSubmitGuard {
  run: <R>(fn: (idempotencyKey: string) => Promise<R> | R) => Promise<{
    accepted: boolean;
    idempotencyKey: string;
    result?: R;
  }>;
  isInFlight: () => boolean;
  getCurrentKey: () => string;
  restoreKey: (existingKey: string) => void;
  rotateKey: () => string;
}

function generateSubmissionKey(prefix: string, seq: number): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${seq}_${rand}`;
}

export function createIdempotentSubmitGuard(prefix = 'sub'): IdempotentSubmitGuard {
  let inFlight = false;
  let seq = 1;
  let currentKey = generateSubmissionKey(prefix, seq);

  return {
    isInFlight: () => inFlight,
    getCurrentKey: () => currentKey,
    restoreKey: (existingKey: string) => {
      const trimmed = String(existingKey || '').trim();
      if (trimmed) {
        currentKey = trimmed;
      }
    },
    rotateKey: () => {
      seq += 1;
      currentKey = generateSubmissionKey(prefix, seq);
      return currentKey;
    },
    run: async <R,>(fn: (idempotencyKey: string) => Promise<R> | R) => {
      if (inFlight) {
        return { accepted: false, idempotencyKey: currentKey };
      }
      inFlight = true;
      const attemptKey = currentKey;
      try {
        const result = await fn(attemptKey);
        seq += 1;
        currentKey = generateSubmissionKey(prefix, seq);
        return { accepted: true, idempotencyKey: attemptKey, result };
      } finally {
        inFlight = false;
      }
    },
  };
}

/**
 * Normalizes Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9)
 * for phone numbers, national IDs, amounts, and clinical codes.
 */
export function normalizePersianDigits(input: string): string {
  return String(input ?? '')
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - PERSIAN_ZERO))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - ARABIC_ZERO));
}

export function areFormValuesEqual<T extends Record<string, unknown>>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    const valA = a[key];
    const valB = b[key];
    if (Object.is(valA, valB)) continue;
    if (
      valA &&
      valB &&
      typeof valA === 'object' &&
      typeof valB === 'object' &&
      !Array.isArray(valA) &&
      !Array.isArray(valB)
    ) {
      if (!areFormValuesEqual(valA as Record<string, unknown>, valB as Record<string, unknown>)) {
        return false;
      }
      continue;
    }
    if (Array.isArray(valA) && Array.isArray(valB)) {
      if (valA.length !== valB.length) return false;
      for (let i = 0; i < valA.length; i += 1) {
        if (!Object.is(valA[i], valB[i])) return false;
      }
      continue;
    }
    return false;
  }
  return true;
}

export type ValidationErrors<T extends Record<string, unknown>> = Partial<Record<keyof T, string>>;

export interface UseIntelligentFormOptions<T extends Record<string, unknown>> {
  initialValues: T;
  validate?: (values: T) => ValidationErrors<T>;
  onSubmit: (values: T, meta?: { idempotencyKey: string }) => Promise<void> | void;
  draftLabel?: string;
  /** Scoped in-memory volatile draft key (tenant/branch/user/patient isolated; ZERO Web Storage PHI) */
  draftMemoryKey?: ClinicalDraftKeyInput;
}

/**
 * GE-0028 Intelligent Form Engine Hook (WCAG 2.2 AA + OWASP PHI Isolation + Synchronous Idempotency)
 */
export function useIntelligentForm<T extends Record<string, unknown>>({
  initialValues,
  validate,
  onSubmit,
  draftLabel = 'فرم ثبت اطلاعات کلینیک',
  draftMemoryKey,
}: UseIntelligentFormOptions<T>) {
  const formId = useId();
  const submitGuardRef = useRef<IdempotentSubmitGuard | null>(null);
  if (!submitGuardRef.current) {
    submitGuardRef.current = createIdempotentSubmitGuard(`form_${formId.replace(/[^a-zA-Z0-9]/g, '')}`);
  }

  const scopedKeySignature = draftMemoryKey ? buildScopedClinicalDraftKey(draftMemoryKey) : '';
  const hasUserEditedRef = useRef(false);

  const [values, setValues] = useState<T>(() => {
    const restored = readVolatileClinicalDraft<T>(draftMemoryKey);
    return restored ? { ...initialValues, ...restored } : initialValues;
  });
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [submitCount, setSubmitCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [recoveredProtectedDraft, setRecoveredProtectedDraft] = useState(false);
  const [draftPersistenceError, setDraftPersistenceError] = useState<string | null>(null);

  useEffect(() => {
    bindClinicalDraftLifecycleCleanup();
  }, []);

  // Re-isolate form state deterministically whenever patient/branch/user/tenant scope changes
  const prevScopeSigRef = useRef(scopedKeySignature);
  useEffect(() => {
    if (prevScopeSigRef.current !== scopedKeySignature) {
      prevScopeSigRef.current = scopedKeySignature;
      hasUserEditedRef.current = false;
      setRecoveredProtectedDraft(false);
      setDraftPersistenceError(null);
      const restored = readVolatileClinicalDraft<T>(draftMemoryKey);
      setValues(restored ? { ...initialValues, ...restored } : initialValues);
      setTouched({});
      setSubmitCount(0);
      setServerError(null);
      submitGuardRef.current?.rotateKey();
    }
  }, [draftMemoryKey, initialValues, scopedKeySignature]);

  // Async AES-GCM encrypted IndexedDB recovery on mount/scope switch when RAM store is cold (reload/crash)
  useEffect(() => {
    if (!draftMemoryKey || readVolatileClinicalDraft<T>(draftMemoryKey)) return;
    let cancelled = false;
    void loadProtectedClinicalDraft<T>(draftMemoryKey).then((loaded) => {
      if (cancelled || !loaded || hasUserEditedRef.current) return;
      setValues({ ...initialValues, ...loaded.values });
      if (loaded.clientRequestId) {
        submitGuardRef.current?.restoreKey(loaded.clientRequestId);
      }
      setRecoveredProtectedDraft(true);
    });
    return () => {
      cancelled = true;
    };
  }, [draftMemoryKey, initialValues, scopedKeySignature]);

  const isDirty = useMemo(
    () => !areFormValuesEqual(values, initialValues),
    [values, initialValues]
  );

  useEffect(() => {
    if (!draftMemoryKey) return;
    if (isDirty) {
      let cancelled = false;
      writeVolatileClinicalDraft(draftMemoryKey, values);
      const timer = setTimeout(() => {
        void saveProtectedClinicalDraft(draftMemoryKey, values, {
          clientRequestId: submitGuardRef.current?.getCurrentKey(),
        }).then((ok) => {
          if (cancelled) return;
          if (!ok) {
            const err = getLastDraftVaultError();
            if (err && err.code !== 'PURGED_DURING_WRITE') {
              setDraftPersistenceError(
                err.message ||
                  'ذخیره پایدار پیش‌نویس در IndexedDB انجام نشد؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
              );
            }
          } else {
            setDraftPersistenceError(null);
          }
        });
      }, 160);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
    setDraftPersistenceError(null);
    clearVolatileClinicalDraft(draftMemoryKey);
    void clearProtectedClinicalDraft(draftMemoryKey);
    return undefined;
  }, [draftMemoryKey, isDirty, values]);

  // Warn before tab reload/close when unsaved clinical draft or in-flight submit exists
  useEffect(() => {
    if (typeof window === 'undefined' || (!isDirty && !submitting)) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isDirty, submitting]);

  useUpdateSafePointGuard(`intelligent_form_${formId}`, isDirty || submitting, draftLabel);

  const errors = useMemo<ValidationErrors<T>>(
    () => (validate ? validate(values) : {}),
    [validate, values]
  );

  const visibleErrors = useMemo<ValidationErrors<T>>(() => {
    const out: ValidationErrors<T> = {};
    for (const key of Object.keys(errors) as Array<keyof T>) {
      if (submitCount > 0 || touched[key]) {
        out[key] = errors[key];
      }
    }
    return out;
  }, [errors, submitCount, touched]);

  const setField = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    hasUserEditedRef.current = true;
    setValues((prev) => ({ ...prev, [key]: value }));
    setTouched((prev) => ({ ...prev, [key]: true }));
    setServerError(null);
  }, []);

  const getFieldProps = useCallback(
    <K extends keyof T>(key: K) => {
      const hasError = Boolean(visibleErrors[key]);
      const id = `${formId}_${String(key)}`;
      return {
        id,
        name: String(key),
        'aria-invalid': hasError || undefined,
      };
    },
    [formId, visibleErrors]
  );

  const reset = useCallback(
    (nextValues?: T) => {
      hasUserEditedRef.current = false;
      setRecoveredProtectedDraft(false);
      setDraftPersistenceError(null);
      setValues(nextValues ?? initialValues);
      setTouched({});
      setSubmitCount(0);
      setServerError(null);
      clearVolatileClinicalDraft(draftMemoryKey);
      void clearProtectedClinicalDraft(draftMemoryKey);
      submitGuardRef.current?.rotateKey();
    },
    [draftMemoryKey, initialValues]
  );

  const handleSubmit = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      const guard = submitGuardRef.current;
      if (!guard || guard.isInFlight()) {
        return false;
      }

      setSubmitCount((c) => c + 1);
      setServerError(null);

      const nextErrors = validate ? validate(values) : {};
      const errorKeys = Object.keys(nextErrors);
      if (errorKeys.length > 0) {
        const formEl = (e?.currentTarget as HTMLFormElement | null) ?? null;
        const focusFirstInvalid = () => {
          if (!formEl) return;
          const firstInvalid =
            formEl.querySelector<HTMLElement>('[aria-invalid="true"]') ??
            formEl.querySelector<HTMLElement>(`[name="${errorKeys[0]}"]`) ??
            formEl.querySelector<HTMLElement>('[role="alert"]');
          firstInvalid?.focus({ preventScroll: false });
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(focusFirstInvalid);
        } else {
          focusFirstInvalid();
        }
        return false;
      }

      setSubmitting(true);
      try {
        const exec = await guard.run(async (idempotencyKey) => {
          await onSubmit(values, { idempotencyKey });
        });
        if (!exec.accepted) return false;
        setRecoveredProtectedDraft(false);
        setDraftPersistenceError(null);
        clearVolatileClinicalDraft(draftMemoryKey);
        void clearProtectedClinicalDraft(draftMemoryKey);
        return true;
      } catch (err) {
        // Safe recovery: preserve all user-entered clinical values on failure (NEVER wipe)
        setServerError(err instanceof Error ? err.message : 'ثبت اطلاعات با خطا مواجه شد.');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [draftMemoryKey, onSubmit, validate, values]
  );

  return {
    values,
    errors: visibleErrors,
    allErrors: errors,
    isDirty,
    submitting,
    serverError,
    recoveredProtectedDraft,
    draftPersistenceError,
    submissionKey: submitGuardRef.current.getCurrentKey(),
    setField,
    getFieldProps,
    reset,
    handleSubmit,
  };
}

export interface IntelligentFormProps {
  onSubmit: (e: FormEvent) => void;
  isDirty?: boolean;
  submitting?: boolean;
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  errorSummary?: string | null;
  accentColor?: string;
  children: ReactNode;
  testId?: string;
}

/**
 * Keyboard-aware, RTL-safe Intelligent Form Shell with 48px sticky footer actions,
 * `aria-busy` double-submit lock, and WCAG 2.2 AA accessible focusable error summary.
 */
export function IntelligentForm({
  onSubmit,
  isDirty = false,
  submitting = false,
  submitLabel = 'ذخیره اطلاعات',
  cancelLabel = 'انصراف',
  onCancel,
  errorSummary,
  accentColor = 'var(--md-primary)',
  children,
  testId,
}: IntelligentFormProps) {
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-busy={submitting || undefined}
      data-testid={testId || 'intelligent_form_engine'}
      data-unsaved-draft={isDirty ? 'true' : undefined}
      className="flex flex-col gap-[var(--md-density-section-gap,0.75rem)]"
    >
      {errorSummary && (
        <div
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="rounded-[var(--radius-card)] bg-[var(--md-critical-bg)] border border-[var(--md-critical-border)] px-3.5 py-2.5 text-xs font-bold text-[var(--md-critical)] flex items-center gap-2"
        >
          <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
          <span>{errorSummary}</span>
        </div>
      )}

      <div className="space-y-[var(--md-density-row-gap,0.625rem)]">{children}</div>

      <div
        className="sticky bottom-0 z-10 -mx-1 px-1 pt-2 bg-gradient-to-t from-[var(--md-bg)] via-[var(--md-bg)]/95 to-transparent flex items-center gap-2"
        style={{ paddingBottom: 'calc(0.5rem + var(--keyboard-inset-bottom, 0px))' }}
      >
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-4 rounded-[var(--radius-btn)] bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-[var(--md-ink)] text-xs font-extrabold active:scale-95 transition-transform"
          >
            {cancelLabel}
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          aria-disabled={submitting || undefined}
          className="flex-1 min-h-[var(--md-touch-min)] px-4 rounded-[var(--radius-btn)] text-white text-xs font-black inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform disabled:opacity-65"
          style={{ background: accentColor }}
        >
          {submitting ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={16} aria-hidden="true" />
          )}
          <span>{submitting ? 'در حال ثبت...' : submitLabel}</span>
        </button>
      </div>
    </form>
  );
}
