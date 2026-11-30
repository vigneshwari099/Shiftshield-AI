import React, { useCallback, useEffect, useState } from 'react';
import {
  DemoWorker,
  ExtractedInstructionDraft,
  HandoverRecord,
  HealthResponse,
  NavSectionId,
  NoiseShieldSettings,
  OperatingMode,
  SpeechProviderId,
  SupportedLanguage,
  UserRole,
} from './shared/types';
import { isBrowserSpeechRecognitionSupported } from './speech/speechProviders';
import { apiClient } from './services/apiClient';
import { LayoutShell } from './components/LayoutShell';
import { IntelligencePanel } from './components/IntelligencePanel';
import { VoiceWorkspacePage } from './pages/VoiceWorkspacePage';
import { IncomingShiftPage } from './pages/IncomingShiftPage';
import { IntegrityReviewPage } from './pages/IntegrityReviewPage';
import { HandoverHistoryPage } from './pages/HandoverHistoryPage';
import { SupervisorPage } from './pages/SupervisorPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { SettingsPage } from './pages/SettingsPage';

const FALLBACK_WORKERS: DemoWorker[] = [
  {
    id: 'worker-out-01',
    name: 'Murugan K.',
    role: UserRole.OUTGOING_WORKER,
    badgeCode: 'OP-1042',
    shiftLabel: 'Shift A (06:00 - 14:00)',
    facilityArea: 'Spinning Floor — Bay B',
  },
  {
    id: 'worker-in-01',
    name: 'Priya S.',
    role: UserRole.INCOMING_WORKER,
    badgeCode: 'OP-2087',
    shiftLabel: 'Shift B (14:00 - 22:00)',
    facilityArea: 'Spinning Floor — Bay B',
  },
  {
    id: 'worker-sup-01',
    name: 'Rajeshwari N.',
    role: UserRole.SUPERVISOR,
    badgeCode: 'SUP-019',
    shiftLabel: 'Floor Operations Lead',
    facilityArea: 'Plant Unit 2 — Coimbatore',
  },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('voice_workspace');
  const [activeRole, setActiveRole] = useState<UserRole>(UserRole.OUTGOING_WORKER);
  const [workers, setWorkers] = useState<DemoWorker[]>(FALLBACK_WORKERS);
  const [language, setLanguage] = useState<SupportedLanguage>(SupportedLanguage.TANGLISH);
  const [speechProvider, setSpeechProvider] = useState<SpeechProviderId>(() =>
    isBrowserSpeechRecognitionSupported() ? SpeechProviderId.BROWSER : SpeechProviderId.WISPR_FLOW
  );
  const [operatingMode, setOperatingMode] = useState<OperatingMode>(OperatingMode.KEY_FREE);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [noiseShieldSettings, setNoiseShieldSettings] = useState<NoiseShieldSettings>({
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: true,
    dspVoiceBandFilter: true,
    autoSpeakResponses: true,
    continuousConversation: false,
    speechRate: 0.96,
    consentTemporaryAudioPlayback: false,
  });

  // Shared draft & active handover context for the Right Intelligence Panel
  const [activeDraft, setActiveDraft] = useState<ExtractedInstructionDraft | null>(null);
  const [confirmedDrafts, setConfirmedDrafts] = useState<ExtractedInstructionDraft[]>([]);
  const [selectedHandover, setSelectedHandover] = useState<HandoverRecord | null>(null);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await apiClient.getHealth();
      setHealth(h);
      setOperatingMode((prev) => {
        if (prev === OperatingMode.SAMPLE_DEMO) return prev;
        return h.aiProvider.configured ? OperatingMode.AI_ENHANCED : OperatingMode.KEY_FREE;
      });
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void apiClient
      .getWorkers()
      .then((res) => {
        if (res.workers.length > 0) setWorkers(res.workers);
      })
      .catch(() => {
        // Keep fallback demo identities if backend is restarting
      });
  }, [refreshHealth]);

  const activeWorker =
    workers.find((w) => w.role === activeRole) ?? FALLBACK_WORKERS[0];

  const handleRoleSwitch = (nextRole: UserRole) => {
    setActiveRole(nextRole);
    // Navigate naturally to the primary workspace for that role without losing saved records
    if (nextRole === UserRole.OUTGOING_WORKER && activeSection === 'supervisor') {
      setActiveSection('voice_workspace');
    } else if (nextRole === UserRole.INCOMING_WORKER && activeSection === 'voice_workspace') {
      setActiveSection('incoming_shift');
    } else if (nextRole === UserRole.SUPERVISOR) {
      setActiveSection('supervisor');
    }
  };

  const showRightPanel =
    activeSection === 'voice_workspace' ||
    activeSection === 'incoming_shift' ||
    activeSection === 'integrity_review';

  const rightPanelContent = showRightPanel ? (
    <IntelligencePanel
      activeDraft={activeSection === 'voice_workspace' ? activeDraft : null}
      confirmedDrafts={activeSection === 'voice_workspace' ? confirmedDrafts : []}
      activeHandoverInstructions={
        activeSection !== 'voice_workspace' ? selectedHandover?.instructions : undefined
      }
      isSampleContext={
        operatingMode === OperatingMode.SAMPLE_DEMO || Boolean(selectedHandover?.isSample)
      }
    />
  ) : undefined;

  return (
    <LayoutShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      activeRole={activeRole}
      onChangeRole={handleRoleSwitch}
      activeWorker={activeWorker}
      operatingMode={operatingMode}
      aiConfigured={Boolean(health?.aiProvider.configured)}
      rightPanel={rightPanelContent}
    >
      {activeSection === 'voice_workspace' && (
        <VoiceWorkspacePage
          activeWorker={activeWorker}
          language={language}
          onChangeLanguage={setLanguage}
          speechProvider={speechProvider}
          onChangeSpeechProvider={setSpeechProvider}
          operatingMode={operatingMode}
          onChangeOperatingMode={setOperatingMode}
          noiseShieldSettings={noiseShieldSettings}
          onChangeNoiseShieldSettings={setNoiseShieldSettings}
          aiConfigured={Boolean(health?.aiProvider.configured)}
          activeDraft={activeDraft}
          confirmedDrafts={confirmedDrafts}
          onUpdateDraftState={(draft, confirmed) => {
            setActiveDraft(draft);
            setConfirmedDrafts(confirmed);
          }}
          onHandoverSaved={(handover) => {
            setSelectedHandover(handover);
            void refreshHealth();
          }}
        />
      )}

      {activeSection === 'incoming_shift' && (
        <IncomingShiftPage
          activeWorker={activeWorker}
          language={language}
          onChangeLanguage={setLanguage}
          speechProvider={speechProvider}
          noiseShieldSettings={noiseShieldSettings}
          selectedHandoverId={selectedHandover?.id ?? null}
          onSelectHandover={setSelectedHandover}
          onStartVerification={(h) => {
            setSelectedHandover(h);
            setActiveSection('integrity_review');
          }}
        />
      )}

      {activeSection === 'integrity_review' && (
        <IntegrityReviewPage
          activeWorker={activeWorker}
          language={language}
          speechProvider={speechProvider}
          operatingMode={operatingMode}
          noiseShieldSettings={noiseShieldSettings}
          aiConfigured={Boolean(health?.aiProvider.configured)}
          selectedHandoverId={selectedHandover?.id ?? null}
          onHandoverUpdated={setSelectedHandover}
          onOpenSupervisor={() => {
            setActiveRole(UserRole.SUPERVISOR);
            setActiveSection('supervisor');
          }}
        />
      )}

      {activeSection === 'handover_history' && (
        <HandoverHistoryPage
          onOpenInIncoming={(h) => {
            setSelectedHandover(h);
            setActiveRole(UserRole.INCOMING_WORKER);
            setActiveSection('incoming_shift');
          }}
          onOpenInVerification={(h) => {
            setSelectedHandover(h);
            setActiveRole(UserRole.INCOMING_WORKER);
            setActiveSection('integrity_review');
          }}
        />
      )}

      {activeSection === 'supervisor' && <SupervisorPage activeWorker={activeWorker} />}

      {activeSection === 'diagnostics' && (
        <DiagnosticsPage
          health={health}
          onRefreshHealth={refreshHealth}
          operatingMode={operatingMode}
          language={language}
          noiseShieldSettings={noiseShieldSettings}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsPage
          activeRole={activeRole}
          onChangeRole={handleRoleSwitch}
          workers={workers}
          language={language}
          onChangeLanguage={setLanguage}
          speechProvider={speechProvider}
          onChangeSpeechProvider={setSpeechProvider}
          operatingMode={operatingMode}
          onChangeOperatingMode={setOperatingMode}
          aiConfigured={Boolean(health?.aiProvider.configured)}
          noiseShieldSettings={noiseShieldSettings}
          onChangeNoiseShieldSettings={setNoiseShieldSettings}
        />
      )}
    </LayoutShell>
  );
}
