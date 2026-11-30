/**
 * GE-0036B — MINADENTAL NEXT COMPONENT LAB & PR18 MASCOT SHOWCASE
 *
 * Isolated synthetic visual verification lab demonstrating:
 * - All 7 canonical PR18 emotional mascot moods (happy, concerned, sad, celebrating, thinking, offline, neutral)
 * - Independent articulated eyes, eyebrows, mouth, left/right arms, blinking, waving, teardrops, and celebration confetti
 * - 8 Compact Favorite Modules (4+4 RTL horizontal pager on mobile + multi-column desktop Bento grid)
 * - Design System 3.0 semantic contrast tokens (--md-on-primary, --md-on-critical), Light/Dark/High-Contrast/200% text scaling
 * - 100% synthetic data only (ZERO patient PHI, ZERO live database mutation)
 */

import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Layers,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Type,
  X,
} from 'lucide-react';
import { MascotTooth, type MascotMood } from '@/components/ui/MascotTooth';
import { QBankTile } from '@/components/ui/QBankTile';
import { getModuleToken } from '@/design-system/tokens';
import { ModuleDuotoneIcon } from '@/design-system/icons/DentalDuotoneIcons';
import { SECTIONS, type SectionId } from '@/lib/sections';
import { CANONICAL_MASCOT_MOODS, MINA_INTELLIGENCE_FOUNDATION } from '../intelligence/minaIntelligenceContracts';

const MASCOT_MOOD_SPEC: Record<
  string,
  {
    titleFa: string;
    triggerFa: string;
    rigDetailFa: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  neutral: {
    titleFa: 'خنثی / پیش‌فرض (Neutral)',
    triggerFa: 'پیش‌فرض تا زمان احراز هویت و آماده شدن تأییدشده داده‌ها',
    rigDetailFa: 'ابرو و دهان متعادل، نگاه مستقیم، تنفس آرام دندان مرواریدی',
    badgeBg: 'bg-teal-100 dark:bg-teal-950/60',
    badgeText: 'text-teal-800 dark:text-teal-300',
  },
  happy: {
    titleFa: 'شاد و آماده (Happy)',
    triggerFa: 'همه کارهای تأییدشده کلینیک منظم است',
    rigDetailFa: 'لبخند گرم، چشمک طبیعی، درخشش مینای مرواریدی (بدون دست/پا)',
    badgeBg: 'bg-emerald-100 dark:bg-emerald-950/60',
    badgeText: 'text-emerald-800 dark:text-emerald-300',
  },
  concerned: {
    titleFa: 'پیگیر و هوشیار (Concerned)',
    triggerFa: 'یادآوری یا پیگیری پیش‌رو در صف وجود دارد',
    rigDetailFa: 'ابروهای متمرکز، نگاه دقیق و هوشیار، دهان متمرکز',
    badgeBg: 'bg-amber-100 dark:bg-amber-950/60',
    badgeText: 'text-amber-800 dark:text-amber-300',
  },
  sad: {
    titleFa: 'نیازمند رسیدگی فوری (Sad / Urgent)',
    triggerFa: 'مورد معوق یا چک/نوبت بحرانی ثبت شده است',
    rigDetailFa: 'قطره اشک کریستالی متحرک (Teardrop)، نگاه پایین، ابروی خمیده',
    badgeBg: 'bg-rose-100 dark:bg-rose-950/60',
    badgeText: 'text-rose-800 dark:text-rose-300',
  },
  thinking: {
    titleFa: 'در حال پردازش (Thinking)',
    triggerFa: 'جستجوی سراسری یا همگام‌سازی ابری فعال است',
    rigDetailFa: 'جهت نگاه بالا-راست، ابروی متفکر، مدار پردازش نوری',
    badgeBg: 'bg-sky-100 dark:bg-sky-950/60',
    badgeText: 'text-sky-800 dark:text-sky-300',
  },
  celebrating: {
    titleFa: 'جشن تکمیل کار (Celebrating)',
    triggerFa: 'تکمیل موفق کار بدون موارد معوق',
    rigDetailFa: 'ستاره درخشان چشم‌ها، لبخند جشن و ذرات نورانی (Confetti)',
    badgeBg: 'bg-purple-100 dark:bg-purple-950/60',
    badgeText: 'text-purple-800 dark:text-purple-300',
  },
  offline: {
    titleFa: 'حالت آفلاین امن (Offline)',
    triggerFa: 'قطع اینترنت؛ صف آفلاین و رمزنگاری فعال است',
    rigDetailFa: 'چشمان بسته آرام، نماد خواب zZ، مینای نقره‌ای',
    badgeBg: 'bg-slate-200 dark:bg-slate-800',
    badgeText: 'text-slate-800 dark:text-slate-300',
  },
};

const SYNTHETIC_FAVORITE_IDS: SectionId[] = [
  'appointments',
  'patients',
  'treatments',
  'finance',
  'reminders',
  'lab',
  'implants',
  'inventory',
];

const SYNTHETIC_BADGES: Record<string, string> = {
  appointments: '۱۲ نوبت',
  patients: '۱۴۸ پرونده',
  treatments: '۹ طرح',
  finance: 'تراز مثبت',
  reminders: '۴ فعال',
  lab: '۳ سفارش',
  implants: '۶ جراحی',
  inventory: 'آماده',
};

export interface MinaDentalNextLabProps {
  open?: boolean;
  onClose?: () => void;
  isDark?: boolean;
  onToggleDark?: () => void;
  is200Scale?: boolean;
  onToggle200Scale?: () => void;
}

export function MinaDentalNextComponentLab({
  open = true,
  onClose,
  isDark,
  onToggleDark,
  is200Scale,
  onToggle200Scale,
}: MinaDentalNextLabProps) {
  const [selectedMood, setSelectedMood] = useState<MascotMood>('neutral');
  const [previewMobilePage, setPreviewMobilePage] = useState<0 | 1>(0);
  const [localDark, setLocalDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [local200Scale, setLocal200Scale] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.getAttribute('data-text-scale') === '200' : false
  );

  if (!open) return null;

  const effectiveDark = isDark ?? localDark;
  const effective200Scale = is200Scale ?? local200Scale;

  const handleToggleDark = () => {
    if (onToggleDark) {
      onToggleDark();
      return;
    }
    const next = !effectiveDark;
    setLocalDark(next);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next);
      document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
    }
  };

  const handleToggle200Scale = () => {
    if (onToggle200Scale) {
      onToggle200Scale();
      return;
    }
    const next = !effective200Scale;
    setLocal200Scale(next);
    if (typeof document !== 'undefined') {
      document.documentElement.style.fontSize = next ? '200%' : '';
      document.documentElement.setAttribute('data-text-scale', next ? '200' : '100');
    }
  };

  const page1Ids = SYNTHETIC_FAVORITE_IDS.slice(0, 4);
  const page2Ids = SYNTHETIC_FAVORITE_IDS.slice(4, 8);
  const activeMobileIds = previewMobilePage === 0 ? page1Ids : page2Ids;

  return (
    <section
      dir="rtl"
      aria-label="آزمایشگاه طراحی مینادنتال نکست (GE-0036B)"
      data-testid="minadental_next_component_lab"
      data-synthetic-only="true"
      className="rounded-[24px] border-2 border-[var(--md-border)] bg-[var(--md-surface)] text-[var(--md-text)] p-3.5 sm:p-5 shadow-xl space-y-4 animate-fade-in-up"
    >
      {/* Top Banner: Identity & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[var(--md-border)]">
        <div className="flex items-center gap-3 min-w-0">
          <MascotTooth mood={selectedMood} size={52} interactive />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[var(--md-primary)] text-[var(--md-on-primary)]">
                GE-0036B • MinaDental Next
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                <ShieldCheck size={12} aria-hidden="true" />
                <span>داده آزمایشی ایزوله (Synthetic Only)</span>
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-black text-[var(--md-text)] mt-1">
              معماری نمایشی ایزوله، دندان زنده مینا (۷ حالت عاطفی بدون دست و پا) و چیدمان ۴+۴ خدمات برگزیده
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="next_lab_toggle_theme_btn"
            onClick={handleToggleDark}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            {effectiveDark ? <Sun size={15} /> : <Moon size={15} />}
            <span>{effectiveDark ? 'تم روشن' : 'تم تاریک'}</span>
          </button>
          <button
            type="button"
            data-testid="next_lab_toggle_scale_btn"
            onClick={handleToggle200Scale}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3 py-2 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Type size={15} />
            <span>{effective200Scale ? 'مقیاس ۱۰۰٪' : 'بزرگ‌نمایی ۲۰۰٪'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              data-testid="next_lab_close_btn"
              onClick={onClose}
              aria-label="بستن پیش‌نمایش مینادنتال نکست"
              className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] w-12 h-12 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] inline-flex items-center justify-center"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Section 1: All 7 Canonical Limbless Living Tooth Moods */}
      <div className="space-y-2.5" data-testid="next_lab_mascot_gallery">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-xs sm:text-sm font-black text-[var(--md-text)] flex items-center gap-1.5">
            <Sparkles size={15} className="text-[var(--md-primary)]" />
            <span>۱. گالری ۷ حالت عاطفی دندان زنده مینا (بدون دست و پا — چشم، ابرو، اشک، درخشش و تنفس مستقل)</span>
          </h3>
          <span className="text-[11px] font-bold text-[var(--md-secondary)]">
            روی هر حالت بزنید تا پیش‌نمایش زنده تغییر کند
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {CANONICAL_MASCOT_MOODS.map((mood) => {
            const spec = MASCOT_MOOD_SPEC[mood] ?? MASCOT_MOOD_SPEC.happy;
            const active = selectedMood === mood;
            return (
              <button
                key={mood}
                type="button"
                data-testid={`next_lab_mascot_card_${mood}`}
                onClick={() => setSelectedMood(mood)}
                className={`min-h-[128px] p-2.5 rounded-2xl border text-right flex flex-col items-center justify-between gap-1.5 transition-all ${
                  active
                    ? 'border-2 border-[var(--md-primary)] bg-[var(--md-surface-subtle)] shadow-md scale-[1.01]'
                    : 'border-[var(--md-border)] bg-[var(--md-surface)] hover:bg-[var(--md-surface-subtle)]'
                }`}
              >
                <MascotTooth mood={mood} size={52} interactive={false} />
                <div className="w-full text-center space-y-0.5">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-black ${spec.badgeBg} ${spec.badgeText}`}>
                    {spec.titleFa}
                  </span>
                  <p className="text-[11px] text-[var(--md-secondary)] leading-snug line-clamp-2">
                    {spec.rigDetailFa}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: 8 Compact Favorite Modules (4+4 Mobile Row Preview & Multi-Col Desktop Grid) */}
      <div className="space-y-2.5 pt-2 border-t border-[var(--md-border)]" data-testid="next_lab_favorites_showcase">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-xs sm:text-sm font-black text-[var(--md-text)] flex items-center gap-1.5">
            <Layers size={15} className="text-[var(--md-primary)]" />
            <span>۲. نمایش ۸ ماژول منتخب به شکل ۴+۴ (۴ کارت فشرده در یک ردیف موبایل با پیمایش RTL)</span>
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="next_lab_fav_page_1_btn"
              onClick={() => setPreviewMobilePage(0)}
              className={`min-h-[var(--md-touch-min,48px)] px-3 py-1.5 rounded-xl text-xs font-extrabold border ${
                previewMobilePage === 0
                  ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)] border-[var(--md-primary)]'
                  : 'bg-[var(--md-surface-subtle)] text-[var(--md-text)] border-[var(--md-border)]'
              }`}
            >
              صفحه ۱ (۴ خدمت اول)
            </button>
            <button
              type="button"
              data-testid="next_lab_fav_page_2_btn"
              onClick={() => setPreviewMobilePage(1)}
              className={`min-h-[var(--md-touch-min,48px)] px-3 py-1.5 rounded-xl text-xs font-extrabold border ${
                previewMobilePage === 1
                  ? 'bg-[var(--md-primary)] text-[var(--md-on-primary)] border-[var(--md-primary)]'
                  : 'bg-[var(--md-surface-subtle)] text-[var(--md-text)] border-[var(--md-border)]'
              }`}
            >
              صفحه ۲ (۴ خدمت دوم)
            </button>
          </div>
        </div>

        <div
          data-testid="next_lab_4plus4_row"
          className="favorites-page-grid favorites-mobile-page-grid grid grid-cols-4 gap-2"
        >
          {activeMobileIds.map((id) => {
            const sec = SECTIONS.find((s) => s.id === id);
            if (!sec) return null;
            const tok = getModuleToken(id);
            return (
              <QBankTile
                key={id}
                compact
                color={tok.primary}
                darkColor={tok.primaryDark}
                surfaceBg={tok.surfaceTintStart}
                surfaceBgEnd={tok.surfaceTintEnd}
                borderColor={tok.surfaceBorder}
                label={sec.label}
                value={SYNTHETIC_BADGES[id] || 'فعال'}
                testId={`next_lab_tile_${id}`}
                icon={
                  <ModuleDuotoneIcon
                    id={id}
                    size={26}
                    primaryColor="#142E43"
                    secondaryColor={tok.primary}
                  />
                }
                onClick={() => undefined}
              />
            );
          })}
        </div>
      </div>

      {/* Section 3: N0 Security & Intelligence Foundation Status Strip */}
      <div
        data-testid="next_lab_security_intelligence_strip"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--md-border)]"
      >
        <div className="p-2.5 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] flex items-center gap-2">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <div className="text-xs">
            <p className="font-black text-[var(--md-text)]">امنیت WebView و بکاپ (NEXT-001..010)</p>
            <p className="text-[11px] text-[var(--md-secondary)]">
              allowFileAccess=false • Cleartext Loopback Only • فیلتر PHI اعلان
            </p>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] flex items-center gap-2">
          <Eye size={16} className="text-sky-600 shrink-0" />
          <div className="text-xs">
            <p className="font-black text-[var(--md-text)]">صداقت وضعیت مالی (GE36-013)</p>
            <p className="text-[11px] text-[var(--md-secondary)]">
              نمونه ناقص: «{MINA_INTELLIGENCE_FOUNDATION.evaluateFinancialReadiness({
                patientId: 'syn-1',
                patientsReady: true,
                treatmentsReady: false,
                paymentsReady: true,
                hasFinancialActivity: false,
                netDebtToman: 0,
              }).statusLabelFa}»
            </p>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-[var(--md-surface-subtle)] border border-[var(--md-border)] flex items-center gap-2">
          <ShieldCheck size={16} className="text-teal-600 shrink-0" />
          <div className="text-xs">
            <p className="font-black text-[var(--md-text)]">حفاظت موتور اصلی و Build 401</p>
            <p className="text-[11px] text-[var(--md-secondary)]">
              هوش مصنوعی بالینی خودمختار: غیرفعال • بدون تغییر دیتابیس
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
