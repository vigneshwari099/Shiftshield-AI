import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Keyboard,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  ConversationEntry,
  ConversationState,
  DemoWorker,
  ExtractedInstructionDraft,
  HandoverRecord,
  InstructionConfirmationStatus,
  LANGUAGE_LABELS,
  LivingVoiceOrbState,
  NoiseShieldSettings,
  OperatingMode,
  SpeechProviderId,
  SupportedLanguage,
} from '../shared/types';
import { canStartRecording, transitionConversationState } from '../shared/stateMachine';
import { SAMPLE_SCENARIOS } from '../shared/sampleData';
import { SPEECH_PROVIDERS } from '../speech/speechProviders';
import { useVoiceSession, VoiceSessionResult } from '../hooks/useVoiceSession';
import { apiClient } from '../services/apiClient';
import { LivingVoiceOrb } from '../components/LivingVoiceOrb';
import { LiveWaveform } from '../components/LiveWaveform';

interface VoiceWorkspacePageProps {
  activeWorker: DemoWorker;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  speechProvider: SpeechProviderId;
  onChangeSpeechProvider: (provider: SpeechProviderId) => void;
  operatingMode: OperatingMode;
  onChangeOperatingMode: (mode: OperatingMode) => void;
  noiseShieldSettings: NoiseShieldSettings;
  onChangeNoiseShieldSettings: (next: NoiseShieldSettings) => void;
  aiConfigured: boolean;
  activeDraft: ExtractedInstructionDraft | null;
  confirmedDrafts: ExtractedInstructionDraft[];
  onUpdateDraftState: (draft: ExtractedInstructionDraft | null, confirmed: ExtractedInstructionDraft[]) => void;
  onHandoverSaved: (handover: HandoverRecord) => void;
}

const DRAFT_STORAGE_KEY = 'shiftshield_outgoing_draft_v1';

export const VoiceWorkspacePage: React.FC<VoiceWorkspacePageProps> = ({
  activeWorker,
  language,
  onChangeLanguage,
  speechProvider,
  onChangeSpeechProvider,
  operatingMode,
  onChangeOperatingMode,
  noiseShieldSettings,
  onChangeNoiseShieldSettings,
  aiConfigured,
  activeDraft,
  confirmedDrafts,
  onUpdateDraftState,
  onHandoverSaved,
}) => {
  const [workflowState, setWorkflowState] = useState<ConversationState>(ConversationState.IDLE);
  const [timeline, setTimeline] = useState<ConversationEntry[]>([
    {
      id: 'init-prompt',
      speaker: 'system',
      text: 'Which machine or work area are you handing over?',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [dictationInput, setDictationInput] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [providerStatusNote, setProviderStatusNote] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedHandover, setSavedHandover] = useState<HandoverRecord | null>(null);
  const [isSampleSession, setIsSampleSession] = useState(operatingMode === OperatingMode.SAMPLE_DEMO);

  const clientRequestIdRef = useRef<string>(`req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const dictationBoxRef = useRef<HTMLTextAreaElement | null>(null);
  const workflowStateRef = useRef<ConversationState>(workflowState);
  workflowStateRef.current = workflowState;
  const continuousTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (continuousTimerRef.current) clearTimeout(continuousTimerRef.current);
    };
  }, []);

  // Restore preserved local draft on mount so unfinished handovers are never silently lost
  useEffect(() => {
    try {
      const stored = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (stored && !activeDraft && confirmedDrafts.length === 0) {
        const parsed = JSON.parse(stored) as {
          activeDraft: ExtractedInstructionDraft | null;
          confirmedDrafts: ExtractedInstructionDraft[];
        };
        if (parsed.activeDraft || (parsed.confirmedDrafts && parsed.confirmedDrafts.length > 0)) {
          onUpdateDraftState(parsed.activeDraft ?? null, parsed.confirmedDrafts ?? []);
          if (parsed.activeDraft) {
            setWorkflowState(
              parsed.activeDraft.confirmationStatus === InstructionConfirmationStatus.CLARIFICATION_REQUIRED
                ? ConversationState.CLARIFICATION_REQUIRED
                : ConversationState.AWAITING_CONFIRMATION
            );
          } else if (parsed.confirmedDrafts.length > 0) {
            setWorkflowState(ConversationState.CONFIRMED);
          }
        }
      }
    } catch {
      // ignore corrupted localStorage
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist local draft whenever active or confirmed instructions change
  useEffect(() => {
    try {
      if (activeDraft || confirmedDrafts.length > 0) {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ activeDraft, confirmedDrafts }));
      } else {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // ignore quota errors
    }
  }, [activeDraft, confirmedDrafts]);

  useEffect(() => {
    setIsSampleSession(operatingMode === OperatingMode.SAMPLE_DEMO);
  }, [operatingMode]);

  const appendTimeline = useCallback((entry: Omit<ConversationEntry, 'id' | 'timestamp'>) => {
    setTimeline((prev) => [
      ...prev,
      {
        ...entry,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      },
    ]);
  }, []);

  const moveState = useCallback((target: ConversationState) => {
    setWorkflowState((prev) => {
      const res = transitionConversationState(prev, target);
      return res.allowed ? res.nextState : target;
    });
  }, []);

  const focusDictationBox = useCallback(() => {
    dictationBoxRef.current?.focus();
    dictationBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const saveHandoverToDb = useCallback(
    async (
      instructionsToSave: ExtractedInstructionDraft[],
      sampleFlag: boolean,
      speakCb?: (t: string, r?: number, l?: SupportedLanguage, opts?: { allowAutoContinue?: boolean }) => void
    ) => {
      if (isSaving || instructionsToSave.length === 0) return;
      setIsSaving(true);
      setErrorBanner(null);

      try {
        const res = await apiClient.createHandover({
          clientRequestId: clientRequestIdRef.current,
          shiftLabel: activeWorker.shiftLabel,
          facilityArea: instructionsToSave[0].workArea || activeWorker.facilityArea,
          outgoingWorkerName: activeWorker.name,
          language,
          isSample: sampleFlag,
          instructions: instructionsToSave.map((d) => ({
            machineId: d.machineId || 'Unspecified Equipment',
            workArea: d.workArea || activeWorker.facilityArea,
            operationalIssue: d.operationalIssue || 'Operational caution logged',
            severity: d.severity,
            responsibleTeam: d.responsibleTeam || 'Maintenance Team',
            pendingAction: d.pendingAction || 'Awaiting incoming shift verification',
            criticalRestriction: d.criticalRestriction || 'Inspect before resuming normal operation',
            originalTranscript: d.originalTranscript,
            confirmedSummary: d.spokenSummary.replace(/\s*Is this correct\?$/i, '').trim(),
            language: d.language,
            processingEngine: sampleFlag ? 'sample_data' : d.processingEngine,
            inputSource: d.inputSource,
          })),
        });

        setSavedHandover(res.handover);
        moveState(ConversationState.SAVED);
        onUpdateDraftState(null, []);
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        clientRequestIdRef.current = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const completionMessage = res.duplicatePrevented
          ? `Handover ${res.handover.id} was already saved. Duplicate entry prevented.`
          : `Handover ${res.handover.id} saved with ${res.handover.instructions.length} confirmed instruction(s). Ready for incoming shift briefing.`;

        appendTimeline({
          speaker: 'system',
          text: completionMessage,
        });
        // Never auto-continue listening after handover is saved
        speakCb?.(completionMessage, undefined, undefined, { allowAutoContinue: false });
        onHandoverSaved(res.handover);
      } catch (err) {
        moveState(ConversationState.ERROR);
        setErrorBanner(
          err instanceof Error
            ? `Unable to save handover: ${err.message}. Your confirmed draft has been preserved locally.`
            : 'Database write failed. Draft preserved locally.'
        );
      } finally {
        setIsSaving(false);
      }
    },
    [activeWorker, appendTimeline, isSaving, language, moveState, onHandoverSaved, onUpdateDraftState]
  );

  const processUtteranceRef = useRef<
    (text: string, source: SpeechProviderId, isSampleInput?: boolean) => Promise<void>
  >(async () => {});

  const startRecordingRef = useRef<() => Promise<void>>(async () => {});

  const handleVoiceResult = useCallback((result: VoiceSessionResult) => {
    void processUtteranceRef.current(result.transcript, result.source, false);
  }, []);

  const handleCaptureError = useCallback(
    (message: string, kind: 'permission' | 'hardware' | 'recognition' | 'provider') => {
      setErrorBanner(message);
      moveState(ConversationState.ERROR);
      appendTimeline({
        speaker: 'notice',
        text: message,
      });
      if (kind === 'permission' || kind === 'hardware') {
        onChangeSpeechProvider(SpeechProviderId.WISPR_FLOW);
      }
    },
    [appendTimeline, moveState, onChangeSpeechProvider]
  );

  // Opt-in Continuous Conversation Mode: only resumes listening when explicitly enabled,
  // using Browser Mic or Audio AI, and only during active conversational states.
  const handleSpeechPlaybackEnded = useCallback(() => {
    if (!noiseShieldSettings.continuousConversation) return;
    if (speechProvider !== SpeechProviderId.BROWSER && speechProvider !== SpeechProviderId.AUDIO_AI) {
      return;
    }
    const activeTurnStates: ConversationState[] = [
      ConversationState.CLARIFICATION_REQUIRED,
      ConversationState.AWAITING_CONFIRMATION,
      ConversationState.CONFIRMED,
    ];
    if (!activeTurnStates.includes(workflowStateRef.current)) {
      return;
    }
    if (continuousTimerRef.current) clearTimeout(continuousTimerRef.current);
    continuousTimerRef.current = setTimeout(() => {
      if (activeTurnStates.includes(workflowStateRef.current)) {
        void startRecordingRef.current();
      }
    }, 350);
  }, [noiseShieldSettings.continuousConversation, speechProvider]);

  const voice = useVoiceSession({
    language,
    provider: speechProvider,
    noiseShieldSettings,
    onTranscriptReady: handleVoiceResult,
    onPermissionOrCaptureError: handleCaptureError,
    onSpeechPlaybackEnded: handleSpeechPlaybackEnded,
  });

  startRecordingRef.current = voice.startRecording;

  const processUtterance = useCallback(
    async (rawText: string, source: SpeechProviderId, isSampleInput = false) => {
      const text = rawText.trim();
      if (!text) return;

      setErrorBanner(null);
      setSavedHandover(null);
      moveState(ConversationState.PROCESSING);

      appendTimeline({
        speaker: 'worker',
        text,
        language,
        source: isSampleInput ? 'sample' : source,
      });

      try {
        const preferAi = operatingMode === OperatingMode.AI_ENHANCED && aiConfigured && !isSampleInput;
        const result = await apiClient.extractInstruction({
          transcript: text,
          language,
          inputSource: source,
          preferAi,
          existingDraft: activeDraft,
          awaitingConfirmation: workflowState === ConversationState.AWAITING_CONFIRMATION,
          confirmedStage: workflowState === ConversationState.CONFIRMED,
        });

        setProviderStatusNote(
          isSampleInput
            ? 'Sample Demonstration Mode — simulated sample script processed via local rules (not live speech).'
            : result.providerStatus
        );

        const engineTag = isSampleInput ? 'sample_data' : result.draft.processingEngine;

        if (result.intent === 'repeat') {
          const repeatMsg =
            activeDraft?.spokenSummary ??
            'Which machine or work area are you handing over?';
          appendTimeline({ speaker: 'system', text: repeatMsg, engine: engineTag });
          moveState(
            activeDraft ? ConversationState.AWAITING_CONFIRMATION : ConversationState.IDLE
          );
          voice.speakResponse(repeatMsg);
          return;
        }

        if (result.intent === 'confirm' && activeDraft) {
          const confirmedItem: ExtractedInstructionDraft = {
            ...activeDraft,
            confirmationStatus: InstructionConfirmationStatus.CONFIRMED,
            processingEngine: isSampleInput ? 'sample_data' : activeDraft.processingEngine,
          };
          const nextConfirmed = [...confirmedDrafts, confirmedItem];
          onUpdateDraftState(null, nextConfirmed);
          moveState(ConversationState.CONFIRMED);

          const prompt = `Confirmed for ${confirmedItem.machineId}. Do you have any additional instructions?`;
          appendTimeline({ speaker: 'system', text: prompt, engine: engineTag });
          voice.speakResponse(prompt);
          return;
        }

        if (result.intent === 'reject' && activeDraft) {
          onUpdateDraftState(
            { ...activeDraft, confirmationStatus: InstructionConfirmationStatus.CLARIFICATION_REQUIRED },
            confirmedDrafts
          );
          moveState(ConversationState.CLARIFICATION_REQUIRED);
          const prompt =
            'Understood — not confirmed. Please state the correction, such as "Change machine four to machine five", or repeat the full instruction.';
          appendTimeline({ speaker: 'system', text: prompt });
          voice.speakResponse(prompt);
          return;
        }

        if (result.intent === 'add_another') {
          onUpdateDraftState(null, confirmedDrafts);
          moveState(ConversationState.IDLE);
          const prompt = 'Ready for the next instruction. Which machine or work area is affected?';
          appendTimeline({ speaker: 'system', text: prompt });
          voice.speakResponse(prompt);
          return;
        }

        if (result.intent === 'finish_handover' && confirmedDrafts.length > 0) {
          await saveHandoverToDb(confirmedDrafts, isSampleInput || isSampleSession, voice.speakResponse);
          return;
        }

        const nextDraft: ExtractedInstructionDraft = {
          ...result.draft,
          processingEngine: isSampleInput ? 'sample_data' : result.draft.processingEngine,
        };
        onUpdateDraftState(nextDraft, confirmedDrafts);

        if (nextDraft.confirmationStatus === InstructionConfirmationStatus.CLARIFICATION_REQUIRED) {
          moveState(ConversationState.CLARIFICATION_REQUIRED);
        } else {
          moveState(ConversationState.AWAITING_CONFIRMATION);
        }

        const replyText = result.correctionApplied
          ? `Updated to ${result.correctionApplied.newValue}. ${nextDraft.spokenSummary}`
          : nextDraft.spokenSummary;

        appendTimeline({ speaker: 'system', text: replyText, engine: engineTag });
        voice.speakResponse(replyText);
      } catch (err) {
        moveState(ConversationState.ERROR);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Processing failed. Your transcript was preserved in the timeline.'
        );
      }
    },
    [
      activeDraft,
      aiConfigured,
      appendTimeline,
      confirmedDrafts,
      isSampleSession,
      language,
      moveState,
      onUpdateDraftState,
      operatingMode,
      saveHandoverToDb,
      voice,
      workflowState,
    ]
  );

  processUtteranceRef.current = processUtterance;

  const handlePrimaryOrbAction = () => {
    if (speechProvider === SpeechProviderId.WISPR_FLOW || speechProvider === SpeechProviderId.MANUAL) {
      focusDictationBox();
      return;
    }
    if (voice.isRecording) {
      void voice.stopRecording();
      return;
    }
    const guard = canStartRecording(workflowState, voice.isSpeaking);
    if (!guard.allowed && guard.reason) {
      setErrorBanner(guard.reason);
      return;
    }
    setErrorBanner(null);
    moveState(ConversationState.REQUESTING_PERMISSION);
    void voice.startRecording();
  };

  useEffect(() => {
    if (voice.isRecording) {
      moveState(ConversationState.LISTENING);
    }
  }, [voice.isRecording, moveState]);

  const handleDictationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = dictationInput.trim();
    if (!text) return;
    setDictationInput('');
    const source =
      speechProvider === SpeechProviderId.WISPR_FLOW
        ? SpeechProviderId.WISPR_FLOW
        : SpeechProviderId.MANUAL;
    void processUtterance(text, source, false);
  };

  const handleQuickConfirm = () => {
    if (!activeDraft) return;
    void processUtterance('Confirm', SpeechProviderId.MANUAL, isSampleSession);
  };

  const handleSaveAll = () => {
    if (confirmedDrafts.length === 0) return;
    void saveHandoverToDb(confirmedDrafts, isSampleSession, voice.speakResponse);
  };

  const handleRunSampleUtterance = (utterance: string, sampleLang: SupportedLanguage) => {
    onChangeOperatingMode(OperatingMode.SAMPLE_DEMO);
    setIsSampleSession(true);
    onChangeLanguage(sampleLang);
    void processUtterance(utterance, SpeechProviderId.MANUAL, true);
  };

  const handleResetWorkspace = () => {
    if (continuousTimerRef.current) clearTimeout(continuousTimerRef.current);
    voice.cancelRecording();
    voice.stopSpeaking();
    onUpdateDraftState(null, []);
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setSavedHandover(null);
    setErrorBanner(null);
    moveState(ConversationState.IDLE);
    setTimeline([
      {
        id: `reset-${Date.now()}`,
        speaker: 'system',
        text: 'Which machine or work area are you handing over?',
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const activeProviderMeta = SPEECH_PROVIDERS.find((p) => p.id === speechProvider) ?? SPEECH_PROVIDERS[0];
  const isWisprMode = speechProvider === SpeechProviderId.WISPR_FLOW;
  const isNativeVoiceProvider =
    speechProvider === SpeechProviderId.BROWSER || speechProvider === SpeechProviderId.AUDIO_AI;

  // Map live session & workflow into the 9 Living Voice Orb conversational states (+ Wispr Flow ready)
  const orbState: LivingVoiceOrbState = (() => {
    if (voice.isRequestingPermission) return 'requesting_permission';
    if (voice.isRecording) return voice.isSilenceDetected ? 'silence_detected' : 'listening';
    if (workflowState === ConversationState.PROCESSING || voice.isTranscribingAudio) return 'processing';
    if (voice.isSpeaking) return 'speaking';
    if (workflowState === ConversationState.SAVED || workflowState === ConversationState.CONFIRMED) {
      return 'success';
    }
    if (workflowState === ConversationState.AWAITING_CONFIRMATION) return 'awaiting_confirmation';
    if (workflowState === ConversationState.CLARIFICATION_REQUIRED || workflowState === ConversationState.ERROR || errorBanner) {
      return 'error_or_clarification';
    }
    if (isWisprMode) return 'wispr_ready';
    return 'idle';
  })();

  const orbHeadline = (() => {
    if (orbState === 'success' && savedHandover) {
      return `Handover ${savedHandover.id} saved.`;
    }
    if (orbState === 'success' && workflowState === ConversationState.CONFIRMED) {
      return 'Instruction confirmed.';
    }
    if (orbState === 'error_or_clarification') {
      return workflowState === ConversationState.CLARIFICATION_REQUIRED
        ? 'Missing detail — clarification required.'
        : 'Unable to capture speech clearly.';
    }
    return null;
  })();

  const orbSecondaryPrompt = (() => {
    if (orbState === 'wispr_ready') {
      return 'Click the Wispr Flow box below and press your Wispr Flow hotkey to dictate. Browser microphone capture remains inactive.';
    }
    if (orbState === 'awaiting_confirmation') {
      return 'Say "Yes" to confirm, state a correction (e.g. "Machine four illa, machine five"), or use the confirmation controls below.';
    }
    if (orbState === 'success' && workflowState === ConversationState.CONFIRMED) {
      return 'Add another instruction by voice, or save your confirmed handover to SQLite.';
    }
    if (orbState === 'success' && savedHandover) {
      return `Saved ${savedHandover.instructions.length} confirmed instruction(s). Ready for incoming shift briefing.`;
    }
    if (orbState === 'error_or_clarification') {
      return errorBanner || activeDraft?.clarificationPrompt || 'Please repeat the machine ID and restriction clearly, or use Wispr Flow / Manual input.';
    }
    if (orbState === 'listening' || orbState === 'silence_detected') {
      return activeProviderMeta.honestLimitation;
    }
    return activeProviderMeta.description;
  })();

  return (
    <div className="space-y-6">
      {/* Workspace Header & Shift Context */}
      <div className="border-b border-[#35413A] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#F5F2EA] text-balance">
              Capture critical knowledge before your shift ends.
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A5B2AA]">
              <span>{activeWorker.name}</span>
              <span aria-hidden="true">·</span>
              <span>{activeWorker.shiftLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeWorker.facilityArea}</span>
            </div>
          </div>

          {/* Language Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="workspace-language" className="text-xs text-[#A5B2AA] whitespace-nowrap">
              Language
            </label>
            <select
              id="workspace-language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
              className="min-h-[44px] rounded-lg border border-[#35413A] bg-[#232B28] px-3 py-1.5 text-sm text-[#F5F2EA] focus:border-[#DCA46B] cursor-pointer max-w-[210px]"
            >
              {Object.values(SupportedLanguage).map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang].name} ({LANGUAGE_LABELS[lang].priority})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Operating Mode & Input Provider Segmented Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#232B28] border border-[#35413A] max-w-full overflow-x-auto">
            {SPEECH_PROVIDERS.map((p) => {
              const selected = speechProvider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (voice.isRecording) voice.cancelRecording();
                    setErrorBanner(null);
                    onChangeSpeechProvider(p.id);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-[#2C3630] text-[#DCA46B]'
                      : 'text-[#A5B2AA] hover:text-[#F5F2EA]'
                  }`}
                >
                  {p.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#A5B2AA]">
            {isNativeVoiceProvider && (
              <button
                type="button"
                role="switch"
                aria-checked={noiseShieldSettings.continuousConversation}
                onClick={() =>
                  onChangeNoiseShieldSettings({
                    ...noiseShieldSettings,
                    continuousConversation: !noiseShieldSettings.continuousConversation,
                  })
                }
                className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  noiseShieldSettings.continuousConversation
                    ? 'border-[#DCA46B] bg-[#2C3630] text-[#DCA46B]'
                    : 'border-[#35413A] bg-[#232B28] text-[#A5B2AA] hover:text-[#F5F2EA]'
                }`}
              >
                Continuous Mode: {noiseShieldSettings.continuousConversation ? 'On' : 'Off'}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onChangeOperatingMode(
                  operatingMode === OperatingMode.SAMPLE_DEMO
                    ? aiConfigured
                      ? OperatingMode.AI_ENHANCED
                      : OperatingMode.KEY_FREE
                    : OperatingMode.SAMPLE_DEMO
                )
              }
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#35413A] bg-[#232B28] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] transition-colors whitespace-nowrap cursor-pointer"
            >
              {operatingMode === OperatingMode.SAMPLE_DEMO
                ? 'Exit Sample Mode'
                : 'Open Sample Demo Mode'}
            </button>
          </div>
        </div>
      </div>

      {/* Explicit Sample Mode Notice */}
      {operatingMode === OperatingMode.SAMPLE_DEMO && (
        <div className="rounded-xl border border-[#E8B96E]/50 bg-[#232B28] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-[#E8B96E]">
              Sample Demonstration Mode — Pre-Written Scenarios (Not Live Speech or AI Output)
            </p>
            <button
              type="button"
              onClick={() =>
                onChangeOperatingMode(aiConfigured ? OperatingMode.AI_ENHANCED : OperatingMode.KEY_FREE)
              }
              className="text-xs text-[#A5B2AA] hover:text-[#F5F2EA] whitespace-nowrap cursor-pointer"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-[#A5B2AA]">
            Use these clearly labelled sample scripts to test extraction, spoken machine corrections, and V-HIP persistence without a microphone.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SAMPLE_SCENARIOS.map((sc) => (
              <div key={sc.id} className="rounded-lg border border-[#35413A] bg-[#19201E] p-3 space-y-2">
                <p className="text-xs font-semibold text-[#F5F2EA]">{sc.label}</p>
                <p className="text-xs text-[#A5B2AA] line-clamp-2">&ldquo;{sc.outgoingUtterance}&rdquo;</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleRunSampleUtterance(sc.outgoingUtterance, sc.language)}
                    className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#2C3630] text-xs font-medium text-[#DCA46B] hover:bg-[#35413A] cursor-pointer"
                  >
                    Run Sample Handover
                  </button>
                  {sc.correctionUtterance && (
                    <button
                      type="button"
                      onClick={() => handleRunSampleUtterance(sc.correctionUtterance!, sc.language)}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#35413A] text-xs text-[#A5B2AA] hover:text-[#F5F2EA] cursor-pointer"
                    >
                      Test Correction
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Recovery Banner */}
      {errorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF7777]/60 bg-[#232B28] p-4 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[#F5F2EA]">
            <AlertCircle className="w-4 h-4 text-[#EF7777] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-[#EF7777]">Input or Processing Notice</p>
              <p className="mt-0.5 text-xs text-[#F5F2EA]/90">{errorBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#A5B2AA] hover:text-[#F5F2EA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Signature Living Voice Orb Stage + Genuine Web Audio Waveform */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 sm:p-6 space-y-5">
        <LivingVoiceOrb
          orbState={orbState}
          analyser={voice.analyserNode}
          durationMs={voice.durationMs}
          isClipping={voice.audioMetrics.isClipping}
          errorSeverity={workflowState === ConversationState.CLARIFICATION_REQUIRED ? 'warning' : 'error'}
          customHeadline={orbHeadline}
          secondaryPrompt={orbSecondaryPrompt}
          liveTranscript={voice.interimTranscript || null}
          onPrimaryAction={handlePrimaryOrbAction}
          onStopSpeaking={voice.stopSpeaking}
          onRetry={
            isNativeVoiceProvider
              ? () => {
                  setErrorBanner(null);
                  moveState(activeDraft ? ConversationState.AWAITING_CONFIRMATION : ConversationState.IDLE);
                  void voice.startRecording();
                }
              : undefined
          }
          onFallbackAction={() => {
            setErrorBanner(null);
            onChangeSpeechProvider(SpeechProviderId.WISPR_FLOW);
            focusDictationBox();
          }}
          fallbackActionLabel="Switch to Wispr Flow Dictation"
        />

        {/* Primary Recording Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {!voice.isRecording ? (
            isNativeVoiceProvider ? (
              <button
                type="button"
                onClick={handlePrimaryOrbAction}
                disabled={voice.isRequestingPermission || voice.isTranscribingAudio}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                Tap to Speak ({activeProviderMeta.shortLabel})
              </button>
            ) : (
              <button
                type="button"
                onClick={focusDictationBox}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Keyboard className="w-4 h-4" />
                <span>
                  {isWisprMode ? 'Focus Wispr Flow Dictation Field' : 'Focus Manual Input Field'}
                </span>
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={() => void voice.stopRecording()}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop Listening</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  voice.cancelRecording();
                  moveState(activeDraft ? ConversationState.AWAITING_CONFIRMATION : ConversationState.IDLE);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#35413A] text-sm text-[#A5B2AA] hover:text-[#F5F2EA] whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
            </>
          )}

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={voice.stopSpeaking}
              className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#79C6A3]/60 text-sm text-[#79C6A3] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              <span>Stop Spoken Playback</span>
            </button>
          )}
        </div>

        {/* Genuine Web Audio API Live Waveform (only active during native mic capture) */}
        {isNativeVoiceProvider && (
          <LiveWaveform
            analyser={voice.analyserNode}
            isRecording={voice.isRecording}
            metrics={voice.audioMetrics}
          />
        )}

        {/* Optional temporary playback of captured audio when consented */}
        {voice.lastCapture?.processedUrl && noiseShieldSettings.consentTemporaryAudioPlayback && (
          <div className="pt-3 border-t border-[#35413A] flex flex-wrap items-center justify-between gap-3 text-xs text-[#A5B2AA]">
            <span>Temporary session playback (not saved permanently to server)</span>
            <audio controls src={voice.lastCapture.processedUrl} className="h-8 max-w-full" />
          </div>
        )}
      </section>

      {/* Dedicated Wispr Flow Desktop Dictation & Manual Fallback Field */}
      <section
        className={`rounded-xl border p-5 space-y-3 transition-colors ${
          isWisprMode
            ? 'border-[#DCA46B]/80 bg-[#232B28]'
            : 'border-[#35413A] bg-[#232B28]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#DCA46B] shrink-0" />
            <h2 className="text-sm font-semibold text-[#F5F2EA]">
              {isWisprMode
                ? 'Wispr Flow Voice Dictation (Ready)'
                : 'Wispr Flow Dictation & Editable Fallback Input'}
            </h2>
          </div>
          <span className="text-xs text-[#A5B2AA]">
            {isWisprMode
              ? 'Browser mic inactive — uses your Wispr Flow desktop/mobile app'
              : 'Supports handover capture, missing info, corrections & confirmation'}
          </span>
        </div>

        {isWisprMode && (
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] px-3.5 py-2.5 text-xs text-[#A5B2AA] leading-relaxed">
            <strong className="text-[#F5F2EA]">How to dictate with Wispr Flow:</strong> Click inside the text field below, press or hold your Wispr Flow hotkey, speak naturally (English, Tamil, or Tanglish), review or edit any word if needed, then tap <strong className="text-[#DCA46B]">Process Utterance</strong>. ShiftShield treats Wispr Flow as external text dictation and never activates your browser microphone simultaneously.
          </div>
        )}

        <form onSubmit={handleDictationSubmit} className="space-y-3">
          <textarea
            ref={dictationBoxRef}
            rows={2}
            value={dictationInput}
            onChange={(e) => setDictationInput(e.target.value)}
            placeholder={
              workflowState === ConversationState.AWAITING_CONFIRMATION
                ? 'Dictate with Wispr Flow or type: "Yes", "Confirm", "Machine four illa, machine five", or "Change machine four to machine five"...'
                : workflowState === ConversationState.CLARIFICATION_REQUIRED
                  ? 'Dictate or type the missing machine number or operational restriction...'
                  : 'Click here to dictate via Wispr Flow or type handover (e.g., "Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu.")'
            }
            className="w-full rounded-lg border border-[#35413A] bg-[#151A19] px-3.5 py-2.5 text-sm text-[#F5F2EA] placeholder:text-[#A5B2AA]/60 focus:border-[#DCA46B] resize-y"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {workflowState === ConversationState.AWAITING_CONFIRMATION && activeDraft && (
                <>
                  <button
                    type="button"
                    onClick={handleQuickConfirm}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#79C6A3] text-[#151A19] text-xs font-semibold hover:opacity-90 whitespace-nowrap cursor-pointer"
                  >
                    Confirm Instruction
                  </button>
                  <button
                    type="button"
                    onClick={() => void processUtterance('Repeat', SpeechProviderId.MANUAL, isSampleSession)}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] text-xs text-[#A5B2AA] hover:text-[#F5F2EA] whitespace-nowrap cursor-pointer"
                  >
                    Repeat Readback
                  </button>
                </>
              )}

              {confirmedDrafts.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveAll}
                    disabled={isSaving}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold hover:bg-[#e5b37e] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {isSaving
                        ? 'Saving...'
                        : `Save Confirmed Handover (${confirmedDrafts.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void processUtterance('Add another instruction', SpeechProviderId.MANUAL, isSampleSession)}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] text-xs text-[#F5F2EA] hover:border-[#DCA46B] flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Another</span>
                  </button>
                </>
              )}
            </div>

            <button
              type="submit"
              disabled={!dictationInput.trim()}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#2C3630] border border-[#35413A] text-xs font-semibold text-[#DCA46B] hover:border-[#DCA46B] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Process Utterance</span>
            </button>
          </div>
        </form>

        {providerStatusNote && (
          <p className="text-xs text-[#A5B2AA]">{providerStatusNote}</p>
        )}
      </section>

      {/* Saved Confirmation Banner */}
      {savedHandover && (
        <div className="rounded-xl border border-[#79C6A3]/60 bg-[#232B28] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#79C6A3] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#F5F2EA]">
                Handover Saved — <span className="font-mono-tech text-[#DCA46B]">{savedHandover.id}</span>
              </p>
              <p className="mt-0.5 text-xs text-[#A5B2AA]">
                Persisted to SQLite with {savedHandover.instructions.length} confirmed instruction(s). Switch to Incoming Shift to run spoken briefing and V-HIP verification.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetWorkspace}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] whitespace-nowrap cursor-pointer"
          >
            Start New Handover
          </button>
        </div>
      )}

      {/* Conversation Timeline */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F5F2EA]">Conversation Timeline</h2>
          <button
            type="button"
            onClick={handleResetWorkspace}
            className="min-h-[36px] text-xs text-[#A5B2AA] hover:text-[#F5F2EA] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Session</span>
          </button>
        </div>

        <div className="divide-y divide-[#35413A]">
          {timeline.map((entry) => (
            <div key={entry.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A5B2AA]">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-semibold ${
                      entry.speaker === 'worker'
                        ? 'text-[#DCA46B]'
                        : entry.speaker === 'notice'
                          ? 'text-[#E8B96E]'
                          : 'text-[#F5F2EA]'
                    }`}
                  >
                    {entry.speaker === 'worker'
                      ? activeWorker.name
                      : entry.speaker === 'notice'
                        ? 'System Notice'
                        : 'ShiftShield Voice'}
                  </span>
                  {entry.source && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {entry.source === 'sample'
                          ? 'Sample Input'
                          : SPEECH_PROVIDERS.find((p) => p.id === entry.source)?.shortLabel ?? entry.source}
                      </span>
                    </>
                  )}
                  {entry.engine && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {entry.engine === 'gemini_ai'
                          ? 'Gemini AI'
                          : entry.engine === 'sample_data'
                            ? 'Sample Mode'
                            : 'Local Rules'}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono-tech text-[11px]">
                  <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  {entry.speaker === 'system' && (
                    <button
                      type="button"
                      onClick={() =>
                        voice.speakResponse(entry.text, noiseShieldSettings.speechRate, undefined, {
                          allowAutoContinue: false,
                        })
                      }
                      aria-label="Replay spoken prompt"
                      className="p-1.5 text-[#A5B2AA] hover:text-[#DCA46B] cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm text-[#F5F2EA] leading-relaxed break-words">{entry.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
