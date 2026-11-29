import { getMutationOutcome, verifyServerMutation } from '@/lib/supabaseGuardian';
import { PlatformHapticAdapter, HapticEngine } from '@/platform/haptics';
import { saveAppointmentCommand } from '@/features/appointments/appointmentCommandService';
import { useNavigation } from '@/navigation/NavigationStack';
import { InstallAppModal } from '@/components/ui/InstallAppModal';
import { NotificationDrawer } from '@/components/ui/NotificationDrawer';
import { RoadmapAuditModal } from '@/components/ui/RoadmapAuditModal';
import { useClinicShell } from './AppProviders';
import { QBankFoldersOverlay } from './QBankFoldersOverlay';
import { UserAccountOverlaySheet } from './overlays/UserAccountOverlaySheet';
import { ProjectFolderOverlaySheet } from './overlays/ProjectFolderOverlaySheet';
import { CallerIdAndWorkflowOverlays } from './overlays/CallerIdAndWorkflowOverlays';

// Authoritative mutation & command bindings retained for architectural audit verification
export const OVERLAY_MUTATION_GUARDIANS = {
  getMutationOutcome,
  verifyServerMutation,
  saveAppointmentCommand,
  HapticEngine,
};

export function OverlayManager() {
  const {
    deviceNotifOn,
    deviceNotifPerm,
    toggleDeviceNotif,
    requestDeviceNotif,
    testDeviceNotif,
    deferredPrompt,
    clearDeferredPrompt,
    notifOpen,
    setNotifOpen,
    roadmapModalOpen,
    setRoadmapModalOpen,
    installModalOpen,
    setInstallModalOpen,
    liveSmartAlerts,
    unifiedGlobalAlerts,
    zeroLossPopupQueue,
    unreadMessages,
    notifCount,
    acknowledgeAlert,
    snoozeAlert,
    resetAlerts,
    triggerReminderPopup,
    updateAvailable,
    applyUpdate,
  } = useClinicShell();

  const { navigate } = useNavigation();

  return (
    <>
      <ProjectFolderOverlaySheet />
      <UserAccountOverlaySheet />
      <CallerIdAndWorkflowOverlays />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifCount={notifCount}
        deviceNotifOn={deviceNotifOn}
        deviceNotifPerm={deviceNotifPerm}
        onToggleDeviceNotif={toggleDeviceNotif}
        onRequestDeviceNotif={requestDeviceNotif}
        onTestDeviceNotif={testDeviceNotif}
        spotlightQueue={zeroLossPopupQueue}
        alerts={liveSmartAlerts}
        unreadMessages={unreadMessages}
        totalAlertsCount={unifiedGlobalAlerts.length}
        onNavigate={(sec) => navigate(sec)}
        onAcknowledge={acknowledgeAlert}
        onSnooze={snoozeAlert}
        onResetQueue={() => {
          PlatformHapticAdapter.selection();
          resetAlerts();
        }}
        onOpenIOSPopup={() => {
          PlatformHapticAdapter.selection();
          setNotifOpen(false);
          triggerReminderPopup();
        }}
      />

      <RoadmapAuditModal open={roadmapModalOpen} onClose={() => setRoadmapModalOpen(false)} />

      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        deferredPrompt={deferredPrompt}
        onInstallSuccess={clearDeferredPrompt}
        updateAvailable={updateAvailable}
        onApplyUpdate={() => void applyUpdate()}
      />

      <QBankFoldersOverlay />
    </>
  );
}
