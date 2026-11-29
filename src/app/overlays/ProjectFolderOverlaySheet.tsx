import {
  Cloud,
  Download,
  FolderKanban,
  Keyboard,
  Search,
  Vibrate,
  Volume2,
} from 'lucide-react';
import { CURRENT_APP_VERSION } from '@/lib/cloudSyncEngine';
import { todayGregorian } from '@/lib/jalali';
import { exportClinicBackupToJson } from '@/lib/exportUtils';
import { PlatformHapticAdapter } from '@/platform/haptics';
import { useNavigation } from '@/navigation/NavigationStack';
import { QBankTile } from '@/components/ui/QBankTile';
import { DuotoneCallerIdIcon, ModuleDuotoneIcon } from '@/design-system/icons/DentalDuotoneIcons';
import { Sheet } from '@/components/ui/Sheet';
import { ModalDialog } from '@/design-system/primitives/ModalDialog';
import { useClinicShell } from '@/app/AppProviders';

export function ProjectFolderOverlaySheet() {
  const {
    currentUser,
    effectiveRole,
    verifiedSession,
    syncing,
    triggerSync,
    hapticsOn,
    toggleHaptics,
    soundOn,
    toggleSound,
    triggerInstall,
    openQBankMenu,
    projectFolderOpen,
    setProjectFolderOpen,
    setCallerIdOpen,
    shortcutsOpen,
    setShortcutsOpen,
    patients,
    reminders,
    messages,
  } = useClinicShell();

  const { navigate } = useNavigation();

  return (
    <>
      {/* Keyboard Shortcuts Panel — P0 Accessible ModalDialog with LIFO OverlayStack & FocusTrap */}
      <ModalDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="کلیدهای میانبر سریع کلینیک"
        headerIcon={<Keyboard size={18} className="text-[#087C76] dark:text-[#2DD4BF]" aria-hidden="true" />}
        align="top"
        testId="keyboard_shortcuts_modal"
        closeLabel="بستن راهنمای کلیدها"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {[
            { key: 'Ctrl+K', desc: 'مرکز جستجو و فرمان' },
            { key: 'Alt+H', desc: 'داشبورد مدیریتی' },
            { key: 'F1', desc: 'راهنمای کلیدها' },
            { key: 'F2', desc: 'پرونده بیماران' },
            { key: 'F3', desc: 'سیستم نوبت‌دهی' },
            { key: 'F4', desc: 'طرح‌های درمانی' },
            { key: 'F6', desc: 'امور مالی و شخصی' },
            { key: 'F7', desc: 'پرونده ایمپلنت' },
            { key: 'F8', desc: 'سفارشات لابراتوار' },
            { key: 'F9', desc: 'تقویم دائمی فارسی' },
            { key: 'Esc', desc: 'بستن پنجره بالایی' },
          ].map((sc) => (
            <div
              key={sc.key}
              className="flex items-center justify-between bg-[#F4F7F9] dark:bg-[#162738] rounded-[12px] px-3 py-2.5 border border-[#D8E2EA] dark:border-[#25394D]"
            >
              <span className="font-bold text-xs">{sc.desc}</span>
              <kbd className="font-mono font-bold text-[#065A56] dark:text-[#2DD4BF] bg-[#E2F5F3] dark:bg-[#0D1B2A] px-2 py-0.5 rounded text-xs border border-[#B8E5E1] dark:border-[#25394D]">
                {sc.key}
              </kbd>
            </div>
          ))}
        </div>
        <div className="pt-3 border-t border-[#D8E2EA] dark:border-[#25394D] mt-3">
          <button
            type="button"
            onClick={() => {
              exportClinicBackupToJson(`MinaDental_Backup_${todayGregorian()}`, {
                reminders,
                messages,
                exportedAt: new Date().toISOString(),
                app: 'MinaDental',
                version: CURRENT_APP_VERSION,
              });
            }}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-[var(--radius-btn,12px)] bg-[#087C76] hover:bg-[#065A56] text-white text-xs font-bold shadow-sm active:scale-95"
          >
            <Download size={16} aria-hidden="true" />
            دانلود فایل پشتیبان یادآوری و پیام‌ها (JSON)
          </button>
        </div>
      </ModalDialog>

      {/* Project Folder Sheet */}
      <Sheet
        open={projectFolderOpen}
        onClose={() => setProjectFolderOpen(false)}
        title="پوشه پروژه مینادنتال"
        subtitle={`نسخه ${CURRENT_APP_VERSION}`}
        icon={<FolderKanban size={20} />}
        color="#087C76"
      >
        <div className="space-y-3" data-testid="project_folder_sheet_content">
          <div className="grid grid-cols-2 gap-2.5">
            <QBankTile
              label="کالر آیدی هوشمند"
              sub="تشخیص تماس بیمار"
              color="#176B52"
              darkColor="#0F4B39"
              surfaceBg="#F2FBF7"
              surfaceBgEnd="#DFF5EA"
              borderColor="#B7E4CE"
              icon={<DuotoneCallerIdIcon size={28} primaryColor="#142E43" secondaryColor="#176B52" />}
              testId="folder_caller_id_btn"
              onClick={() => {
                setProjectFolderOpen(false);
                setCallerIdOpen(true);
              }}
            />

            <QBankTile
              label="نصب ۴ پلتفرم"
              sub="آیفون، اندروید، آیپد، ویندوز"
              color="#5B3CC4"
              darkColor="#3E278E"
              surfaceBg="#F7F5FF"
              surfaceBgEnd="#EBE6FD"
              borderColor="#D2C8FA"
              icon={<Download size={24} />}
              testId="folder_install_pwa_btn"
              onClick={() => {
                setProjectFolderOpen(false);
                void triggerInstall();
              }}
            />

            <QBankTile
              label="تنظیمات و نسخه‌ها"
              sub="تعرفه‌ها، بکاپ و مدیریت"
              color="#142E43"
              darkColor="#0C1E2D"
              surfaceBg="#F4F7F9"
              surfaceBgEnd="#E6EDF2"
              borderColor="#CAD6E0"
              icon={<ModuleDuotoneIcon id="settings" size={28} primaryColor="#142E43" secondaryColor="#087C76" />}
              testId="folder_settings_shortcut_btn"
              onClick={() => {
                setProjectFolderOpen(false);
                navigate('settings');
              }}
            />

            <QBankTile
              label="سینک ابری و لوکال"
              sub="بک‌آپ فوری و بازیابی"
              color="#0369A1"
              darkColor="#024B73"
              surfaceBg="#F2FAFF"
              surfaceBgEnd="#DFEFFC"
              borderColor="#B5DBF7"
              icon={<Cloud size={19} className={syncing ? 'animate-pulse' : ''} />}
              testId="folder_cloud_sync_btn"
              onClick={() => {
                void triggerSync();
              }}
            />

            <QBankTile
              label="جستجوی پوشه‌ها"
              sub="یافتن بیمار، چک و خدمات"
              color="#92510C"
              darkColor="#6B3B08"
              surfaceBg="#FFFDF5"
              surfaceBgEnd="#FEF1D6"
              borderColor="#FDE0A6"
              icon={<Search size={19} />}
              testId="folder_global_search_btn"
              onClick={() => {
                setProjectFolderOpen(false);
                openQBankMenu(true);
              }}
            />
          </div>

          <div className="rounded-[20px] bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] p-3 space-y-2 shadow-sm">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9]">
                پیش‌نمایش تست پاپ‌آپ نوبت و درمان
              </h4>
              <span className="text-[11px] font-bold text-[#176B52] bg-[#DFF5EA] px-2 py-0.5 rounded-full border border-[#B7E4CE]">
                آزمایشی
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="simulate_appt_popup_btn"
                onClick={() => {
                  setProjectFolderOpen(false);
                  const samplePatient = patients[0];
                  window.dispatchEvent(
                    new CustomEvent('minadental-table-mutated', {
                      detail: {
                        table: 'appointments',
                        operation: 'INSERT',
                        actor: 'منشی و پذیرش',
                        actorRole: 'secretary',
                        payload: {
                          patient_id: samplePatient?.id,
                          patient_name: samplePatient
                            ? `${samplePatient.first_name} ${samplePatient.last_name}`
                            : 'بیمار نمونه آزمایشی',
                          doctor_name:
                            verifiedSession.status === 'authenticated' && currentUser?.fullName
                              ? currentUser.fullName
                              : 'پزشک ثبت‌نشده',
                          service_type: 'ویزیت و معاینه',
                          appointment_date: todayGregorian(),
                          appointment_time: '18:00',
                        },
                      },
                    })
                  );
                }}
                className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-[12px] bg-[#E2F5F3] text-[#065A56] border border-[#B8E5E1] text-xs font-bold active:scale-95"
              >
                پاپ‌آپ ثبت نوبت
              </button>
              <button
                type="button"
                data-testid="simulate_treat_popup_btn"
                onClick={() => {
                  setProjectFolderOpen(false);
                  const samplePatient = patients[0];
                  const activeClinicianName =
                    verifiedSession.status === 'authenticated' && currentUser?.fullName
                      ? currentUser.fullName
                      : 'پزشک ثبت‌نشده';
                  window.dispatchEvent(
                    new CustomEvent('minadental-table-mutated', {
                      detail: {
                        table: 'treatments',
                        operation: 'INSERT',
                        actor: activeClinicianName,
                        actorRole: effectiveRole,
                        payload: {
                          patient_id: samplePatient?.id,
                          patient_name: samplePatient
                            ? `${samplePatient.first_name} ${samplePatient.last_name}`
                            : 'بیمار نمونه آزمایشی',
                          doctor_name: activeClinicianName,
                          tooth_number: 'UR6',
                          treatment_type: 'ترمیم / درمان دندانپزشکی',
                          cost: 0,
                        },
                      },
                    })
                  );
                }}
                className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-[12px] bg-[#F2FBF7] text-[#176B52] border border-[#B7E4CE] text-xs font-bold active:scale-95"
              >
                پاپ‌آپ ثبت درمان
              </button>
            </div>
          </div>

          <div className="rounded-[20px] bg-[#F4F7F9] dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] p-3.5 space-y-2.5">
            <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9]">
              بازخورد لمسی و صدای کلیک
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="toggle_ios_haptics_btn"
                onClick={() => {
                  toggleHaptics();
                  if (!hapticsOn) PlatformHapticAdapter.selection();
                }}
                className={`min-h-[var(--md-touch-min,48px)] p-2.5 rounded-[12px] border text-xs font-bold flex items-center justify-center gap-1.5 ${
                  hapticsOn
                    ? 'bg-[#087C76] text-white border-[#087C76]'
                    : 'bg-white dark:bg-[#162738] text-[#526779] border-[#D8E2EA]'
                }`}
              >
                <Vibrate size={15} />
                <span>هپتیک لمسی: {hapticsOn ? 'روشن' : 'خاموش'}</span>
              </button>
              <button
                type="button"
                data-testid="toggle_ios_sound_btn"
                onClick={() => {
                  toggleSound();
                }}
                className={`min-h-[var(--md-touch-min,48px)] p-2.5 rounded-[12px] border text-xs font-bold flex items-center justify-center gap-1.5 ${
                  soundOn
                    ? 'bg-[#142E43] text-white border-[#142E43]'
                    : 'bg-white dark:bg-[#162738] text-[#526779] border-[#D8E2EA]'
                }`}
              >
                <Volume2 size={15} />
                <span>صدای کلیک: {soundOn ? 'روشن' : 'خاموش'}</span>
              </button>
            </div>
          </div>
        </div>
      </Sheet>
    </>
  );
}
