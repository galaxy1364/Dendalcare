import { SlidersHorizontal } from 'lucide-react';
import { PlatformHapticAdapter } from '@/platform/haptics';

interface DashboardCustomizerProps {
  onOpenServices: () => void;
}

export function DashboardCustomizer({ onOpenServices }: DashboardCustomizerProps) {
  return (
    <button
      type="button"
      data-testid="dashboard_customizer_link"
      onClick={() => {
        PlatformHapticAdapter.selection();
        onOpenServices();
      }}
      className="min-h-[var(--md-touch-min,48px)] min-w-[var(--md-touch-min,48px)] px-3.5 py-2 rounded-[var(--radius-btn,12px)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-text)] text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-transform"
    >
      <SlidersHorizontal size={15} className="text-[var(--md-primary)]" aria-hidden="true" />
      <span>شخصی‌سازی خانه</span>
    </button>
  );
}
