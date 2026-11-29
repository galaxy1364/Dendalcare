import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { playTactileFeedback } from '@/lib/hapticsAudio';

/* Iranian National Code Validator */
export function isValidIranianNationalId(id: string): boolean {
  if (!/^\d{10}$/.test(id)) return false;
  if (/^(\d)\1{9}$/.test(id)) return false; // all identical digits
  const check = parseInt(id[9], 10);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(id[i], 10) * (10 - i);
  }
  const rem = sum % 11;
  return (rem < 2 && check === rem) || (rem >= 2 && check === 11 - rem);
}

type FieldProps = {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
};

/**
 * GE-0026 WCAG 2.2 AA Accessible Form Field Wrapper
 * - Deterministically binds <label htmlFor> to the child input id (works for Input, Select, Textarea & CurrencyInput)
 * - Wires aria-invalid, aria-required and aria-describedby to error/hint messages
 * - Announces errors via role="alert" using centralized semantic color tokens
 */
export function Field({ label, htmlFor, required, error, hint, children }: FieldProps) {
  const generatedId = useId();
  const childId =
    isValidElement<{ id?: string }>(children) && typeof children.props.id === 'string'
      ? children.props.id
      : undefined;
  const fieldId = htmlFor || childId || `field_${generatedId}`;
  const errorId = `${fieldId}_error`;
  const hintId = `${fieldId}_hint`;
  const describedBy = [error ? errorId : null, !error && hint ? hintId : null]
    .filter(Boolean)
    .join(' ');

  const enhancedChild = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: fieldId,
        ...(error
          ? { 'aria-invalid': true, 'aria-errormessage': errorId }
          : { 'aria-invalid': undefined, 'aria-errormessage': undefined }),
        ...(describedBy
          ? {
              'aria-describedby': children.props['aria-describedby']
                ? `${String(children.props['aria-describedby'])} ${describedBy}`
                : describedBy,
            }
          : {}),
        ...(required ? { required: true, 'aria-required': true } : {}),
      })
    : children;

  return (
    <div className="ios27-form-field flex flex-col gap-1.5">
      <div className="flex justify-between items-center gap-2 px-1">
        <label
          htmlFor={fieldId}
          className="text-xs font-extrabold text-[var(--md-ink)] tracking-tight"
        >
          {label}
          {required && (
            <span className="text-[var(--md-critical)] mr-1" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {error ? (
          <span
            id={errorId}
            role="alert"
            aria-live="polite"
            className="text-xs font-bold text-[var(--md-critical)] animate-fade-in"
          >
            {error}
          </span>
        ) : hint ? (
          <span
            id={hintId}
            className="text-xs font-medium text-[var(--md-ink-secondary)]"
          >
            {hint}
          </span>
        ) : null}
      </div>
      {enhancedChild}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement>;
export function Input(props: InputProps) {
  return (
    <input
      {...props}
      className={`ios27-input w-full min-h-[var(--md-touch-min)] px-3.5 py-2.5 rounded-[var(--radius-btn)] bg-[var(--md-surface)] dark:bg-[#11202E] border border-[var(--md-border)] text-[var(--md-ink)] placeholder:text-[var(--md-ink-secondary)] text-sm font-medium shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all focus:border-[var(--md-primary)] focus:ring-4 focus:ring-[var(--md-primary)]/15 aria-[invalid=true]:border-[var(--md-critical)] ${props.className ?? ''}`}
      style={{ transition: 'all var(--md-motion-base) var(--ease-out)', ...(props.style ?? {}) }}
    />
  );
}

type CurrencyInputProps = Omit<InputProps, 'onChange'> & {
  value: number | string;
  onChange: (val: number) => void;
  currencyLabel?: string;
};

export function CurrencyInput({ value, onChange, currencyLabel = 'تومان', ...props }: CurrencyInputProps) {
  const numericVal = typeof value === 'number' ? value : parseInt(String(value).replace(/\D/g, '') || '0', 10);
  const formatted = numericVal > 0 ? numericVal.toLocaleString('fa-IR') : '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^\d۰-۹٠-٩]/g, '');
    const eng = raw
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
    const num = parseInt(eng || '0', 10);
    onChange(num);
  };

  return (
    <div className="relative">
      <Input
        {...props}
        type="text"
        inputMode="numeric"
        dir="ltr"
        className={`text-left font-black pl-16 ${props.className ?? ''}`}
        value={formatted}
        onChange={handleChange}
        placeholder={props.placeholder ?? '۰'}
      />
      <span
        aria-hidden="true"
        className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-[var(--md-ink)] bg-[var(--md-surface-subtle)] px-1.5 py-0.5 rounded-lg pointer-events-none"
      >
        {currencyLabel}
      </span>
    </div>
  );
}

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;
export function Textarea(props: TextareaProps) {
  return (
    <textarea
      {...props}
      className={`ios27-input w-full min-h-[88px] px-3.5 py-2.5 rounded-[var(--radius-btn)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-ink)] placeholder:text-[var(--md-ink-secondary)] text-sm font-medium shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all focus:border-[var(--md-primary)] focus:ring-4 focus:ring-[var(--md-primary)]/15 aria-[invalid=true]:border-[var(--md-critical)] resize-none ${props.className ?? ''}`}
      style={{ transition: 'all var(--md-motion-base) var(--ease-out)', ...(props.style ?? {}) }}
    />
  );
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] };
export function Select({ options, onChange, ...props }: SelectProps) {
  return (
    <div className="relative">
      <select
        {...props}
        onChange={(e) => {
          playTactileFeedback('soft');
          onChange?.(e);
        }}
        className={`ios27-select w-full min-h-[var(--md-touch-min)] px-3.5 py-2.5 pl-9 rounded-[var(--radius-btn)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-ink)] text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all focus:border-[var(--md-primary)] focus:ring-4 focus:ring-[var(--md-primary)]/15 aria-[invalid=true]:border-[var(--md-critical)] appearance-none cursor-pointer ${props.className ?? ''}`}
        style={{ transition: 'all var(--md-motion-base) var(--ease-out)', ...(props.style ?? {}) }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--md-ink-secondary)]"
      />
    </div>
  );
}

type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type' | 'color'> & {
  children: ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  color?: string;
  className?: string;
  disabled?: boolean;
  icon?: ReactNode;
};

export function Button({ children, onClick, type = 'button', variant = 'primary', color, className = '', disabled, icon, ...rest }: ButtonProps) {
  const base = 'ios27-button min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] flex items-center justify-center gap-2 py-3 px-4 rounded-[var(--radius-btn)] font-extrabold text-sm transition-all haptic active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';
  const styles: Record<string, string> = {
    primary: color
      ? 'text-white'
      : 'bg-[var(--md-primary)] text-[var(--md-on-primary,#FFFFFF)] hover:bg-[var(--md-primary-hover)]',
    secondary: 'bg-[var(--md-surface-subtle)] text-[var(--md-ink)] border border-[var(--md-border)] hover:bg-[var(--md-surface-hover)]',
    danger: 'bg-[var(--md-critical)] text-[var(--md-on-critical,#FFFFFF)] hover:opacity-90',
    ghost: 'bg-transparent text-[var(--md-ink)] hover:bg-[var(--md-surface-subtle)]',
  };
  return (
    <button
      {...rest}
      type={type}
      onClick={(e) => {
        if (!disabled) playTactileFeedback(variant === 'danger' ? 'warning' : 'tap');
        onClick?.(e);
      }}
      disabled={disabled}
      className={`${base} ${styles[variant]} ${className}`}
      style={
        variant === 'primary' && color
          ? { background: color, ...(rest.style ?? {}) }
          : rest.style
      }
    >
      {icon}
      {children}
    </button>
  );
}

type BadgeProps = {
  children: ReactNode;
  color?: string;
  bg?: string;
};

export function Badge({ children, color, bg }: BadgeProps) {
  return (
    <span
      className={`badge ${!color && !bg ? 'text-[var(--md-ink)] bg-[var(--md-surface-subtle)] border border-[var(--md-border)]' : ''}`}
      style={color || bg ? { color, background: bg } : undefined}
    >
      {children}
    </span>
  );
}

type EmptyStateProps = {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  color?: string;
};

export function EmptyState({ icon, title, subtitle, color = '#087C76' }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center animate-fade-in">
      <div
        aria-hidden="true"
        className="w-[72px] h-[72px] rounded-3xl flex items-center justify-center mb-4 animate-float"
        style={{
          background: `${color}14`,
          color,
          boxShadow: `0 8px 24px ${color}12`,
        }}
      >
        {icon}
      </div>
      <h3 className="text-base font-bold text-[var(--md-ink)] mb-1">{title}</h3>
      {subtitle && <p className="text-sm text-[var(--md-ink-secondary)]">{subtitle}</p>}
    </div>
  );
}

type LoadingProps = { color?: string };
export function Loading({ color = '#087C76' }: LoadingProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center py-20"
    >
      <div
        aria-hidden="true"
        className="w-12 h-12 rounded-full border-[3px] border-transparent animate-spin-slow"
        style={{
          borderTopColor: color,
          borderRightColor: color,
          borderBottomColor: `${color}25`,
          borderLeftColor: `${color}25`,
        }}
      />
      <p className="text-xs text-[var(--md-ink-secondary)] mt-3 font-semibold">در حال بارگذاری...</p>
    </div>
  );
}
