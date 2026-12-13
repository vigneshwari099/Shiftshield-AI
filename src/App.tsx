import React, { useCallback, useEffect, useState } from 'react';
import {
  AuthSessionUser,
  EvidenceFindingRecord,
  HandoverRecord,
  HealthResponse,
  NavSectionId,
  NoiseShieldSettings,
  normalizeUserRole,
  ShiftRecord,
  SupervisorSummary,
  SupportedLanguage,
  ToolExecutionRecord,
  UserRole,
  WorkspaceMode,
} from './shared/types';
import { LayoutShell } from './components/LayoutShell';
import { EvidenceDrawer } from './components/EvidenceDrawer';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { HandoverPage } from './pages/HandoverPage';
import { ReviewPage } from './pages/ReviewPage';
import { HandoverHistoryPage } from './pages/HandoverHistoryPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { EnterpriseKnowledgePage } from './pages/EnterpriseKnowledgePage';
import { AnalyticsRoiPage } from './pages/AnalyticsRoiPage';
import { MyShiftPage } from './pages/MyShiftPage';
import { EmployeeManagementPage } from './pages/EmployeeManagementPage';
import { ShiftManagementPage } from './pages/ShiftManagementPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import {
  createDemoSessionApi,
  fetchAuthStatus,
  fetchHandoverById,
  fetchHandovers,
  fetchHealth,
  fetchMyShifts,
  fetchSupervisorSummary,
  fetchToolExecutions,
  logoutApi,
  resetDemoWorkspaceApi,
  setAuthToken,
  startDemoScenarioApi,
} from './services/apiClient';

export function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSessionUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [assignedShifts, setAssignedShifts] = useState<ShiftRecord[]>([]);

  const [activeSection, setActiveSection] = useState<NavSectionId>('home');
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const [language, setLanguage] = useState<SupportedLanguage>(SupportedLanguage.ENGLISH);
  const [noiseShield, setNoiseShield] = useState<NoiseShieldSettings>({
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });

  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [activeHandover, setActiveHandover] = useState<HandoverRecord | null>(null);
  const [, setFindings] = useState<EvidenceFindingRecord[]>([]);
  const [toolExecutions, setToolExecutions] = useState<ToolExecutionRecord[]>([]);
  const [supervisorSummary, setSupervisorSummary] = useState<SupervisorSummary | null>(null);

  const [demoBusy, setDemoBusy] = useState(false);

  const [evidenceDrawer, setEvidenceDrawer] = useState<{
    open: boolean;
    ids: string[];
    title?: string;
  }>({ open: false, ids: [] });

  const workspaceMode: WorkspaceMode = authSession?.isDemo ? 'demo' : 'live';
  const canonicalRole = authSession ? normalizeUserRole(authSession.role) : UserRole.EMPLOYEE;

  const refreshData = useCallback(
    async (
      preferredHandoverId?: string,
      sessionOverride?: AuthSessionUser | null
    ) => {
      const activeUser = sessionOverride ?? authSession;
      if (!activeUser) return;
      const effectiveMode: WorkspaceMode = activeUser.isDemo ? 'demo' : 'live';
      const userRole = normalizeUserRole(activeUser.role);

      const requests: [
        Promise<HealthResponse>,
        Promise<{ handovers: HandoverRecord[] }>,
        Promise<SupervisorSummary>,
        Promise<{ shifts: ShiftRecord[] }>,
        Promise<{ executions: ToolExecutionRecord[] }> | null,
      ] = [
        fetchHealth(),
        fetchHandovers({ workspace: effectiveMode }),
        fetchSupervisorSummary(effectiveMode),
        fetchMyShifts(),
        userRole === UserRole.ADMIN ? fetchToolExecutions(40) : null,
      ];

      const [hRes, listRes, sumRes, shiftsRes, execRes] = await Promise.allSettled([
        requests[0],
        requests[1],
        requests[2],
        requests[3],
        requests[4] ?? Promise.resolve({ executions: [] as ToolExecutionRecord[] }),
      ]);

      if (hRes.status === 'fulfilled') setHealth(hRes.value);
      if (sumRes.status === 'fulfilled') setSupervisorSummary(sumRes.value);
      if (shiftsRes.status === 'fulfilled') setAssignedShifts(shiftsRes.value.shifts);
      if (execRes.status === 'fulfilled') setToolExecutions(execRes.value.executions);

      if (listRes.status === 'fulfilled') {
        const list = listRes.value.handovers;
        setHandovers(list);
        const matchesPreferred = preferredHandoverId
          ? list.find((h) => h.id === preferredHandoverId)
          : undefined;
        const targetId = matchesPreferred?.id ?? list[0]?.id;
        if (targetId) {
          try {
            const detail = await fetchHandoverById(targetId);
            setActiveHandover(detail.handover);
            setFindings(detail.handover.evidenceFindings ?? []);
          } catch {
            setActiveHandover(null);
            setFindings([]);
          }
        } else {
          setActiveHandover(null);
          setFindings([]);
        }
      }
    },
    [authSession]
  );

  // Check existing server-validated HttpOnly session on boot
  useEffect(() => {
    void (async () => {
      try {
        const status = await fetchAuthStatus();
        setAdminSetupRequired(status.adminSetupRequired);
        if (status.authenticated && status.session) {
          setAuthSession(status.session);
          setAssignedShifts(status.assignedShifts ?? []);
          await refreshData(undefined, status.session);
        }
      } catch {
        // Show login screen on transient error
      } finally {
        setAuthLoading(false);
      }
    })();
  }, []);

  const handleAuthenticated = async (payload: {
    token: string;
    session: AuthSessionUser;
    assignedShifts: ShiftRecord[];
    initialHandoverId?: string;
  }) => {
    setAuthToken(payload.token);
    setSessionToken(payload.token);
    setAuthSession(payload.session);
    setAssignedShifts(payload.assignedShifts);
    setAdminSetupRequired(false);
    setActiveSection('home');
    await refreshData(payload.initialHandoverId, payload.session);
  };

  const handleSignOut = async () => {
    try {
      await logoutApi();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setSessionToken(null);
    setAuthSession(null);
    setAssignedShifts([]);
    setHandovers([]);
    setActiveHandover(null);
    setFindings([]);
    setSupervisorSummary(null);
    setToolExecutions([]);
    setActiveSection('home');
    try {
      const status = await fetchAuthStatus();
      setAdminSetupRequired(status.adminSetupRequired);
    } catch {
      // Ignore
    }
  };

  const handleSwitchDemoPersona = async (
    workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01'
  ) => {
    if (!authSession?.isDemo) return;
    setDemoBusy(true);
    try {
      const res = await createDemoSessionApi(workerId, authSession.demoNamespace);
      setSessionToken(res.token);
      setAuthSession(res.session);
      setAssignedShifts(res.assignedShifts ?? []);
      setActiveSection('home');
      await refreshData(activeHandover?.id, res.session);
    } finally {
      setDemoBusy(false);
    }
  };

  const handleStartDemo = async () => {
    if (!authSession?.isDemo) return;
    setDemoBusy(true);
    try {
      const res = await startDemoScenarioApi();
      setActiveHandover(res.handover);
      setFindings(res.handover.evidenceFindings ?? []);
      await refreshData(res.handover.id, authSession);
    } finally {
      setDemoBusy(false);
    }
  };

  const handleLaunchGuidedDemo = async () => {
    await handleStartDemo();
    setActiveSection('handover');
  };

  const handleResetDemo = async () => {
    if (!authSession?.isDemo) return;
    setDemoBusy(true);
    try {
      await resetDemoWorkspaceApi();
      setActiveHandover(null);
      setFindings([]);
      const restarted = await startDemoScenarioApi();
      setActiveHandover(restarted.handover);
      setFindings(restarted.handover.evidenceFindings ?? []);
      await refreshData(restarted.handover.id, authSession);
    } finally {
      setDemoBusy(false);
    }
  };

  const handleSelectHandover = async (id: string) => {
    if (!id) return;
    try {
      const detail = await fetchHandoverById(id);
      setActiveHandover(detail.handover);
      setFindings(detail.handover.evidenceFindings ?? []);
    } catch {
      // Ignore unauthorized/missing record
    }
  };

  const handleToolExecutionAdded = (rec: ToolExecutionRecord) => {
    setToolExecutions((prev) => [rec, ...prev.slice(0, 39)]);
  };

  const openEvidence = (ids: string[], title?: string) => {
    setEvidenceDrawer({ open: true, ids, title });
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#101715] text-[#F4F2ED] flex flex-col items-center justify-center gap-3">
        <span
          className="w-6 h-6 rounded-full border-2 border-[#DFA76E] border-t-transparent animate-spin"
          aria-hidden="true"
        />
        <p className="text-xs text-[#83948A]">Verifying session...</p>
      </div>
    );
  }

  if (!authSession) {
    return (
      <LoginPage
        adminSetupRequired={adminSetupRequired}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <>
      <LayoutShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        authSession={authSession}
        assignedShifts={assignedShifts}
        onSignOut={handleSignOut}
        onSwitchDemoPersona={authSession.isDemo ? handleSwitchDemoPersona : undefined}
        onResetDemo={authSession.isDemo ? handleResetDemo : undefined}
        demoBusy={demoBusy}
      >
        {activeSection === 'home' && (
          <HomePage
            health={health}
            authSession={authSession}
            assignedShifts={assignedShifts}
            activeHandover={activeHandover}
            supervisorSummary={supervisorSummary}
            onStartOrResumeHandover={() => setActiveSection('handover')}
            onNavigate={setActiveSection}
          />
        )}

        {(activeSection === 'my_shift' ||
          activeSection === 'responsibilities' ||
          activeSection === 'shift_monitoring' ||
          activeSection === 'escalations') && (
          <MyShiftPage
            mode={activeSection}
            authSession={authSession}
            assignedShifts={assignedShifts}
            handovers={handovers}
            onSelectHandover={handleSelectHandover}
            onNavigate={setActiveSection}
            onOpenEvidence={openEvidence}
          />
        )}

        {activeSection === 'handover' && (
          <HandoverPage
            health={health}
            authSession={authSession}
            assignedShifts={assignedShifts}
            sessionToken={sessionToken}
            activeHandover={activeHandover}
            workspaceMode={workspaceMode}
            noiseShield={noiseShield}
            language={language}
            onChangeLanguage={setLanguage}
            onHandoverUpdated={(id) => refreshData(id, authSession)}
            onFindingsUpdated={setFindings}
            onToolExecutionAdded={handleToolExecutionAdded}
            onOpenEvidence={openEvidence}
            onOpenToolLogs={
              canonicalRole === UserRole.ADMIN ? () => setActiveSection('diagnostics') : undefined
            }
            onNavigate={setActiveSection}
          />
        )}

        {activeSection === 'review' && (
          <ReviewPage
            handovers={handovers}
            activeHandover={activeHandover}
            authSession={authSession}
            onSelectHandover={(id) => void handleSelectHandover(id)}
            onRefreshAll={(id) => refreshData(id, authSession)}
            onOpenEvidence={openEvidence}
            onNavigate={setActiveSection}
          />
        )}

        {activeSection === 'history' && (
          <HandoverHistoryPage
            handovers={handovers}
            activeHandover={activeHandover}
            summary={supervisorSummary}
            onSelectHandover={(id) => handleSelectHandover(id)}
            onNavigate={setActiveSection}
          />
        )}

        {activeSection === 'how_it_works' && (
          <HowItWorksPage
            health={health}
            isDemoWorkspace={Boolean(authSession.isDemo)}
            demoBusy={demoBusy}
            onLaunchGuidedDemo={authSession.isDemo ? handleLaunchGuidedDemo : undefined}
            onNavigate={setActiveSection}
          />
        )}

        {activeSection === 'knowledge' && (
          <EnterpriseKnowledgePage health={health} authSession={authSession} />
        )}

        {activeSection === 'analytics' && <AnalyticsRoiPage workspaceMode={workspaceMode} />}

        {activeSection === 'employees' && canonicalRole === UserRole.ADMIN && (
          <EmployeeManagementPage authSession={authSession} />
        )}

        {activeSection === 'shifts' && canonicalRole === UserRole.ADMIN && (
          <ShiftManagementPage onShiftsChanged={() => refreshData(activeHandover?.id, authSession)} />
        )}

        {(activeSection === 'profile' || activeSection === 'diagnostics') && (
          <ProfileSettingsPage
            mode={activeSection === 'diagnostics' && canonicalRole === UserRole.ADMIN ? 'diagnostics' : 'profile'}
            authSession={authSession}
            health={health}
            language={language}
            onChangeLanguage={setLanguage}
            noiseShield={noiseShield}
            onChangeNoiseShield={setNoiseShield}
            toolExecutions={toolExecutions}
            onRefreshHealth={async () => {
              const h = await fetchHealth();
              setHealth(h);
            }}
            onSignOut={handleSignOut}
          />
        )}
      </LayoutShell>

      <EvidenceDrawer
        open={evidenceDrawer.open}
        title={evidenceDrawer.title}
        evidenceIds={evidenceDrawer.ids}
        onClose={() => setEvidenceDrawer((prev) => ({ ...prev, open: false }))}
      />
    </>
  );
}

export default App;
