import { useState } from 'react';
import { Cloud, Lock, LogOut, Plus, ShieldCheck, User } from 'lucide-react';
import {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type ClinicUserRole,
} from '@/lib/cloudSyncEngine';
import { activateCloudSqlAndGoogleDrive } from '@/lib/integrationsEngine';
import { CLINIC_BRANCHES } from '@/services/authentication/authService';
import { canAccessRoute } from '@/services/permissions/accessControl';
import { Badge, Button, Field, Input, Select } from '@/components/ui/Form';
import { Sheet } from '@/components/ui/Sheet';
import { useClinicShell } from '@/app/AppProviders';

export function UserAccountOverlaySheet() {
  const {
    users,
    currentUser,
    verifiedSession,
    authBusy,
    authFeedback,
    branchId,
    switchBranch,
    switchUser,
    addNewUser,
    signInSupabase,
    signOutSupabase,
    triggerSync,
    userModalOpen,
    setUserModalOpen,
    showSyncToast,
  } = useClinicShell();

  const [addingNewUser, setAddingNewUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    name: '',
    username: '',
    role: 'secretary' as ClinicUserRole,
    email: '',
    phone: '',
    pin: '',
  });
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  const handleCreateUser = async () => {
    if (!newUserForm.name.trim()) return;
    await addNewUser(newUserForm);
    setAddingNewUser(false);
    setNewUserForm({ name: '', username: '', role: 'secretary', email: '', phone: '', pin: '' });
  };

  return (
    <Sheet
      open={userModalOpen}
      onClose={() => {
        setUserModalOpen(false);
        setAddingNewUser(false);
      }}
      title="حساب کاربری، نشست سرور و سطوح دسترسی"
      icon={<User size={20} />}
      color="#087C76"
    >
      <div className="space-y-4" data-testid="user_account_modal">
        {/* Show Supabase Auth sign-in card immediately at top when not authenticated */}
        {verifiedSession.status !== 'authenticated' && (
          <div className="rounded-[20px] bg-white dark:bg-[#11202E] border-2 border-[#087C76]/40 dark:border-[#2DD4BF]/40 p-3.5 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9] flex items-center gap-1.5">
                <Lock size={14} className="text-[#087C76]" />
                احراز هویت ابری Supabase Auth
              </h4>
              <span className="text-[11px] font-bold text-[#526779] dark:text-[#9FB1C1]">
                {verifiedSession.status === 'unauthorized'
                  ? `${verifiedSession.supabaseEmail || 'حساب'} (بدون عضویت فعال)`
                  : 'بدون نشست سرور'}
              </span>
            </div>

            {verifiedSession.status === 'unauthorized' ? (
              <button
                type="button"
                disabled={authBusy}
                onClick={signOutSupabase}
                className="w-full min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <LogOut size={15} aria-hidden="true" />
                خروج از نشست سرور و پاکسازی کش
              </button>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Field label="ایمیل حساب سرور">
                    <Input
                      type="email"
                      autoComplete="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="doctor@clinic.ir"
                      dir="ltr"
                      className="text-left"
                    />
                  </Field>
                  <Field label="رمز عبور سرور">
                    <Input
                      type="password"
                      autoComplete="current-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      dir="ltr"
                      className="text-left"
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  disabled={authBusy || !authEmail.trim() || !authPassword.trim()}
                  onClick={() => signInSupabase(authEmail.trim(), authPassword)}
                  className="w-full min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#142E43] text-white text-xs font-bold disabled:opacity-50"
                >
                  {authBusy ? 'در حال بررسی...' : 'ورود تاییدشده به نشست سرور'}
                </button>
              </div>
            )}

            {authFeedback && (
              <p
                role="alert"
                aria-live="polite"
                className={`text-xs font-bold px-3 py-2 rounded-[10px] ${
                  authFeedback.ok
                    ? 'bg-[#ECFDF5] dark:bg-[#0D2B22] text-[#176B52] dark:text-[#34D399] border border-[#B7E4CE] dark:border-[#1E5641]'
                    : 'bg-[#FFF1F2] dark:bg-[#2A1218] text-[#AD293C] dark:text-[#FDA4AF] border border-[#FECDD3] dark:border-[#7F1D1D]'
                }`}
              >
                {authFeedback.text}
              </p>
            )}
          </div>
        )}

        <div
          className="rounded-[20px] p-4 text-white shadow-md"
          style={{ background: 'linear-gradient(135deg, #142E43, #087C76)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-[14px] bg-white/15 flex items-center justify-center font-bold text-lg shrink-0">
                {(currentUser.fullName || currentUser.name || 'د')[0]}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold truncate">{currentUser.fullName || currentUser.name}</h3>
                <p className="text-xs text-teal-100 truncate">{ROLE_LABELS[currentUser.role]}</p>
                <p className="text-[11px] text-slate-200 mt-0.5 truncate" dir="ltr">
                  {currentUser.email} • {currentUser.phone}
                </p>
              </div>
            </div>
            <Badge color="#FFFFFF" bg="rgba(255,255,255,0.2)">
              {verifiedSession.status === 'authenticated'
                ? 'تایید سرور'
                : verifiedSession.status === 'unauthorized'
                  ? 'فاقد عضویت فعال'
                  : 'محلی'}
            </Badge>
          </div>
          <div className="mt-3 pt-2.5 border-t border-white/15 flex flex-wrap gap-1.5">
            {(ROLE_PERMISSIONS[currentUser.role] || []).map((perm) => (
              <span key={perm} className="text-[11px] font-bold bg-white/15 px-2 py-0.5 rounded-lg">
                ✓ {perm}
              </span>
            ))}
          </div>
        </div>

        {/* Active Branch Selector */}
        <div className="rounded-[20px] bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] p-3.5 space-y-2">
          <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9]">شعبه فعال کلینیک</h4>
          <div className="grid grid-cols-2 gap-2">
            {CLINIC_BRANCHES.map((branch) => {
              const isActiveBranch = branch.id === branchId;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => switchBranch(branch.id)}
                  className={`min-h-[var(--md-touch-min,48px)] px-3 py-2 rounded-[12px] border text-xs font-bold transition-colors ${
                    isActiveBranch
                      ? 'bg-[#E2F5F3] border-[#087C76] text-[#065A56]'
                      : 'bg-[#F4F7F9] dark:bg-[#162738] border-[#D8E2EA] dark:border-[#25394D] text-[#526779] dark:text-[#9FB1C1]'
                  }`}
                >
                  {branch.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Verified Supabase Auth Session Controls (when authenticated) */}
        {verifiedSession.status === 'authenticated' && (
          <div className="rounded-[20px] bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9] flex items-center gap-1.5">
                <Lock size={14} className="text-[#087C76]" />
                احراز هویت ابری Supabase Auth
              </h4>
              <span className="text-[11px] font-bold text-[#526779] dark:text-[#9FB1C1]">
                {verifiedSession.supabaseEmail || 'نشست فعال'}
              </span>
            </div>

            <button
              type="button"
              disabled={authBusy}
              onClick={signOutSupabase}
              className="w-full min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <LogOut size={15} aria-hidden="true" />
              خروج از نشست سرور و پاکسازی کش
            </button>

            {authFeedback && (
              <p
                role="alert"
                aria-live="polite"
                className={`text-xs font-bold px-3 py-2 rounded-[10px] ${
                  authFeedback.ok
                    ? 'bg-[#ECFDF5] dark:bg-[#0D2B22] text-[#176B52] dark:text-[#34D399] border border-[#B7E4CE] dark:border-[#1E5641]'
                    : 'bg-[#FFF1F2] dark:bg-[#2A1218] text-[#AD293C] dark:text-[#FDA4AF] border border-[#FECDD3] dark:border-[#7F1D1D]'
                }`}
              >
                {authFeedback.text}
              </p>
            )}
          </div>
        )}

        {canAccessRoute(currentUser.role, 'settings') && (
          <button
            type="button"
            onClick={async () => {
              await triggerSync();
              await activateCloudSqlAndGoogleDrive(currentUser.email || 'mehdi.amiri19851364@gmail.com');
              showSyncToast('کلود SQL و گوگل درایو همگام‌سازی شدند', 3500);
            }}
            className="w-full min-h-[48px] py-2.5 px-3 rounded-[var(--radius-btn,12px)] bg-[#176B52] hover:bg-[#0F4B39] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Cloud size={16} aria-hidden="true" />
            سینک فوری کلود SQL و آرشیو گوگل درایو
          </button>
        )}

        {/* Switch Clinic Account */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9] flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-[#087C76] dark:text-[#2DD4BF]" aria-hidden="true" />
              تغییر کاربر کلینیک
            </h4>
            {currentUser.role === 'manager' && (
              <button
                type="button"
                onClick={() => setAddingNewUser(!addingNewUser)}
                className="min-h-[48px] px-3 py-1.5 rounded-[var(--radius-btn,12px)] bg-[#E2F5F3] dark:bg-[#162738] border border-[#B8E5E1] dark:border-[#25394D] text-[#065A56] dark:text-[#2DD4BF] text-xs font-bold flex items-center gap-1"
              >
                <Plus size={14} aria-hidden="true" /> افزودن کاربر جدید
              </button>
            )}
          </div>

          {addingNewUser && (
            <div className="rounded-[20px] border border-[#B8E5E1] bg-[#F2FBFA] dark:bg-[#162738] p-3.5 space-y-3">
              <h5 className="text-xs font-bold text-[#065A56] dark:text-[#2DD4BF]">
                تعریف اکانت جدید پرسنل / پزشک
              </h5>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="نام و نام خانوادگی">
                  <Input
                    value={newUserForm.name}
                    onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                    placeholder="مثلاً دکتر رضا محمدی"
                  />
                </Field>
                <Field label="نقش و سطح دسترسی">
                  <Select
                    value={newUserForm.role}
                    onChange={(e) =>
                      setNewUserForm({ ...newUserForm, role: e.target.value as ClinicUserRole })
                    }
                    options={[
                      { value: 'manager', label: 'مدیر کلینیک و پزشک ارشد' },
                      { value: 'dentist', label: 'پزشک معالج' },
                      { value: 'secretary', label: 'منشی و پذیرش' },
                      { value: 'assistant', label: 'دستیار دندانپزشک' },
                    ]}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="نام کاربری اختصاصی">
                  <Input
                    value={newUserForm.username}
                    onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                    placeholder="dr.mohammadi"
                    dir="ltr"
                    className="text-left font-mono"
                  />
                </Field>
                <Field label="رمز عبور / پین ورود">
                  <Input
                    type="password"
                    value={newUserForm.pin}
                    onChange={(e) => setNewUserForm({ ...newUserForm, pin: e.target.value })}
                    placeholder="حداقل ۴ رقم"
                    dir="ltr"
                    className="text-left font-mono"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="جیمیل">
                  <Input
                    value={newUserForm.email}
                    onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                    placeholder="example@gmail.com"
                  />
                </Field>
                <Field label="شماره موبایل">
                  <Input
                    value={newUserForm.phone}
                    onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                    placeholder="0912..."
                  />
                </Field>
              </div>
              <Button color="#087C76" className="w-full" onClick={handleCreateUser}>
                ثبت کاربر با رمزنگاری امن
              </Button>
            </div>
          )}

          <div className="space-y-2">
            {users.map((u) => {
              const isCurr = u.id === currentUser.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => switchUser(u)}
                  className={`w-full min-h-[52px] p-3 rounded-[16px] border transition-colors flex items-center justify-between text-right ${
                    isCurr
                      ? 'bg-[#E2F5F3] border-[#087C76]'
                      : 'bg-white dark:bg-[#11202E] border-[#D8E2EA] dark:border-[#25394D]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-[12px] text-white font-bold flex items-center justify-center shrink-0"
                      style={{ background: u.avatarColor }}
                    >
                      {(u.fullName || u.name || 'ک')[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9] truncate">
                        {u.fullName || u.name || 'کاربر'}
                      </p>
                      <p className="text-[11px] text-[#526779] dark:text-[#9FB1C1] truncate">
                        {ROLE_LABELS[u.role]}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {isCurr ? (
                      <Badge color="#065A56" bg="#CCFBF1">کاربر فعلی</Badge>
                    ) : (
                      <span className="text-xs font-bold text-[#087C76] flex items-center gap-1">
                        <LogOut size={13} /> سوییچ
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
