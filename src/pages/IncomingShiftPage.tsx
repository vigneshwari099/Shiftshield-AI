import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Headphones,
  Languages,
  Mic,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import {
  ConversationState,
  DemoWorker,
  HandoverRecord,
  HandoverStatus,
  LANGUAGE_LABELS,
  LivingVoiceOrbState,
  NoiseShieldSettings,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../shared/types';
import { apiClient } from '../services/apiClient';
import { useVoiceSession } from '../hooks/useVoiceSession';
import { LivingVoiceOrb } from '../components/LivingVoiceOrb';
import { LiveWaveform } from '../components/LiveWaveform';
import { IntegrityRing } from '../components/IntegrityRing';
import { calculateIntegrityMetrics } from '../shared/vhipEngine';

interface IncomingShiftPageProps {
  activeWorker: DemoWorker;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  speechProvider: SpeechProviderId;
  noiseShieldSettings: NoiseShieldSettings;
  selectedHandoverId: string | null;
  onSelectHandover: (handover: HandoverRecord | null) => void;
  onStartVerification: (handover: HandoverRecord) => void;
}

export const IncomingShiftPage: React.FC<IncomingShiftPageProps> = ({
  activeWorker,
  language,
  onChangeLanguage,
  speechProvider,
  noiseShieldSettings,
  selectedHandoverId,
  onSelectHandover,
  onStartVerification,
}) => {
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [activeHandover, setActiveHandover] = useState<HandoverRecord | null>(null);
  const [instructionIndex, setInstructionIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [briefingState, setBriefingState] = useState<ConversationState>(ConversationState.IDLE);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translationNotice, setTranslationNotice] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const commandInputRef = React.useRef<HTMLInputElement | null>(null);

  const loadPendingHandovers = useCallback(async () => {
    setLoading(true);
    try {
      const { handovers: list } = await apiClient.listHandovers();
      setHandovers(list);
      const preferred =
        (selectedHandoverId && list.find((h) => h.id === selectedHandoverId)) ||
        list.find((h) => h.status !== HandoverStatus.ACKNOWLEDGED) ||
        list[0] ||
        null;
      setActiveHandover(preferred);
      onSelectHandover(preferred);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to load handovers.');
    } finally {
      setLoading(false);
    }
  }, [onSelectHandover, selectedHandoverId]);

  useEffect(() => {
    void loadPendingHandovers();
  }, [loadPendingHandovers]);

  const buildBriefingScript = useCallback(
    (handover: HandoverRecord, idx: number): string => {
      const inst = handover.instructions[idx];
      if (!inst) return 'No instructions found in this handover.';
      return [
        `Shift handover from ${handover.outgoingWorkerName}, instruction ${idx + 1} of ${handover.instructions.length}.`,
        `Equipment: ${inst.machineId} in ${inst.workArea}.`,
        `Operational issue: ${inst.operationalIssue}.`,
        `Pending action: ${inst.pendingAction}.`,
        `Critical restriction: ${inst.criticalRestriction}.`,
      ].join(' ');
    },
    []
  );

  const handleVoiceCommandRef = React.useRef<(cmd: string) => Promise<void>>(async () => {});

  const voice = useVoiceSession({
    language,
    provider: speechProvider,
    noiseShieldSettings,
    onTranscriptReady: (res) => {
      void handleVoiceCommandRef.current(res.transcript);
    },
    onPermissionOrCaptureError: (msg) => {
      setStatusMessage(msg);
      setBriefingState(ConversationState.ERROR);
    },
  });

  const deliverBriefing = useCallback(
    async (handover: HandoverRecord, idx: number, rateOverride?: number, targetLang?: SupportedLanguage) => {
      const langToUse = targetLang ?? language;
      const baseScript = buildBriefingScript(handover, idx);
      setBriefingState(ConversationState.BRIEFING);
      setTranslatedText(null);
      setTranslationNotice(null);

      let spokenText = baseScript;

      if (langToUse !== SupportedLanguage.ENGLISH && langToUse !== SupportedLanguage.TANGLISH) {
        try {
          const tr = await apiClient.translateBriefing({
            text: baseScript,
            targetLanguage: langToUse,
          });
          if (tr.translated) {
            spokenText = tr.translatedText;
            setTranslatedText(tr.translatedText);
            setTranslationNotice(`Translated into ${LANGUAGE_LABELS[langToUse].name} via server-side Gemini AI.`);
          } else {
            setTranslationNotice(
              `Translation to ${LANGUAGE_LABELS[langToUse].name} is unavailable (${tr.providerStatus}). Displaying and reading original confirmed text.`
            );
          }
        } catch {
          setTranslationNotice(
            'Translation service unavailable. Displaying original confirmed handover text.'
          );
        }
      }

      voice.speakResponse(spokenText, rateOverride ?? noiseShieldSettings.speechRate, langToUse);
    },
    [buildBriefingScript, language, noiseShieldSettings.speechRate, voice]
  );

  const handleVoiceCommand = useCallback(
    async (rawCommand: string) => {
      const cmd = rawCommand.trim().toLowerCase();
      if (!cmd) return;
      setStatusMessage(`Heard command: "${rawCommand}"`);

      if (!activeHandover) {
        setStatusMessage('No saved handovers are available yet. Create one in Voice Workspace first.');
        return;
      }

      if (/(start my handover|start handover|begin briefing|read briefing)/i.test(cmd)) {
        setInstructionIndex(0);
        await deliverBriefing(activeHandover, 0);
        return;
      }

      if (/(repeat briefing|repeat|again|thirumba)/i.test(cmd)) {
        await deliverBriefing(activeHandover, instructionIndex);
        return;
      }

      if (/(speak slowly|slowly|slow down|methuva)/i.test(cmd)) {
        await deliverBriefing(activeHandover, instructionIndex, 0.76);
        return;
      }

      if (/(explain in tamil|in tamil|tamil)/i.test(cmd)) {
        onChangeLanguage(SupportedLanguage.TAMIL);
        await deliverBriefing(activeHandover, instructionIndex, undefined, SupportedLanguage.TAMIL);
        return;
      }

      if (/(next instruction|next)/i.test(cmd)) {
        const nextIdx = (instructionIndex + 1) % activeHandover.instructions.length;
        setInstructionIndex(nextIdx);
        await deliverBriefing(activeHandover, nextIdx);
        return;
      }

      if (/(start verification|verify|check understanding|v-hip)/i.test(cmd)) {
        voice.stopSpeaking();
        onStartVerification(activeHandover);
        return;
      }

      setStatusMessage(
        'Command not recognized. Try: "Start my handover", "Repeat briefing", "Speak slowly", "Explain in Tamil", "Next instruction", or "Start verification".'
      );
    },
    [activeHandover, deliverBriefing, instructionIndex, onChangeLanguage, onStartVerification, voice]
  );

  handleVoiceCommandRef.current = handleVoiceCommand;

  const currentInstruction = activeHandover?.instructions[instructionIndex] ?? null;
  const integrity = activeHandover ? calculateIntegrityMetrics(activeHandover.instructions) : null;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">
            Incoming Shift Briefing
          </h1>
          <p className="mt-1 text-sm text-[#A5B2AA]">
            {activeWorker.name} · Say &ldquo;Start my handover&rdquo; or select a pending shift record below.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Briefing language"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
            className="min-h-[40px] rounded-lg border border-[#35413A] bg-[#232B28] px-3 py-1.5 text-sm text-[#F5F2EA] cursor-pointer"
          >
            {Object.values(SupportedLanguage).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang].name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadPendingHandovers()}
            aria-label="Refresh handovers"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#35413A] bg-[#232B28] text-[#A5B2AA] hover:text-[#F5F2EA] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pending Handover Selector */}
      <section className="space-y-2.5">
        <p className="text-xs font-medium text-[#A5B2AA]">Available Shift Handovers ({handovers.length})</p>
        {loading ? (
          <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-6 text-sm text-[#A5B2AA]">
            Loading shift handovers from SQLite...
          </div>
        ) : handovers.length === 0 ? (
          <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-6 text-sm text-[#A5B2AA]">
            No confirmed handovers stored yet. Record and confirm a handover in the Voice Workspace first.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {handovers.slice(0, 6).map((h) => {
              const selected = activeHandover?.id === h.id;
              const stats = calculateIntegrityMetrics(h.instructions);
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setActiveHandover(h);
                    onSelectHandover(h);
                    setInstructionIndex(0);
                    setTranslatedText(null);
                    setTranslationNotice(null);
                  }}
                  className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#DCA46B] bg-[#2C3630]'
                      : 'border-[#35413A] bg-[#232B28] hover:border-[#A5B2AA]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-sm font-semibold text-[#DCA46B]">{h.id}</span>
                    <span className="text-xs text-[#A5B2AA] tabular-nums">
                      {stats.acknowledged}/{stats.total} verified
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#F5F2EA] truncate">
                    {h.instructions.map((i) => i.machineId).join(', ')}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-[#A5B2AA]">
                    <span>From {h.outgoingWorkerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(h.createdAt).toLocaleTimeString()}</span>
                    {h.isSample && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#E8B96E]">Sample Data</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Briefing Stage */}
      {activeHandover && currentInstruction && (
        <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#35413A] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#DCA46B]" />
                <span className="font-mono-tech text-sm font-semibold text-[#DCA46B]">
                  {currentInstruction.machineId}
                </span>
                <span className="text-xs text-[#A5B2AA]">
                  Instruction {instructionIndex + 1} of {activeHandover.instructions.length}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#A5B2AA]">
                <span>Outgoing: {activeHandover.outgoingWorkerName}</span>
                <span aria-hidden="true">·</span>
                <span>{currentInstruction.workArea}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tech">
                  {new Date(activeHandover.createdAt).toLocaleString()}
                </span>
              </div>
            </div>

            {integrity && (
              <IntegrityRing
                acknowledged={integrity.acknowledged}
                total={integrity.total}
                escalated={integrity.escalated}
                size={68}
              />
            )}
          </div>

          {/* Structured Briefing Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              <p className="text-xs text-[#A5B2AA]">Operational Issue</p>
              <p className="text-[#F5F2EA] font-medium">{currentInstruction.operationalIssue}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[#A5B2AA]">Pending Action ({currentInstruction.responsibleTeam})</p>
              <p className="text-[#F5F2EA]">{currentInstruction.pendingAction}</p>
            </div>
            <div className="md:col-span-2 rounded-lg border border-[#E8B96E]/50 bg-[#19201E] p-4">
              <p className="text-xs font-medium text-[#E8B96E]">Critical Restriction</p>
              <p className="mt-1 text-base font-medium text-[#F5F2EA]">
                {currentInstruction.criticalRestriction}
              </p>
              <p className="mt-2 text-xs text-[#A5B2AA]">
                Original transcript: &ldquo;{currentInstruction.originalTranscript}&rdquo;
              </p>
            </div>
          </div>

          {translatedText && (
            <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-4 space-y-1">
              <p className="text-xs font-medium text-[#DCA46B]">
                Translated Briefing ({LANGUAGE_LABELS[language].name})
              </p>
              <p className="text-sm text-[#F5F2EA] leading-relaxed">{translatedText}</p>
            </div>
          )}

          {translationNotice && (
            <p className="text-xs text-[#E8B96E] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{translationNotice}</span>
            </p>
          )}

          {/* Voice Command Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void deliverBriefing(activeHandover, instructionIndex)}
              className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              <span>Start / Repeat Briefing</span>
            </button>

            <button
              type="button"
              onClick={() => void deliverBriefing(activeHandover, instructionIndex, 0.76)}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#2C3630] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] whitespace-nowrap cursor-pointer"
            >
              Speak Slowly
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeLanguage(SupportedLanguage.TAMIL);
                void deliverBriefing(activeHandover, instructionIndex, undefined, SupportedLanguage.TAMIL);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#2C3630] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-[#DCA46B]" />
              <span>Explain in Tamil</span>
            </button>

            {activeHandover.instructions.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = (instructionIndex + 1) % activeHandover.instructions.length;
                  setInstructionIndex(next);
                  void deliverBriefing(activeHandover, next);
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#35413A] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Next Instruction</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                voice.stopSpeaking();
                onStartVerification(activeHandover);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#79C6A3] text-[#151A19] text-sm font-semibold hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap ml-auto cursor-pointer"
            >
              <span>Start V-HIP Verification</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Spoken Voice Command Capture */}
          <div className="pt-4 border-t border-[#35413A] space-y-4">
            {(() => {
              const isWispr = speechProvider === SpeechProviderId.WISPR_FLOW;
              const isNative =
                speechProvider === SpeechProviderId.BROWSER ||
                speechProvider === SpeechProviderId.AUDIO_AI;
              const orbState: LivingVoiceOrbState = voice.isRequestingPermission
                ? 'requesting_permission'
                : voice.isRecording
                  ? voice.isSilenceDetected
                    ? 'silence_detected'
                    : 'listening'
                  : voice.isTranscribingAudio
                    ? 'processing'
                    : voice.isSpeaking
                      ? 'speaking'
                      : briefingState === ConversationState.ERROR
                        ? 'error_or_clarification'
                        : isWispr
                          ? 'wispr_ready'
                          : 'idle';

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <LivingVoiceOrb
                    compact
                    orbState={orbState}
                    analyser={voice.analyserNode}
                    durationMs={voice.durationMs}
                    isClipping={voice.audioMetrics.isClipping}
                    liveTranscript={voice.interimTranscript || null}
                    secondaryPrompt={
                      isWispr
                        ? 'Click the command box and use your Wispr Flow hotkey to dictate: "Start my handover", "Repeat briefing", or "Start verification".'
                        : 'Say: "Start my handover", "Repeat briefing", "Speak slowly", "Explain in Tamil", or "Start verification".'
                    }
                    onPrimaryAction={() => {
                      if (!isNative) {
                        commandInputRef.current?.focus();
                        return;
                      }
                      if (voice.isRecording) void voice.stopRecording();
                      else void voice.startRecording();
                    }}
                    onStopSpeaking={voice.stopSpeaking}
                    onRetry={
                      isNative
                        ? () => {
                            setBriefingState(ConversationState.IDLE);
                            setStatusMessage(null);
                            void voice.startRecording();
                          }
                        : undefined
                    }
                    onFallbackAction={() => commandInputRef.current?.focus()}
                    fallbackActionLabel="Focus Command Input"
                  />

                  <div className="space-y-3">
                    {isNative && (
                      <LiveWaveform
                        analyser={voice.analyserNode}
                        isRecording={voice.isRecording}
                        metrics={voice.audioMetrics}
                      />
                    )}

                    {isWispr && (
                      <p className="text-xs text-[#A5B2AA] rounded-lg border border-[#35413A] bg-[#19201E] px-3 py-2">
                        <strong className="text-[#F5F2EA]">Wispr Flow Ready:</strong> Focus the input below, activate your Wispr Flow hotkey, and dictate any briefing command.
                      </p>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!commandInput.trim()) return;
                        const txt = commandInput;
                        setCommandInput('');
                        void handleVoiceCommand(txt);
                      }}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    >
                      <input
                        ref={commandInputRef}
                        type="text"
                        value={commandInput}
                        onChange={(e) => setCommandInput(e.target.value)}
                        placeholder='Dictate via Wispr Flow or type command (e.g. "Start my handover")'
                        className="flex-1 min-h-[44px] rounded-lg border border-[#35413A] bg-[#151A19] px-3 text-xs text-[#F5F2EA] placeholder:text-[#A5B2AA]/60 focus:border-[#DCA46B]"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 rounded-lg bg-[#2C3630] border border-[#35413A] text-xs font-semibold text-[#DCA46B] hover:border-[#DCA46B] whitespace-nowrap cursor-pointer"
                      >
                        Run Command
                      </button>
                    </form>

                    {statusMessage && <p className="text-xs text-[#A5B2AA]">{statusMessage}</p>}
                  </div>
                </div>
              );
            })()}

            {voice.isRecording && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => void voice.stopRecording()}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Listening</span>
                </button>
              </div>
            )}
          </div>

          {/* Instruction Verification Status Strip */}
          <div className="pt-3 border-t border-[#35413A] text-xs text-[#A5B2AA] flex flex-wrap items-center justify-between gap-2">
            <span>
              Current instruction status:{' '}
              <strong className="text-[#F5F2EA]">
                {currentInstruction.verificationStatus === VerificationOutcome.CORRECT ||
                currentInstruction.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
                  ? 'Acknowledged'
                  : currentInstruction.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
                    ? 'Escalated for Supervisor Review'
                    : 'Pending V-HIP Verification'}
              </strong>
            </span>
            <span className="flex items-center gap-1">
              <Mic className="w-3.5 h-3.5 text-[#DCA46B]" />
              <span>Voice commands coordinated with TTS playback</span>
            </span>
          </div>
        </section>
      )}
    </div>
  );
};
