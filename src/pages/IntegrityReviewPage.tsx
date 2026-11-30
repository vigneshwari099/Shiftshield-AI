import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import {
  ConversationState,
  DemoWorker,
  HandoverRecord,
  LivingVoiceOrbState,
  NoiseShieldSettings,
  OperatingMode,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../shared/types';
import { calculateIntegrityMetrics, MAX_COMPREHENSION_ATTEMPTS } from '../shared/vhipEngine';
import { apiClient } from '../services/apiClient';
import { useVoiceSession } from '../hooks/useVoiceSession';
import { LivingVoiceOrb } from '../components/LivingVoiceOrb';
import { LiveWaveform } from '../components/LiveWaveform';
import { IntegrityRing } from '../components/IntegrityRing';

interface IntegrityReviewPageProps {
  activeWorker: DemoWorker;
  language: SupportedLanguage;
  speechProvider: SpeechProviderId;
  operatingMode: OperatingMode;
  noiseShieldSettings: NoiseShieldSettings;
  aiConfigured: boolean;
  selectedHandoverId: string | null;
  onHandoverUpdated: (handover: HandoverRecord) => void;
  onOpenSupervisor: () => void;
}

export const IntegrityReviewPage: React.FC<IntegrityReviewPageProps> = ({
  activeWorker,
  language,
  speechProvider,
  operatingMode,
  noiseShieldSettings,
  aiConfigured,
  selectedHandoverId,
  onHandoverUpdated,
  onOpenSupervisor,
}) => {
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [handover, setHandover] = useState<HandoverRecord | null>(null);
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [answerInput, setAnswerInput] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [vhipState, setVhipState] = useState<ConversationState>(ConversationState.VERIFICATION_IN_PROGRESS);
  const [lastFeedback, setLastFeedback] = useState<{
    outcome: VerificationOutcome;
    rationale: string;
    followUpPrompt: string;
    engine: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const answerInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    try {
      const { handovers: list } = await apiClient.listHandovers();
      setHandovers(list);
      const targetId = selectedHandoverId ?? list[0]?.id;
      if (targetId) {
        const { handover: full } = await apiClient.getHandover(targetId);
        setHandover(full);
        onHandoverUpdated(full);
        const firstPending =
          full.instructions.find(
            (i) =>
              i.verificationStatus !== VerificationOutcome.CORRECT &&
              i.verificationStatus !== VerificationOutcome.MANUALLY_ACKNOWLEDGED
          ) ?? full.instructions[0];
        setSelectedInstId(firstPending?.id ?? null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load handover for V-HIP review.');
    }
  }, [onHandoverUpdated, selectedHandoverId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeInstruction =
    handover?.instructions.find((i) => i.id === selectedInstId) ?? handover?.instructions[0] ?? null;

  const submitAnswerRef = useRef<
    (responseText: string, source: SpeechProviderId, isRecFailure?: boolean) => Promise<void>
  >(async () => {});

  const voice = useVoiceSession({
    language,
    provider: speechProvider,
    noiseShieldSettings,
    onTranscriptReady: (res) => {
      void submitAnswerRef.current(res.transcript, res.source, false);
    },
    onPermissionOrCaptureError: (msg, kind) => {
      setErrorMsg(msg);
      if (kind === 'recognition' && handover && activeInstruction) {
        // Log recognition failure separately so it is NEVER counted as worker misunderstanding
        void submitAnswerRef.current('[AUDIO RECOGNITION FAILURE]', speechProvider, true);
      }
    },
  });

  const submitAnswer = useCallback(
    async (responseText: string, source: SpeechProviderId, isRecognitionFailure = false) => {
      if (!handover || !activeInstruction || isEvaluating) return;
      setIsEvaluating(true);
      setErrorMsg(null);
      setVhipState(ConversationState.PROCESSING);

      try {
        const res = await apiClient.verifyInstruction(handover.id, activeInstruction.id, {
          workerName: activeWorker.name,
          workerResponse: responseText,
          language,
          inputSource: source,
          isRecognitionFailure,
          preferAiSemantic: operatingMode === OperatingMode.AI_ENHANCED && aiConfigured,
        });

        setHandover(res.handover);
        onHandoverUpdated(res.handover);
        setLastFeedback({
          outcome: res.attempt.outcome,
          rationale: res.evaluation.rationale,
          followUpPrompt: res.evaluation.followUpPrompt,
          engine: res.evaluation.evaluationEngine,
        });

        if (res.attempt.outcome === VerificationOutcome.CORRECT) {
          setVhipState(ConversationState.ACKNOWLEDGED);
        } else if (res.attempt.outcome === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED) {
          setVhipState(ConversationState.SUPERVISOR_REVIEW_REQUIRED);
        } else {
          setVhipState(ConversationState.VERIFICATION_IN_PROGRESS);
        }

        voice.speakResponse(res.evaluation.followUpPrompt);
      } catch (err) {
        setVhipState(ConversationState.ERROR);
        setErrorMsg(err instanceof Error ? err.message : 'Verification request failed.');
      } finally {
        setIsEvaluating(false);
      }
    },
    [
      activeInstruction,
      activeWorker.name,
      aiConfigured,
      handover,
      isEvaluating,
      language,
      onHandoverUpdated,
      operatingMode,
      voice,
    ]
  );

  submitAnswerRef.current = submitAnswer;

  const integrity = handover ? calculateIntegrityMetrics(handover.instructions) : null;
  const instAttempts =
    handover?.verificationAttempts?.filter((a) => a.instructionId === activeInstruction?.id) ?? [];

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">
            Voice Handover Integrity Protocol (V-HIP)
          </h1>
          <p className="mt-1 text-sm text-[#A5B2AA]">
            Two-way spoken verification confirming comprehension of critical restrictions. Bare &ldquo;Yes&rdquo; or contradictory answers do not pass.
          </p>
        </div>

        {handovers.length > 0 && (
          <select
            aria-label="Select handover to verify"
            value={handover?.id ?? ''}
            onChange={async (e) => {
              const id = e.target.value;
              if (!id) return;
              const { handover: full } = await apiClient.getHandover(id);
              setHandover(full);
              onHandoverUpdated(full);
              setSelectedInstId(full.instructions[0]?.id ?? null);
              setLastFeedback(null);
            }}
            className="min-h-[40px] rounded-lg border border-[#35413A] bg-[#232B28] px-3 py-1.5 text-sm font-mono-tech text-[#F5F2EA] cursor-pointer"
          >
            {handovers.map((h) => (
              <option key={h.id} value={h.id}>
                {h.id} — {h.instructions.map((i) => i.machineId).join(', ')}
              </option>
            ))}
          </select>
        )}
      </div>

      {!handover || !activeInstruction ? (
        <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-6 text-sm text-[#A5B2AA]">
          No handover selected for V-HIP verification. Save a confirmed handover in the Voice Workspace first.
        </div>
      ) : (
        <>
          {/* Integrity Summary & Instruction Tabs */}
          <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 flex flex-wrap items-center justify-between gap-4">
            {integrity && (
              <IntegrityRing
                acknowledged={integrity.acknowledged}
                total={integrity.total}
                escalated={integrity.escalated}
              />
            )}

            <div className="flex flex-wrap gap-2">
              {handover.instructions.map((inst) => {
                const selected = inst.id === activeInstruction.id;
                const done =
                  inst.verificationStatus === VerificationOutcome.CORRECT ||
                  inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
                const escalated =
                  inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
                return (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => {
                      setSelectedInstId(inst.id);
                      setLastFeedback(null);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-mono-tech font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      selected
                        ? 'border-[#DCA46B] bg-[#2C3630] text-[#DCA46B]'
                        : 'border-[#35413A] bg-[#19201E] text-[#A5B2AA] hover:text-[#F5F2EA]'
                    }`}
                  >
                    {inst.machineId} · {done ? 'OK' : escalated ? 'Escalated' : 'Pending'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active V-HIP Question Card */}
          <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#A5B2AA]">
                  Verification Question · <span className="font-mono-tech text-[#DCA46B]">{activeInstruction.machineId}</span>
                </p>
                <h2 className="mt-1 text-xl font-semibold text-[#F5F2EA]">
                  &ldquo;{activeInstruction.verificationQuestion}&rdquo;
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#A5B2AA] tabular-nums">
                  <span>
                    Comprehension retries: {activeInstruction.comprehensionAttempts}/{MAX_COMPREHENSION_ATTEMPTS}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Audio recognition retries: {activeInstruction.recognitionFailures}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => voice.speakResponse(activeInstruction.verificationQuestion)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#2C3630] text-xs font-medium text-[#DCA46B] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>Speak Question</span>
              </button>
            </div>

            {activeInstruction.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED ? (
              <div className="rounded-lg border border-[#EF7777]/60 bg-[#19201E] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-[#EF7777] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#EF7777]">Supervisor Review Required</p>
                    <p className="mt-0.5 text-xs text-[#F5F2EA]">
                      Two comprehension attempts remained unresolved. This instruction has been escalated to the Supervisor workspace.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenSupervisor}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Open Supervisor Workspace
                </button>
              </div>
            ) : activeInstruction.verificationStatus === VerificationOutcome.CORRECT ||
              activeInstruction.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED ? (
              <div className="space-y-4">
                <LivingVoiceOrb
                  compact
                  orbState="success"
                  analyser={null}
                  durationMs={0}
                  customHeadline="Communication acknowledged."
                  secondaryPrompt={`Verified by ${activeInstruction.acknowledgedBy ?? activeWorker.name} at ${
                    activeInstruction.acknowledgedAt
                      ? new Date(activeInstruction.acknowledgedAt).toLocaleTimeString()
                      : 'now'
                  }. Verbal communication recorded — does not certify machinery safety.`}
                  onPrimaryAction={() => {}}
                />
                <div className="rounded-lg border border-[#79C6A3]/60 bg-[#19201E] p-4 flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#79C6A3] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#79C6A3]">Communication Acknowledged</p>
                    <p className="mt-0.5 text-xs text-[#A5B2AA]">
                      Acknowledged by {activeInstruction.acknowledgedBy ?? activeWorker.name} at{' '}
                      {activeInstruction.acknowledgedAt
                        ? new Date(activeInstruction.acknowledgedAt).toLocaleTimeString()
                        : 'now'}
                      . This confirms verbal communication only and does not certify machinery safety.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {(() => {
                  const isWispr = speechProvider === SpeechProviderId.WISPR_FLOW;
                  const isNative =
                    speechProvider === SpeechProviderId.BROWSER ||
                    speechProvider === SpeechProviderId.AUDIO_AI;
                  const lastWasError =
                    lastFeedback?.outcome === VerificationOutcome.INCORRECT ||
                    lastFeedback?.outcome === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
                  const lastWasClarify =
                    lastFeedback?.outcome === VerificationOutcome.AMBIGUOUS ||
                    lastFeedback?.outcome === VerificationOutcome.RECOGNITION_FAILURE;

                  const orbState: LivingVoiceOrbState = voice.isRequestingPermission
                    ? 'requesting_permission'
                    : voice.isRecording
                      ? voice.isSilenceDetected
                        ? 'silence_detected'
                        : 'listening'
                      : isEvaluating || voice.isTranscribingAudio
                        ? 'processing'
                        : voice.isSpeaking
                          ? 'speaking'
                          : vhipState === ConversationState.ERROR || errorMsg || lastWasError || lastWasClarify
                            ? 'error_or_clarification'
                            : isWispr
                              ? 'wispr_ready'
                              : 'idle';

                  const customHeadline =
                    orbState === 'error_or_clarification'
                      ? lastWasError
                        ? 'Response contradicted safety restriction.'
                        : lastWasClarify
                          ? 'Clarification needed — please restate clearly.'
                          : 'Audio capture notice.'
                      : orbState === 'processing'
                        ? 'Verifying comprehension...'
                        : null;

                  return (
                    <>
                      <LivingVoiceOrb
                        orbState={orbState}
                        analyser={voice.analyserNode}
                        durationMs={voice.durationMs}
                        isClipping={voice.audioMetrics.isClipping}
                        errorSeverity={lastWasError || Boolean(errorMsg) ? 'error' : 'warning'}
                        customHeadline={customHeadline}
                        liveTranscript={voice.interimTranscript || null}
                        secondaryPrompt={
                          isWispr
                            ? 'Click the verification answer field below and activate your Wispr Flow hotkey to state the safety condition.'
                            : 'Answer in your own words — state the specific inspection or safety condition.'
                        }
                        onPrimaryAction={() => {
                          if (!isNative) {
                            answerInputRef.current?.focus();
                            return;
                          }
                          if (voice.isRecording) void voice.stopRecording();
                          else void voice.startRecording();
                        }}
                        onStopSpeaking={voice.stopSpeaking}
                        onRetry={
                          isNative
                            ? () => {
                                setErrorMsg(null);
                                setVhipState(ConversationState.VERIFICATION_IN_PROGRESS);
                                void voice.startRecording();
                              }
                            : undefined
                        }
                        onFallbackAction={() => answerInputRef.current?.focus()}
                        fallbackActionLabel="Type or Dictate Answer"
                      />

                      {isNative && (
                        <LiveWaveform
                          analyser={voice.analyserNode}
                          isRecording={voice.isRecording}
                          metrics={voice.audioMetrics}
                        />
                      )}

                      {isWispr && (
                        <p className="text-xs text-[#A5B2AA] rounded-lg border border-[#35413A] bg-[#19201E] px-3.5 py-2.5">
                          <strong className="text-[#F5F2EA]">Wispr Flow Dictation Ready:</strong> Click inside the answer input below, press your Wispr Flow hotkey, dictate your verification response, edit if needed, and tap Submit Answer.
                        </p>
                      )}
                    </>
                  );
                })()}

                {/* Wispr Flow / Manual Answer Fallback */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!answerInput.trim()) return;
                    const txt = answerInput;
                    setAnswerInput('');
                    void submitAnswer(
                      txt,
                      speechProvider === SpeechProviderId.WISPR_FLOW
                        ? SpeechProviderId.WISPR_FLOW
                        : SpeechProviderId.MANUAL
                    );
                  }}
                  className="space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      ref={answerInputRef}
                      type="text"
                      value={answerInput}
                      onChange={(e) => setAnswerInput(e.target.value)}
                      placeholder='Speak, dictate via Wispr Flow, or type answer (e.g. "Only after the technician completes the inspection.")'
                      className="flex-1 min-h-[44px] rounded-lg border border-[#35413A] bg-[#151A19] px-3.5 text-sm text-[#F5F2EA] placeholder:text-[#A5B2AA]/60 focus:border-[#DCA46B]"
                    />
                    <button
                      type="submit"
                      disabled={isEvaluating || !answerInput.trim()}
                      className="min-h-[44px] px-5 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>Submit Answer</span>
                    </button>
                  </div>

                  {/* Quick evaluation test buttons strictly for Sample Data handovers */}
                  {handover.isSample && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#E8B96E]">Sample V-HIP replies:</span>
                      <button
                        type="button"
                        onClick={() =>
                          void submitAnswer('After the technician checks it.', SpeechProviderId.MANUAL)
                        }
                        className="px-2.5 py-1 rounded border border-[#35413A] text-[#79C6A3] hover:border-[#79C6A3] cursor-pointer"
                      >
                        Correct: &ldquo;After the technician checks it.&rdquo;
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void submitAnswer(
                            'I will restart before the technician checks.',
                            SpeechProviderId.MANUAL
                          )
                        }
                        className="px-2.5 py-1 rounded border border-[#35413A] text-[#EF7777] hover:border-[#EF7777] cursor-pointer"
                      >
                        Negation Trap: &ldquo;...before the technician checks.&rdquo;
                      </button>
                      <button
                        type="button"
                        onClick={() => void submitAnswer('Later.', SpeechProviderId.MANUAL)}
                        className="px-2.5 py-1 rounded border border-[#35413A] text-[#E8B96E] hover:border-[#E8B96E] cursor-pointer"
                      >
                        Ambiguous: &ldquo;Later.&rdquo;
                      </button>
                    </div>
                  )}
                </form>
              </>
            )}

            {errorMsg && (
              <p className="text-xs text-[#EF7777] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </p>
            )}

            {/* Latest Evaluation Result */}
            {lastFeedback && (
              <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      lastFeedback.outcome === VerificationOutcome.CORRECT
                        ? 'text-[#79C6A3]'
                        : lastFeedback.outcome === VerificationOutcome.INCORRECT ||
                            lastFeedback.outcome === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
                          ? 'text-[#EF7777]'
                          : 'text-[#E8B96E]'
                    }`}
                  >
                    Result: {lastFeedback.outcome.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[#A5B2AA] font-mono-tech">{lastFeedback.engine}</span>
                </div>
                <p className="text-sm text-[#F5F2EA]">{lastFeedback.followUpPrompt}</p>
                <p className="text-xs text-[#A5B2AA]">Evaluation rationale: {lastFeedback.rationale}</p>
              </div>
            )}
          </section>

          {/* Attempt History for Active Instruction */}
          <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#F5F2EA]">
              Recorded Verification Attempts ({instAttempts.length})
            </h3>
            {instAttempts.length === 0 ? (
              <p className="text-xs text-[#A5B2AA]">No verification attempts recorded yet for this instruction.</p>
            ) : (
              <div className="divide-y divide-[#35413A]">
                {instAttempts.map((att) => (
                  <div key={att.id} className="py-3 first:pt-0 last:pb-0 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#F5F2EA]">
                        {att.workerName} ·{' '}
                        <span
                          className={
                            att.outcome === VerificationOutcome.CORRECT
                              ? 'text-[#79C6A3]'
                              : att.outcome === VerificationOutcome.INCORRECT ||
                                  att.outcome === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
                                ? 'text-[#EF7777]'
                                : 'text-[#E8B96E]'
                          }
                        >
                          {att.outcome.replace(/_/g, ' ')}
                        </span>
                      </span>
                      <span className="font-mono-tech text-[#A5B2AA]">
                        {new Date(att.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-[#F5F2EA]">&ldquo;{att.workerResponse}&rdquo;</p>
                    <p className="text-xs text-[#A5B2AA]">{att.rationale}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
