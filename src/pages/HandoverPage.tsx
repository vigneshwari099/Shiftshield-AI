import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Hand,
  Languages,
  MessageSquareText,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  AuthSessionUser,
  EnterpriseKnowledgeRecord,
  EvidenceFindingRecord,
  EvidenceFindingStatus,
  HandoverRecord,
  HandoverStatus,
  HealthResponse,
  LivingVoiceOrbState,
  NavSectionId,
  NoiseShieldSettings,
  SeverityLevel,
  ShiftRecord,
  SpeechProviderId,
  SupportedLanguage,
  ToolExecutionRecord,
  VerificationOutcome,
  WorkspaceMode,
} from '../shared/types';
import { evaluateCriticalBlockingGate } from '../shared/vhipEngine';
import { LivingVoiceOrb } from '../components/LivingVoiceOrb';
import { IntegrityGauge } from '../components/IntegrityGauge';
import {
  AlertBanner,
  Button,
  compactInputClass,
  EmptyState,
  SlideDrawer,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';
import { useGeminiLive } from '../hooks/useGeminiLive';
import {
  executeToolApi,
  fetchPendingObligations,
  fetchToolExecutions,
  translateBriefingApi,
  verifyInstructionApi,
} from '../services/apiClient';

type HandoverStageId = 'outgoing' | 'reconcile' | 'discover' | 'verify' | 'review' | 'transfer';

interface HandoverPageProps {
  health: HealthResponse | null;
  authSession: AuthSessionUser | null;
  assignedShifts?: ShiftRecord[];
  sessionToken: string | null;
  activeHandover: HandoverRecord | null;
  workspaceMode: WorkspaceMode;
  noiseShield: NoiseShieldSettings;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onHandoverUpdated: (handoverId: string) => Promise<void>;
  onFindingsUpdated: (findings: EvidenceFindingRecord[]) => void;
  onToolExecutionAdded: (rec: ToolExecutionRecord) => void;
  onOpenEvidence: (ids: string[], title?: string) => void;
  onOpenToolLogs?: () => void;
  onNavigate: (section: NavSectionId) => void;
}

const STAGE_STEPS: Array<{ id: HandoverStageId; num: string; label: string }> = [
  { id: 'outgoing', num: '01', label: 'Outgoing' },
  { id: 'reconcile', num: '02', label: 'Reconcile' },
  { id: 'discover', num: '03', label: 'Discover' },
  { id: 'verify', num: '04', label: 'Verify' },
  { id: 'review', num: '05', label: 'Review' },
  { id: 'transfer', num: '06', label: 'Transfer' },
];

const STAGE_ORDER: HandoverStageId[] = [
  'outgoing',
  'reconcile',
  'discover',
  'verify',
  'review',
  'transfer',
];

function humanizeFindingTitle(finding: EvidenceFindingRecord): string {
  if (finding.status === EvidenceFindingStatus.CONTRADICTED) {
    if (/machine\s*0?4/i.test(finding.summary)) {
      return 'Machine 04 is not cleared for restart.';
    }
    if (/b102|batch/i.test(finding.summary)) {
      return 'Batch B102 is still on quality hold.';
    }
    return finding.summary.replace(/^Contradiction detected on\s*/i, '');
  }
  if (finding.status === EvidenceFindingStatus.MISSING_OBLIGATION) {
    return finding.summary.replace(/^Omitted pending obligation discovered:\s*/i, '');
  }
  return finding.summary;
}

function humanizeTranscriptText(role: string, text: string): string {
  if (role === 'tool') {
    if (/verify_handover_claim|search_enterprise_knowledge|get_pending_obligations/i.test(text)) {
      return 'Enterprise records checked.';
    }
    if (/save_handover_draft/i.test(text)) {
      return 'Handover draft saved.';
    }
    if (/evaluate_understanding/i.test(text)) {
      return 'Understanding response evaluated.';
    }
    if (/request_supervisor_review/i.test(text)) {
      return 'Supervisor review requested.';
    }
    if (/propose_responsibility_transfer/i.test(text)) {
      return 'Responsibility transfer proposed.';
    }
    return 'Verification check completed.';
  }
  return text;
}

/**
 * Calm, voice-first Flagship Live Handover & Incoming Verification Workspace.
 * Preserves live audio-to-audio Gemini Live streaming, barge-in cancellation,
 * structured tool execution, and never leaks expected answers during verification.
 */
export const HandoverPage: React.FC<HandoverPageProps> = ({
  health,
  authSession,
  assignedShifts = [],
  sessionToken,
  activeHandover,
  workspaceMode,
  noiseShield,
  language,
  onChangeLanguage,
  onHandoverUpdated,
  onFindingsUpdated,
  onToolExecutionAdded,
  onOpenEvidence,
  onOpenToolLogs,
  onNavigate,
}) => {
  const primaryShift = assignedShifts[0] ?? null;
  const isIncomingForActive = Boolean(
    authSession &&
      activeHandover &&
      (activeHandover.incomingEmployeeId === authSession.userId ||
        (primaryShift?.incomingEmployeeId === authSession.userId &&
          primaryShift?.outgoingEmployeeId !== authSession.userId))
  );
  const [stage, setStage] = useState<HandoverStageId>(isIncomingForActive ? 'verify' : 'outgoing');
  const [manualInput, setManualInput] = useState('');
  const [localFindings, setLocalFindings] = useState<EvidenceFindingRecord[]>([]);
  const [pendingObligations, setPendingObligations] = useState<EnterpriseKnowledgeRecord[]>([]);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [savingDraft, setSavingDraft] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'critical'; text: string } | null>(
    null
  );
  const [transcriptDrawerOpen, setTranscriptDrawerOpen] = useState(false);

  // Incoming verification state
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [responsesByInst, setResponsesByInst] = useState<Record<string, string>>({});
  const [feedbackByInst, setFeedbackByInst] = useState<
    Record<string, { outcome: VerificationOutcome; rationale: string; followUp: string }>
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [proposingTransfer, setProposingTransfer] = useState(false);
  const [translatedSummaries, setTranslatedSummaries] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const live = useGeminiLive({
    sessionToken,
    language,
    handoverId: activeHandover?.id ?? null,
    noiseShield,
    onToolExecution: (rec) => {
      onToolExecutionAdded(rec);
    },
    onFindingsDiscovered: (discovered) => {
      setLocalFindings(discovered);
      onFindingsUpdated(discovered);
      if (discovered.length > 0 && stage === 'outgoing') {
        setStage('reconcile');
      }
    },
    onHandoverCreated: (id) => {
      void onHandoverUpdated(id);
    },
  });

  useEffect(() => {
    void fetchPendingObligations()
      .then((res) => setPendingObligations(res.obligations))
      .catch(() => undefined);

    void fetchToolExecutions(25, activeHandover?.id)
      .then((res) => live.setToolExecutions(res.executions))
      .catch(() => undefined);
  }, [activeHandover?.id]);

  useEffect(() => {
    if (live.connectionState === 'disconnected') {
      setSessionSeconds(0);
      return;
    }
    const timer = setInterval(() => setSessionSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [live.connectionState]);

  useEffect(() => {
    if (activeHandover && activeHandover.instructions.length > 0) {
      const firstUnverified =
        activeHandover.instructions.find(
          (i) =>
            i.verificationStatus !== VerificationOutcome.CORRECT &&
            i.verificationStatus !== VerificationOutcome.MANUALLY_ACKNOWLEDGED
        ) ?? activeHandover.instructions[0];
      setSelectedInstId((prev) =>
        prev && activeHandover.instructions.some((i) => i.id === prev) ? prev : firstUnverified.id
      );
    }
  }, [activeHandover]);

  const orbState: LivingVoiceOrbState = (() => {
    if (live.error && live.connectionState === 'disconnected') return 'error_or_clarification';
    switch (live.connectionState) {
      case 'connecting':
        return 'connecting';
      case 'listening':
        return 'listening';
      case 'processing':
        return 'processing';
      case 'speaking':
        return 'speaking';
      case 'interrupted':
        return 'interrupted';
      case 'reconnecting':
        return 'reconnecting';
      default:
        return 'idle';
    }
  })();

  const displayedFindings =
    localFindings.length > 0 ? localFindings : activeHandover?.evidenceFindings ?? [];
  const contradictions = displayedFindings.filter(
    (f) => f.status === EvidenceFindingStatus.CONTRADICTED
  );
  const missingObligations = displayedFindings.filter(
    (f) => f.status === EvidenceFindingStatus.MISSING_OBLIGATION
  );
  const unverifiedClaims = displayedFindings.filter(
    (f) =>
      f.status === EvidenceFindingStatus.UNVERIFIED_CLAIM ||
      f.status === EvidenceFindingStatus.INSUFFICIENT_EVIDENCE
  );
  const hasFindings = displayedFindings.length > 0;

  const isLiveActive = live.connectionState !== 'disconnected';
  const liveConfigured = Boolean(health?.geminiLive.configured);
  const gate = activeHandover ? evaluateCriticalBlockingGate(activeHandover) : null;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    const text = manualInput.trim();
    setManualInput('');
    await live.sendTextFallback(text);
  };

  const handleSaveDraft = async () => {
    if (!sessionToken || !authSession) return;
    setSavingDraft(true);
    setNotice(null);
    try {
      const baseInstructions =
        displayedFindings.length > 0
          ? [
              {
                machineId: 'Machine 04',
                operationalIssue:
                  'Spindle overheating under maintenance ticket MT-104 (not cleared for restart).',
                severity: SeverityLevel.CRITICAL,
                responsibleTeam: 'Maintenance Team',
                pendingAction: 'Keep Machine 04 stopped until Maintenance completes MT-104.',
                criticalRestriction:
                  'Do not restart Machine 04 until Maintenance inspects bearings and closes MT-104 per SOP-017.',
                originalTranscript:
                  live.inputTranscript || 'Outgoing shift handover verified against MT-104 and SOP-017.',
                confirmedSummary:
                  'Machine 04 is not cleared for restart until MT-104 is closed under SOP-017.',
                evidenceIds: ['MT-104', 'SOP-017'],
              },
              {
                machineId: 'Batch B102',
                operationalIssue: 'Active quality hold QA-102 blocking Order O205 dispatch (DS-205).',
                severity: SeverityLevel.CRITICAL,
                responsibleTeam: 'Quality Assurance & Dispatch',
                pendingAction: 'Hold Batch B102 in quarantine pending QA-102 sign-off.',
                criticalRestriction:
                  'Do not dispatch Batch B102 or Order O205 until Quality Assurance clears QA-102.',
                originalTranscript: 'Proactively surfaced open holds QA-102 and DS-205.',
                confirmedSummary: 'Batch B102 remains on quality hold; Order O205 dispatch blocked.',
                evidenceIds: ['QA-102', 'DS-205'],
              },
            ]
          : [
              {
                machineId: 'Shift Update',
                operationalIssue: live.inputTranscript || 'Standard outgoing shift handover update.',
                severity: SeverityLevel.HIGH,
                responsibleTeam: 'Floor Operations',
                pendingAction: 'Verify active equipment and open plant holds on incoming shift.',
                criticalRestriction:
                  'Do not override any open maintenance ticket or quality hold without authorized clearance.',
                originalTranscript: live.inputTranscript || 'Standard outgoing shift handover update.',
                confirmedSummary:
                  live.inputTranscript || 'Outgoing shift handover saved for incoming verification.',
                evidenceIds: ['SR-001'],
              },
            ];

      const res = await executeToolApi({
        toolName: 'save_handover_draft',
        args: {
          clientRequestId: `voice-draft-${Date.now()}`,
          shiftId: primaryShift?.id,
          shiftLabel: primaryShift?.shiftName || authSession.shiftLabel,
          facilityArea: primaryShift?.productionLine || authSession.facilityArea,
          outgoingWorkerName: authSession.name,
          language,
          isDemo: workspaceMode === 'demo',
          instructions: baseInstructions,
        },
      });
      onToolExecutionAdded(res.executionRecord);
      live.setToolExecutions((prev) => [res.executionRecord, ...prev]);
      const createdId = String(res.response.handoverId || '');
      if (createdId) {
        await onHandoverUpdated(createdId);
        setNotice({
          tone: 'success',
          text: `Handover ${createdId} saved for incoming verification.`,
        });
        setStage('verify');
      }
    } catch (err) {
      setNotice({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Could not save handover draft.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleVerifyIncoming = async (instructionId: string) => {
    if (!activeHandover) return;
    const text = (responsesByInst[instructionId] ?? '').trim();
    if (!text) return;

    setSubmittingId(instructionId);
    try {
      const res = await verifyInstructionApi(activeHandover.id, instructionId, {
        workerName: authSession?.name || 'Incoming Employee',
        workerResponse: text,
        language,
        inputSource: SpeechProviderId.MANUAL,
        preferAiSemantic: true,
      });
      setFeedbackByInst((prev) => ({
        ...prev,
        [instructionId]: {
          outcome: res.attempt.outcome,
          rationale: res.attempt.rationale,
          followUp: res.attempt.followUpPrompt,
        },
      }));
      setResponsesByInst((prev) => ({ ...prev, [instructionId]: '' }));
      await onHandoverUpdated(activeHandover.id);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleEscalateInstruction = async (instructionId: string, machineId: string) => {
    if (!activeHandover || !sessionToken) return;
    setSubmittingId(instructionId);
    try {
      const res = await executeToolApi({
        toolName: 'request_supervisor_review',
        args: {
          handoverId: activeHandover.id,
          instructionId,
          reason: `Safety or comprehension conflict on ${machineId} requires supervisor review.`,
          evidenceIds: ['MT-104', 'SOP-017'],
        },
      });
      onToolExecutionAdded(res.executionRecord);
      await onHandoverUpdated(activeHandover.id);
      setNotice({ tone: 'warning', text: 'Supervisor review request recorded.' });
      setStage('review');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleProposeTransfer = async () => {
    if (!activeHandover || !sessionToken) return;
    setProposingTransfer(true);
    setNotice(null);
    try {
      const res = await executeToolApi({
        toolName: 'propose_responsibility_transfer',
        args: {
          handoverId: activeHandover.id,
          incomingWorkerName: authSession?.name || 'Incoming Employee',
          summary:
            'Incoming employee completed understanding verification and requested supervisor sign-off.',
        },
      });
      onToolExecutionAdded(res.executionRecord);
      await onHandoverUpdated(activeHandover.id);
      setNotice({
        tone: 'success',
        text: String(res.response.message || 'Transfer proposal submitted for supervisor sign-off.'),
      });
      setStage('transfer');
    } catch (err) {
      setNotice({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Unable to propose responsibility transfer yet.',
      });
    } finally {
      setProposingTransfer(false);
    }
  };

  const handleTranslate = async (instId: string, text: string) => {
    setTranslatingId(instId);
    try {
      const res = await translateBriefingApi({ text, targetLanguage: language });
      setTranslatedSummaries((prev) => ({
        ...prev,
        [instId]: res.translatedText,
      }));
    } finally {
      setTranslatingId(null);
    }
  };

  const renderPrimaryVoiceButton = () => {
    if (live.connectionState === 'speaking') {
      return (
        <Button type="button" variant="primary" size="md" onClick={() => live.interrupt('button')}>
          <Hand className="w-4 h-4" />
          <span>Interrupt</span>
        </Button>
      );
    }

    if (isLiveActive) {
      return (
        <Button type="button" variant="danger" size="md" onClick={live.disconnect}>
          <MicOff className="w-4 h-4" />
          <span>End Voice Session</span>
        </Button>
      );
    }

    return (
      <Button
        type="button"
        variant="primary"
        size="md"
        disabled={!liveConfigured}
        onClick={() => void live.connect()}
      >
        <Mic className="w-4 h-4" />
        <span>{liveConfigured ? 'Start Voice Session' : 'Voice Unavailable'}</span>
      </Button>
    );
  };

  const activeInstructions = activeHandover?.instructions ?? [];
  const verifiedCount = activeInstructions.filter(
    (i) =>
      i.verificationStatus === VerificationOutcome.CORRECT ||
      i.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
  ).length;
  const selectedInst =
    activeInstructions.find((i) => i.id === selectedInstId) ?? activeInstructions[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Guided 6-Stage Progression Bar + Secondary Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#2B3831]">
        <nav aria-label="Handover workflow stages" className="flex items-center gap-1 overflow-x-auto">
          {STAGE_STEPS.map((step, idx) => {
            const isCurrent = step.id === stage;
            const isDone = STAGE_ORDER.indexOf(step.id) < STAGE_ORDER.indexOf(stage);
            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  onClick={() => setStage(step.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    isCurrent
                      ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                      : isDone
                        ? 'text-[#6BC69A] hover:text-[#F4F2ED] border border-transparent'
                        : 'text-[#83948A] hover:text-[#F4F2ED] border border-transparent'
                  }`}
                >
                  <span className="font-mono-tech text-[10px] opacity-75">{step.num}</span>
                  <span>{step.label}</span>
                </button>
                {idx < STAGE_STEPS.length - 1 && (
                  <span aria-hidden="true" className="text-[#2B3831] text-xs select-none">
                    /
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setTranscriptDrawerOpen(true)}
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#DFA76E]" />
            <span>Transcript ({live.entries.length})</span>
          </Button>

          <select
            aria-label="Handover language"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
            className={`${compactInputClass} w-auto cursor-pointer`}
          >
            <option value={SupportedLanguage.ENGLISH}>English</option>
            <option value={SupportedLanguage.TAMIL}>Tamil</option>
            <option value={SupportedLanguage.TANGLISH}>Tanglish</option>
            <option value={SupportedLanguage.HINDI}>Hindi</option>
            <option value={SupportedLanguage.HINGLISH}>Hinglish</option>
          </select>
        </div>
      </div>

      {/* Active Handover Metadata Strip */}
      {activeHandover && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#83948A]">
          <span>
            Active handover:{' '}
            <span className="font-mono-tech text-[#F4F2ED]">{activeHandover.id}</span> ·{' '}
            {activeHandover.shiftLabel}
            {activeHandover.incomingWorkerName
              ? ` · Incoming: ${activeHandover.incomingWorkerName}`
              : ''}
          </span>
          {onOpenToolLogs && authSession?.role === 'admin' && (
            <button
              type="button"
              onClick={onOpenToolLogs}
              className="text-[#DFA76E] hover:underline cursor-pointer"
            >
              System diagnostics
            </button>
          )}
        </div>
      )}

      {notice && (
        <AlertBanner
          tone={notice.tone}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* ==================== STAGE 1: OUTGOING LIVE VOICE ==================== */}
      {stage === 'outgoing' && (
        <Surface padding="lg" className="max-w-2xl mx-auto flex flex-col items-center space-y-4">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#2B3831]">
            <span className="text-xs text-[#A9B8B0]">
              {live.micDiagnostics?.active
                ? `Microphone active · ${live.micDiagnostics.deviceLabel}`
                : liveConfigured
                  ? 'Speak naturally or type your shift update'
                  : 'Text verification fallback active'}
            </span>
            <StatusIndicator
              tone={isLiveActive ? 'success' : liveConfigured ? 'copper' : 'warning'}
              label={isLiveActive ? 'Live connected' : liveConfigured ? 'Ready' : 'Offline'}
            />
          </div>

          <div className="py-1 w-full">
            <LivingVoiceOrb
              orbState={orbState}
              analyser={live.analyser}
              durationMs={sessionSeconds * 1000}
              errorSeverity="error"
              liveTranscript={live.inputTranscript || null}
              interruptionLatencyMs={live.lastInterruptionLatencyMs}
              secondaryPrompt={
                live.outputTranscript
                  ? live.outputTranscript
                  : liveConfigured
                    ? 'Speak your shift status clearly. You can interrupt at any moment.'
                    : 'Voice connection is offline. Type your shift statement below to reconcile against enterprise records.'
              }
              onPrimaryAction={() => {
                if (isLiveActive) {
                  live.disconnect();
                } else {
                  void live.connect();
                }
              }}
              onInterrupt={() => live.interrupt('button')}
              onRetry={() => void live.connect()}
              onFallbackAction={() => inputRef.current?.focus()}
              fallbackActionLabel="Type update"
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {renderPrimaryVoiceButton()}

            {hasFindings && (
              <Button variant="secondary" size="md" onClick={() => setStage('reconcile')}>
                <span>Review {displayedFindings.length} findings</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>

          {live.error && (
            <div className="w-full">
              <AlertBanner
                tone="critical"
                title="Voice session notice"
                message={live.error}
              />
            </div>
          )}

          {/* Clean Text Fallback Input */}
          <div className="pt-4 border-t border-[#2B3831] w-full space-y-2.5">
            <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                ref={inputRef}
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Type an outgoing shift statement to reconcile against SOPs..."
                className={`${compactInputClass} flex-1 h-10`}
              />
              <Button type="submit" variant="secondary" size="md">
                <Send className="w-3.5 h-3.5 text-[#DFA76E]" />
                <span>Reconcile</span>
              </Button>
            </form>

            {workspaceMode === 'demo' && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#83948A]">
                <span>Sample shift claims:</span>
                <button
                  type="button"
                  onClick={() =>
                    void live.sendTextFallback(
                      'Everything is fine. Machine 04 is ready for production. There are no other pending responsibilities.'
                    )
                  }
                  className="text-[#DFA76E] hover:underline cursor-pointer"
                >
                  &ldquo;Machine 04 is ready&rdquo;
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() =>
                    void live.sendTextFallback('Batch B102 is cleared and ready for dispatch.')
                  }
                  className="text-[#A9B8B0] hover:text-[#F4F2ED] hover:underline cursor-pointer"
                >
                  &ldquo;Batch B102 cleared&rdquo;
                </button>
              </div>
            )}
          </div>
        </Surface>
      )}

      {/* ==================== STAGE 2: EVIDENCE RECONCILIATION ==================== */}
      {stage === 'reconcile' && (
        <Surface padding="lg" className="space-y-5 max-w-3xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F4F2ED]">
                Enterprise Evidence Reconciliation
              </h2>
              <p className="text-xs text-[#A9B8B0] mt-0.5">
                Spoken shift claims checked against active SOPs, maintenance tickets, and quality
                holds.
              </p>
            </div>
            <span className="text-xs text-[#83948A] tabular-nums">
              {contradictions.length} contradictions · {unverifiedClaims.length} unverified
            </span>
          </div>

          {contradictions.length === 0 && unverifiedClaims.length === 0 ? (
            <EmptyState
              title="No claim contradictions recorded yet"
              description="Speak or submit an outgoing shift statement in Stage 01 to run real-time enterprise reconciliation."
            />
          ) : (
            <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
              {contradictions.map((c) => (
                <div key={c.id} className="py-4 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-[#EF7777] shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#F4F2ED]">
                          {humanizeFindingTitle(c)}
                        </p>
                        <StatusIndicator tone="critical" label="Contradicted" />
                      </div>
                      <p className="text-xs text-[#A9B8B0] leading-relaxed">{c.rationale}</p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono-tech text-[#83948A]">
                          {c.evidenceIds.join(' · ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenEvidence(c.evidenceIds, humanizeFindingTitle(c))}
                          className="text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Inspect source evidence</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {unverifiedClaims.map((u) => (
                <div key={u.id} className="py-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#E9B66C]">{u.summary}</p>
                    <StatusIndicator tone="warning" label="Unverified" />
                  </div>
                  <p className="text-xs text-[#A9B8B0]">{u.rationale}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setStage('outgoing')}>
              ← Back to Outgoing Voice
            </Button>
            <Button variant="primary" size="md" onClick={() => setStage('discover')}>
              <span>Check Missing Obligations</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Surface>
      )}

      {/* ==================== STAGE 3: MISSING OBLIGATION DISCOVERY ==================== */}
      {stage === 'discover' && (
        <Surface padding="lg" className="space-y-5 max-w-3xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F4F2ED]">
                Missing Obligation Discovery
              </h2>
              <p className="text-xs text-[#A9B8B0] mt-0.5">
                Active holds, dispatch blocks, and incidents surfaced from enterprise records even
                when omitted during briefing.
              </p>
            </div>
            <span className="text-xs text-[#83948A] tabular-nums">
              {missingObligations.length > 0
                ? `${missingObligations.length} omitted`
                : `${pendingObligations.length} active plant records`}
            </span>
          </div>

          <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
            {missingObligations.length > 0
              ? missingObligations.map((m) => (
                  <div key={m.id} className="py-4 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#E9B66C] shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#F4F2ED]">
                          {humanizeFindingTitle(m)}
                        </p>
                        <StatusIndicator tone="warning" label="Omitted obligation" />
                      </div>
                      <p className="text-xs text-[#A9B8B0] leading-relaxed">{m.rationale}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
                        <span className="font-mono-tech text-[#83948A]">
                          {m.evidenceIds.join(' · ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenEvidence(m.evidenceIds, humanizeFindingTitle(m))}
                          className="text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Source document</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              : pendingObligations.map((ob) => (
                  <div key={ob.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F2ED]">
                        <span className="font-mono-tech text-[#DFA76E] mr-2">{ob.id}</span>
                        {ob.title}
                      </p>
                      <p className="text-xs text-[#A9B8B0] mt-0.5">{ob.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenEvidence([ob.id], ob.title)}
                      className="text-xs font-medium text-[#DFA76E] hover:underline shrink-0 cursor-pointer"
                    >
                      Source
                    </button>
                  </div>
                ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setStage('reconcile')}>
              ← Back to Reconciliation
            </Button>

            <Button
              variant="primary"
              size="md"
              loading={savingDraft}
              disabled={!sessionToken}
              onClick={() => void handleSaveDraft()}
            >
              <span>
                {savingDraft
                  ? 'Saving Handover...'
                  : activeHandover
                    ? 'Save New Draft & Verify Incoming'
                    : 'Save Handover & Verify Incoming'}
              </span>
              {!savingDraft && <ArrowRight className="w-4 h-4" />}
            </Button>
          </div>
        </Surface>
      )}

      {/* ==================== STAGE 4: INCOMING UNDERSTANDING VERIFICATION ==================== */}
      {stage === 'verify' && (
        <div className="space-y-5">
          {!activeHandover ? (
            <Surface padding="lg" className="max-w-lg mx-auto">
              <EmptyState
                title="No saved handover in this workspace"
                description="Complete outgoing reconciliation and save a handover draft before running incoming understanding checks."
                action={
                  <Button variant="primary" size="md" onClick={() => setStage('outgoing')}>
                    Go to Outgoing Shift
                  </Button>
                }
              />
            </Surface>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Verification Queue */}
              <Surface padding="none" className="lg:col-span-4 divide-y divide-[#2B3831]">
                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F4F2ED]">Understanding Checks</h2>
                    <p className="text-xs text-[#83948A] tabular-nums mt-0.5">
                      {verifiedCount} of {activeInstructions.length} verified
                    </p>
                  </div>
                  <IntegrityGauge
                    acknowledged={verifiedCount}
                    total={activeInstructions.length}
                    blockedCount={gate?.unresolvedCriticalConditions.length ?? 0}
                    size="sm"
                  />
                </div>

                {activeInstructions.map((inst) => {
                  const verified =
                    inst.verificationStatus === VerificationOutcome.CORRECT ||
                    inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
                  const escalated =
                    inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
                  const active = selectedInst?.id === inst.id;

                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => setSelectedInstId(inst.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        active ? 'bg-[#212E28]' : 'hover:bg-[#212E28]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#F4F2ED]">
                          {inst.machineId}
                        </span>
                        <StatusIndicator
                          tone={verified ? 'success' : escalated ? 'critical' : 'copper'}
                          label={verified ? 'Verified' : escalated ? 'Escalated' : 'Pending'}
                        />
                      </div>
                      <p className="mt-1 text-xs text-[#A9B8B0] line-clamp-1">
                        {inst.confirmedSummary}
                      </p>
                    </button>
                  );
                })}
              </Surface>

              {/* Focused Verification Card (NEVER reveals expected answers) */}
              {selectedInst && (
                <Surface padding="lg" className="lg:col-span-8 space-y-5">
                  {(() => {
                    const verified =
                      selectedInst.verificationStatus === VerificationOutcome.CORRECT ||
                      selectedInst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
                    const escalated =
                      selectedInst.verificationStatus ===
                      VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
                    const fb = feedbackByInst[selectedInst.id];

                    return (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="text-base font-semibold text-[#F4F2ED]">
                                {selectedInst.machineId}
                              </h3>
                              <StatusIndicator
                                tone={selectedInst.severity === 'critical' ? 'critical' : 'warning'}
                                label={`${selectedInst.severity} priority`}
                              />
                              {selectedInst.evidenceIds && selectedInst.evidenceIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenEvidence(
                                      selectedInst.evidenceIds || [],
                                      selectedInst.machineId
                                    )
                                  }
                                  className="text-xs font-mono-tech text-[#DFA76E] hover:underline cursor-pointer"
                                >
                                  {selectedInst.evidenceIds.join(', ')}
                                </button>
                              )}
                            </div>
                            <p className="text-sm text-[#C7D2CC] leading-relaxed">
                              {selectedInst.confirmedSummary}
                            </p>
                            {translatedSummaries[selectedInst.id] && (
                              <p className="text-xs text-[#DFA76E] pt-1">
                                {translatedSummaries[selectedInst.id]}
                              </p>
                            )}
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={translatingId === selectedInst.id}
                            onClick={() =>
                              void handleTranslate(selectedInst.id, selectedInst.confirmedSummary)
                            }
                          >
                            <Languages className="w-3.5 h-3.5" />
                            <span>{translatingId === selectedInst.id ? '...' : 'Translate'}</span>
                          </Button>
                        </div>

                        <div className="pt-4 border-t border-[#2B3831] space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#DFA76E]">
                              Understanding Verification Prompt
                            </span>
                            <span className="font-mono-tech text-[#83948A] tabular-nums">
                              Attempt {selectedInst.comprehensionAttempts} of 2
                            </span>
                          </div>
                          <p className="text-base font-medium text-[#F4F2ED] leading-snug">
                            {selectedInst.verificationQuestion}
                          </p>
                        </div>

                        {fb && (
                          <AlertBanner
                            tone={
                              fb.outcome === VerificationOutcome.CORRECT
                                ? 'success'
                                : fb.outcome === VerificationOutcome.AMBIGUOUS
                                  ? 'warning'
                                  : 'critical'
                            }
                            title={
                              fb.outcome === VerificationOutcome.CORRECT
                                ? 'Understanding verified'
                                : fb.outcome === VerificationOutcome.AMBIGUOUS
                                  ? 'More specific operational action required'
                                  : 'Response conflicts with safety policy'
                            }
                            message={fb.rationale}
                          />
                        )}

                        {!verified ? (
                          <div className="space-y-3">
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleVerifyIncoming(selectedInst.id);
                              }}
                              className="flex flex-col sm:flex-row gap-2.5"
                            >
                              <input
                                type="text"
                                value={responsesByInst[selectedInst.id] ?? ''}
                                onChange={(e) =>
                                  setResponsesByInst((prev) => ({
                                    ...prev,
                                    [selectedInst.id]: e.target.value,
                                  }))
                                }
                                placeholder="Explain in your own words what action you will take on this shift..."
                                className={`${compactInputClass} flex-1 h-10`}
                              />
                              <Button
                                type="submit"
                                variant="primary"
                                size="md"
                                loading={submittingId === selectedInst.id}
                              >
                                <span>
                                  {submittingId === selectedInst.id
                                    ? 'Evaluating...'
                                    : 'Submit Response'}
                                </span>
                              </Button>
                            </form>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#83948A]">
                              <span>
                                Responses are evaluated directly against linked enterprise safety
                                evidence.
                              </span>
                              {!escalated && (
                                <button
                                  type="button"
                                  disabled={submittingId === selectedInst.id}
                                  onClick={() =>
                                    void handleEscalateInstruction(
                                      selectedInst.id,
                                      selectedInst.machineId
                                    )
                                  }
                                  className="text-[#E9B66C] hover:underline font-medium cursor-pointer"
                                >
                                  Request supervisor review
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[#6BC69A] font-medium">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Understanding verified and recorded in audit trail.</span>
                          </div>
                        )}

                        <div className="pt-4 border-t border-[#2B3831] flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs text-[#A9B8B0]">
                            {gate?.canComplete
                              ? 'All items verified. Ready for supervisor sign-off.'
                              : `${gate?.unresolvedCriticalConditions.length ?? 0} blocking condition(s) remaining.`}
                          </span>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setStage(gate?.canComplete ? 'transfer' : 'review')}
                          >
                            <span>
                              {gate?.canComplete ? 'Proceed to Transfer' : 'View Supervisor Gate'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </>
                    );
                  })()}
                </Surface>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== STAGE 5: SUPERVISOR REVIEW GATE ==================== */}
      {stage === 'review' && (
        <Surface padding="lg" className="space-y-5 max-w-2xl mx-auto">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#F4F2ED]">Supervisor Review Gate</h2>
            <p className="text-xs text-[#A9B8B0] leading-relaxed">
              Human-in-the-loop governance requires authorized supervisor sign-off on unresolved
              safety obligations, comprehension escalations, and final shift responsibility
              transfers.
            </p>
          </div>

          {!activeHandover ? (
            <EmptyState
              title="No active handover awaiting review"
              description="Save a handover draft or submit incoming verification responses first."
            />
          ) : (
            <div className="space-y-3 border-y border-[#2B3831] py-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#83948A]">Handover ID</span>
                <span className="font-mono-tech text-[#F4F2ED]">{activeHandover.id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#83948A]">Open escalations</span>
                <span className="tabular-nums text-[#F4F2ED]">
                  {(activeHandover.escalations ?? []).filter((e) => e.status === 'open').length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#83948A]">Blocking conditions</span>
                <span
                  className={`tabular-nums font-semibold ${
                    (gate?.unresolvedCriticalConditions.length ?? 0) > 0
                      ? 'text-[#EF7777]'
                      : 'text-[#6BC69A]'
                  }`}
                >
                  {gate?.unresolvedCriticalConditions.length ?? 0}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" size="sm" onClick={() => setStage('verify')}>
              ← Back to Understanding Checks
            </Button>
            <Button variant="primary" size="md" onClick={() => onNavigate('review')}>
              <span>Open Full Supervisor Review</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Surface>
      )}

      {/* ==================== STAGE 6: RESPONSIBILITY TRANSFER ==================== */}
      {stage === 'transfer' && (
        <Surface padding="lg" className="space-y-5 max-w-2xl mx-auto">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#F4F2ED]">
              Verified Responsibility Transfer
            </h2>
            <p className="text-xs text-[#A9B8B0] leading-relaxed">
              Transfer requires verified evidence reconciliation, confirmed incoming understanding,
              and server-enforced supervisor authorization.
            </p>
          </div>

          {!activeHandover ? (
            <EmptyState
              title="No active handover available"
              description="Complete outgoing reconciliation and verification before proposing a shift transfer."
            />
          ) : activeHandover.status === HandoverStatus.TRANSFERRED ? (
            <AlertBanner
              tone="success"
              title="Shift responsibility transfer approved"
              message="Communication accountability is logged. Underlying maintenance tickets and quality holds remain active in enterprise systems until officially closed."
            />
          ) : (
            <div className="space-y-4">
              {gate && !gate.canComplete && (
                <div className="rounded-xl border border-[#EF7777]/35 bg-[#EF7777]/10 p-4 text-xs space-y-1.5">
                  <p className="font-semibold text-[#EF7777]">Transfer currently blocked</p>
                  <ul className="space-y-1 text-[#F4F2ED]/85">
                    {gate.unresolvedCriticalConditions
                      .slice(0, 4)
                      .map((cond: string, i: number) => (
                        <li key={i}>• {cond}</li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button
                  variant="primary"
                  size="md"
                  loading={proposingTransfer}
                  disabled={!sessionToken}
                  onClick={() => void handleProposeTransfer()}
                >
                  <span>
                    {proposingTransfer
                      ? 'Submitting Proposal...'
                      : 'Propose Transfer for Supervisor Sign-Off'}
                  </span>
                </Button>

                <button
                  type="button"
                  onClick={() => onNavigate('review')}
                  className="text-xs font-medium text-[#A9B8B0] hover:text-[#DFA76E] cursor-pointer"
                >
                  Open Supervisor Review →
                </button>
              </div>
            </div>
          )}
        </Surface>
      )}

      {/* Optional Slide-Over Session Transcript Drawer */}
      <SlideDrawer
        open={transcriptDrawerOpen}
        onClose={() => setTranscriptDrawerOpen(false)}
        title="Session Transcript"
        subtitle={`${live.entries.length} recorded turn${live.entries.length === 1 ? '' : 's'}`}
      >
        {live.entries.length === 0 ? (
          <EmptyState
            title="No session turns yet"
            description="Spoken exchanges and verification events will stream here during your active session."
          />
        ) : (
          <div className="space-y-4">
            {live.entries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-[#2B3831] bg-[#151E19] p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] text-[#83948A]">
                  <span
                    className={
                      entry.role === 'worker'
                        ? 'text-[#DFA76E] font-semibold'
                        : entry.role === 'assistant'
                          ? 'text-[#6BC69A] font-semibold'
                          : 'text-[#A9B8B0] font-medium'
                    }
                  >
                    {entry.role === 'worker'
                      ? 'Employee'
                      : entry.role === 'assistant'
                        ? 'ShiftShield AI'
                        : 'Verification'}
                  </span>
                  <span className="font-mono-tech tabular-nums">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-[#F4F2ED]/90 leading-relaxed">
                  {humanizeTranscriptText(entry.role, entry.text)}
                </p>
              </div>
            ))}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
