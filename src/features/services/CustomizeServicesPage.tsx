import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SECTIONS, type SectionId } from '@/lib/sections';
import {
  DEFAULT_SELECTED_HOME_SERVICES,
  loadSelectedHomeServices,
  MAX_SELECTED_HOME_SERVICES,
  moveSelectedHomeServiceByStep,
  reorderSelectedHomeServices,
  saveSelectedHomeServices,
  SELECTABLE_HOME_SERVICES,
} from '@/lib/navigationStack';
import { getModuleToken } from '@/design-system/tokens';
import { ModuleDuotoneIcon } from '@/design-system/icons/DentalDuotoneIcons';
import { PlatformHapticAdapter } from '@/platform/haptics';
import { canAccessRoute } from '@/services/permissions/accessControl';
import { useClinicShell } from '@/app/AppProviders';
import { useNavigation } from '@/navigation/NavigationStack';

/**
 * GE-0035 UX-001 / UX-003 / UX-009 — Dedicated Full-Screen Home Services Customizer (`customize_services`)
 * - Select up to 8 favorite clinic modules for Home (4 per page on mobile, all 8 visible on tablet/desktop)
 * - Accessible non-drag reordering (Move Earlier / Move Later / Remove buttons, all >= 48x48 CSS px)
 *   alongside Drag & Drop so reordering NEVER depends on drag-only interaction
 */
export function CustomizeServicesPage() {
  const { effectiveRole } = useClinicShell();
  const { goBack } = useNavigation();
  const [selectedServices, setSelectedServices] = useState<SectionId[]>(() =>
    loadSelectedHomeServices()
  );
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const authorizedSelectable = useMemo(
    () =>
      SELECTABLE_HOME_SERVICES.filter((id) => canAccessRoute(effectiveRole, id)).map((id) => {
        const sec = SECTIONS.find((s) => s.id === id);
        return { id, label: sec?.label || id };
      }),
    [effectiveRole]
  );

  const toggleService = (id: SectionId) => {
    PlatformHapticAdapter.selection();
    setSelectedServices((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return saveSelectedHomeServices(prev.filter((item) => item !== id));
      }
      if (prev.length >= MAX_SELECTED_HOME_SERVICES) {
        return saveSelectedHomeServices([...prev.slice(0, MAX_SELECTED_HOME_SERVICES - 1), id]);
      }
      return saveSelectedHomeServices([...prev, id]);
    });
  };

  const handleDrop = (targetIdx: number) => {
    if (draggingIdx === null || draggingIdx === targetIdx) {
      setDraggingIdx(null);
      return;
    }
    setSelectedServices((prev) =>
      saveSelectedHomeServices(reorderSelectedHomeServices(prev, draggingIdx, targetIdx))
    );
    setDraggingIdx(null);
    PlatformHapticAdapter.selection();
  };

  const handleStepReorder = (idx: number, delta: -1 | 1) => {
    setSelectedServices((prev) =>
      saveSelectedHomeServices(moveSelectedHomeServiceByStep(prev, idx, delta))
    );
    PlatformHapticAdapter.selection();
  };

  const handleResetDefaults = () => {
    const allowedDefaults = DEFAULT_SELECTED_HOME_SERVICES.filter((id) =>
      canAccessRoute(effectiveRole, id)
    );
    setSelectedServices(
      saveSelectedHomeServices(
        allowedDefaults.length > 0 ? allowedDefaults : [...DEFAULT_SELECTED_HOME_SERVICES]
      )
    );
    PlatformHapticAdapter.selection();
  };

  return (
    <div className="space-y-3.5 pb-6 animate-fade-in-up" data-testid="customize_services_page">
      {/* Header & Save Action (>=48px targets) */}
      <div className="rounded-[var(--radius-card,20px)] bg-[var(--md-surface)] border border-[var(--md-border)] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles size={16} className="text-[var(--md-primary)]" aria-hidden="true" />
            <h2 className="text-sm font-black text-[var(--md-text)]">
              سفارشی‌سازی چیدمان خانه
            </h2>
          </div>
          <p className="text-xs font-semibold text-[var(--md-secondary)] mt-1">
            تا {MAX_SELECTED_HOME_SERVICES.toLocaleString('fa-IR')} خدمت برگزیده انتخاب کنید و با دکمه‌های بالا/پایین یا کشیدن مرتب کنید.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="customize_services_reset_btn"
            onClick={handleResetDefaults}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3.5 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-[var(--md-text)] text-xs font-extrabold inline-flex items-center gap-1.5 active:scale-95 transition-transform"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>پیش‌فرض ۸تایی</span>
          </button>

          <button
            type="button"
            data-testid="customize_services_save_btn"
            onClick={() => {
              PlatformHapticAdapter.success();
              goBack();
            }}
            className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-4 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-primary)] text-[var(--md-on-primary,#FFFFFF)] text-xs font-black shadow-sm active:scale-95 transition-transform"
          >
            ذخیره و بازگشت
          </button>
        </div>
      </div>

      {/* Selected Services Order Manager (Accessible Non-Drag Buttons + Drag & Drop) */}
      <div
        data-testid="services_home_customizer"
        className="rounded-[var(--radius-card,20px)] bg-[var(--md-surface)] border border-[var(--md-border)] p-4 shadow-sm space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-[var(--md-text)]">
            ترتیب نمایش در صفحه خانه (صفحه ۱: موارد ۱ تا ۴ • صفحه ۲: موارد ۵ تا ۸)
          </p>
          <span
            data-testid="customizer_selected_counter"
            className="text-xs font-black text-[var(--md-primary)] tabular-nums shrink-0"
          >
            {selectedServices.length.toLocaleString('fa-IR')} از {MAX_SELECTED_HOME_SERVICES.toLocaleString('fa-IR')}
          </span>
        </div>

        <ol className="space-y-2" aria-label="فهرست مرتب‌سازی خدمات برگزیده">
          {selectedServices.map((id, idx) => {
            const sec = SECTIONS.find((s) => s.id === id);
            const tok = getModuleToken(id);
            const pageNum = idx < 4 ? 1 : 2;
            return (
              <li
                key={`sel-${id}`}
                data-testid={`customizer_order_row_${id}`}
                draggable
                onDragStart={() => {
                  setDraggingIdx(idx);
                  PlatformHapticAdapter.selection();
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(idx);
                }}
                onDragEnd={() => setDraggingIdx(null)}
                className={`rounded-[16px] px-2.5 py-2 border flex items-center justify-between gap-2 transition-opacity ${
                  draggingIdx === idx ? 'opacity-50' : 'opacity-100'
                } bg-[var(--md-surface-subtle)] border-[var(--md-border)]`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <GripVertical
                    size={16}
                    className="text-[var(--md-secondary)] shrink-0 cursor-grab"
                    aria-hidden="true"
                  />
                  <span className="w-6 h-6 rounded-full bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] text-[11px] font-black flex items-center justify-center tabular-nums shrink-0">
                    {(idx + 1).toLocaleString('fa-IR')}
                  </span>
                  <div className="w-8 h-8 rounded-[10px] bg-[var(--md-surface)] border border-[var(--md-border)] flex items-center justify-center shrink-0">
                    <ModuleDuotoneIcon
                      id={id}
                      size={20}
                      primaryColor="#142E43"
                      secondaryColor={tok.primary}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[var(--md-text)] truncate">
                      {sec?.label || id}
                    </p>
                    <p className="text-[11px] font-semibold text-[var(--md-secondary)]">
                      صفحه {pageNum.toLocaleString('fa-IR')} موبایل
                    </p>
                  </div>
                </div>

                {/* Non-drag accessible reorder & remove buttons (strictly >= 48x48 CSS px) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid={`customizer_move_up_${id}`}
                    disabled={idx === 0}
                    onClick={() => handleStepReorder(idx, -1)}
                    aria-label={`انتقال ${sec?.label || id} به جایگاه بالاتر`}
                    className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid={`customizer_move_down_${id}`}
                    disabled={idx === selectedServices.length - 1}
                    onClick={() => handleStepReorder(idx, 1)}
                    aria-label={`انتقال ${sec?.label || id} به جایگاه پایین‌تر`}
                    className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid={`customizer_remove_${id}`}
                    disabled={selectedServices.length <= 1}
                    onClick={() => toggleService(id)}
                    aria-label={`حذف ${sec?.label || id} از خدمات برگزیده`}
                    className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-critical)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* All Authorized Services Picker */}
      <div className="rounded-[var(--radius-card,20px)] bg-[var(--md-surface)] border border-[var(--md-border)] p-4 shadow-sm space-y-2.5">
        <p className="text-xs font-black text-[var(--md-text)]">
          انتخاب خدمات مجاز برای نمایش در صفحه خانه (حداکثر ۸ خدمت)
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {authorizedSelectable.map((item) => {
            const isSelected = selectedServices.includes(item.id);
            const tok = getModuleToken(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isSelected}
                data-testid={`customizer_toggle_${item.id}`}
                onClick={() => toggleService(item.id)}
                className={`min-h-[54px] px-3 py-2.5 rounded-[16px] border text-right flex items-center justify-between gap-2 transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-[var(--md-surface-subtle)] border-[var(--md-primary)] text-[var(--md-text)]'
                    : 'bg-[var(--md-surface)] border-[var(--md-border)] text-[var(--md-text)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ModuleDuotoneIcon
                    id={item.id}
                    size={22}
                    primaryColor="#142E43"
                    secondaryColor={tok.primary}
                  />
                  <span className="text-xs font-extrabold truncate">{item.label}</span>
                </div>
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-[var(--md-primary)] text-[var(--md-on-primary,#FFFFFF)]'
                      : 'border border-[var(--md-border)]'
                  }`}
                >
                  {isSelected && <Check size={12} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
