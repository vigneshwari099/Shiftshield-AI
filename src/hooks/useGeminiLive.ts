import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GeminiLiveAudioEngine,
  MicAppliedDiagnostics,
} from '../audio/geminiLiveAudio';
import {
  EvidenceFindingRecord,
  LiveConnectionState,
  NoiseShieldSettings,
  SupportedLanguage,
  ToolExecutionRecord,
} from '../shared/types';
import { executeToolApi, reconcileClaimApi } from '../services/apiClient';

export interface LiveConversationEntry {
  id: string;
  role: 'worker' | 'assistant' | 'tool' | 'system';
  text: string;
  timestamp: string;
  source: 'gemini_live' | 'manual_fallback' | 'tool_event';
  toolName?: string;
}

interface UseGeminiLiveParams {
  sessionToken: string | null;
  language: SupportedLanguage;
  handoverId: string | null;
  noiseShield: NoiseShieldSettings;
  onToolExecution?: (record: ToolExecutionRecord) => void;
  onFindingsDiscovered?: (findings: EvidenceFindingRecord[]) => void;
  onHandoverCreated?: (handoverId: string) => void;
}

export function useGeminiLive(params: UseGeminiLiveParams) {
  const [connectionState, setConnectionState] = useState<LiveConnectionState>('disconnected');
  const [liveModel, setLiveModel] = useState<string | null>(null);
  const [liveProvider, setLiveProvider] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [entries, setEntries] = useState<LiveConversationEntry[]>([]);
  const [toolExecutions, setToolExecutions] = useState<ToolExecutionRecord[]>([]);
  const [lastInterruptionLatencyMs, setLastInterruptionLatencyMs] = useState<number | null>(null);
  const [lastResponseLatencyMs, setLastResponseLatencyMs] = useState<number | null>(null);
  const [micDiagnostics, setMicDiagnostics] = useState<MicAppliedDiagnostics | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<GeminiLiveAudioEngine | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualDisconnectRef = useRef(false);
  const lastUserTurnAtRef = useRef<number | null>(null);
  const outputBufferRef = useRef('');
  const inputBufferRef = useRef('');
  const lastServerTurnEpochRef = useRef(0);
  const minAcceptedTurnEpochRef = useRef(0);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const appendEntry = useCallback((entry: Omit<LiveConversationEntry, 'id' | 'timestamp'>) => {
    setEntries((prev) => [
      ...prev.slice(-60),
      {
        ...entry,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      },
    ]);
  }, []);

  const stopResources = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.onmessage = null;
        wsRef.current.close(1000, 'Client disconnected');
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.dispose();
      audioRef.current = null;
    }
    setMicDiagnostics(null);
    setMicLevel(0);
  }, []);

  const interrupt = useCallback(
    (origin: 'button' | 'voice_barge_in' | 'server' = 'button', serverEpoch?: number) => {
      const audio = audioRef.current;
      let stopMs: number | null = null;
      if (audio) {
        const res = audio.interruptPlayback();
        stopMs = res.stopLatencyMs;
        setLastInterruptionLatencyMs(res.stopLatencyMs);
      }
      if (typeof serverEpoch === 'number') {
        lastServerTurnEpochRef.current = Math.max(lastServerTurnEpochRef.current, serverEpoch);
        minAcceptedTurnEpochRef.current = Math.max(minAcceptedTurnEpochRef.current, serverEpoch);
      } else {
        minAcceptedTurnEpochRef.current = Math.max(
          minAcceptedTurnEpochRef.current,
          lastServerTurnEpochRef.current + 1
        );
      }
      outputBufferRef.current = '';
      setConnectionState('interrupted');

      if (origin !== 'server' && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'interrupt',
            clientTimestampMs: Date.now(),
          })
        );
      }

      appendEntry({
        role: 'system',
        text:
          origin === 'server'
            ? `Barge-in interruption confirmed by Gemini Live (playback stopped in ${stopMs ?? 0} ms).`
            : `Playback interrupted by operator (${origin === 'voice_barge_in' ? 'voice activity' : 'manual barge-in'}, audio stopped in ${stopMs ?? 0} ms).`,
        source: 'gemini_live',
      });

      setTimeout(() => {
        setConnectionState((prev) => (prev === 'interrupted' ? 'listening' : prev));
      }, 450);
    },
    [appendEntry]
  );

  const connect = useCallback(async () => {
    const currentParams = paramsRef.current;
    if (!currentParams.sessionToken) {
      setError('Sign in through Demo Authentication before starting a Gemini Live session.');
      return;
    }

    manualDisconnectRef.current = false;
    setError(null);
    setConnectionState('connecting');
    stopResources();

    const audioEngine = new GeminiLiveAudioEngine({
      onSpeakingChange: (speaking) => {
        setConnectionState((prev) => {
          if (prev === 'disconnected' || prev === 'reconnecting') return prev;
          return speaking ? 'speaking' : 'listening';
        });
      },
    });
    audioRef.current = audioEngine;

    // 1. Open WebSocket to server-side Gemini Live gateway
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const query = new URLSearchParams({
      token: currentParams.sessionToken,
      language: currentParams.language,
    });
    if (currentParams.handoverId) {
      query.set('handoverId', currentParams.handoverId);
    }

    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${query.toString()}`);
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptRef.current = 0;
    };

    ws.onmessage = async (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'session_ready': {
          setLiveModel(String(msg.model || 'gemini-4-live'));
          setLiveProvider(String(msg.provider || 'gemini_developer_api'));
          try {
            const diag = await audioEngine.startCapture({
              echoCancellation: paramsRef.current.noiseShield.echoCancellation,
              noiseSuppression: paramsRef.current.noiseShield.noiseSuppression,
              autoGainControl: paramsRef.current.noiseShield.autoGainControl,
              onPcmChunk: (base64Pcm16k, rms) => {
                setMicLevel(Math.min(1, rms * 6));
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'audio_chunk', audioBase64: base64Pcm16k }));
                }
              },
              onLocalBargeInDetected: () => {
                interrupt('voice_barge_in');
              },
            });
            setMicDiagnostics(diag);
            setConnectionState('listening');
            appendEntry({
              role: 'system',
              text: `Gemini Live native audio connected (${String(msg.model)}). Speak naturally in English, Tamil, or Tanglish — interrupt at any time.`,
              source: 'gemini_live',
            });
          } catch (micErr) {
            const micMessage =
              micErr instanceof Error ? micErr.message : 'Microphone access failed.';
            setError(`Microphone unavailable (${micMessage}). Gemini Live text turn or Manual Text Fallback remains available.`);
            setConnectionState('listening');
          }
          break;
        }

        case 'audio_output': {
          const msgTurnEpoch = typeof msg.turnEpoch === 'number' ? msg.turnEpoch : lastServerTurnEpochRef.current;
          if (msgTurnEpoch < minAcceptedTurnEpochRef.current) {
            // Drop stale in-flight audio frame belonging to an interrupted turn
            break;
          }
          lastServerTurnEpochRef.current = Math.max(lastServerTurnEpochRef.current, msgTurnEpoch);
          if (lastUserTurnAtRef.current !== null) {
            setLastResponseLatencyMs(Date.now() - lastUserTurnAtRef.current);
            lastUserTurnAtRef.current = null;
          }
          const base64 = String(msg.audioBase64 || '');
          if (base64 && audioRef.current) {
            const epoch = audioRef.current.playbackQueue.getEpoch();
            audioRef.current.enqueuePcm24kPlayback(base64, epoch);
            setConnectionState('speaking');
          }
          break;
        }

        case 'interrupted': {
          const serverEpoch = typeof msg.turnEpoch === 'number' ? msg.turnEpoch : undefined;
          interrupt('server', serverEpoch);
          break;
        }

        case 'input_transcription': {
          const text = String(msg.text || '');
          if (text) {
            inputBufferRef.current = `${inputBufferRef.current}${text}`;
            setInputTranscript(inputBufferRef.current.trim());
            lastUserTurnAtRef.current = Date.now();
          }
          break;
        }

        case 'output_transcription': {
          const msgTurnEpoch = typeof msg.turnEpoch === 'number' ? msg.turnEpoch : lastServerTurnEpochRef.current;
          if (msgTurnEpoch < minAcceptedTurnEpochRef.current) {
            break;
          }
          const text = String(msg.text || '');
          if (text) {
            outputBufferRef.current = `${outputBufferRef.current}${text}`;
            setOutputTranscript(outputBufferRef.current.trim());
          }
          break;
        }

        case 'turn_complete': {
          if (inputBufferRef.current.trim()) {
            appendEntry({
              role: 'worker',
              text: inputBufferRef.current.trim(),
              source: 'gemini_live',
            });
            inputBufferRef.current = '';
          }
          if (outputBufferRef.current.trim()) {
            appendEntry({
              role: 'assistant',
              text: outputBufferRef.current.trim(),
              source: 'gemini_live',
            });
            outputBufferRef.current = '';
          }
          setConnectionState((prev) => (prev === 'speaking' ? prev : 'listening'));
          break;
        }

        case 'tool_call_started': {
          setConnectionState('processing');
          appendEntry({
            role: 'tool',
            toolName: String(msg.toolName || ''),
            text: `Executing tool ${String(msg.toolName || '')}...`,
            source: 'tool_event',
          });
          break;
        }

        case 'tool_call_completed': {
          const rec = msg.executionRecord as ToolExecutionRecord | undefined;
          if (rec) {
            setToolExecutions((prev) => [rec, ...prev.slice(0, 39)]);
            paramsRef.current.onToolExecution?.(rec);
          }
          const resp = (msg.response || {}) as Record<string, unknown>;
          if (Array.isArray(resp.findings)) {
            paramsRef.current.onFindingsDiscovered?.(resp.findings as EvidenceFindingRecord[]);
          }
          if (msg.toolName === 'save_handover_draft' && typeof resp.handoverId === 'string') {
            paramsRef.current.onHandoverCreated?.(resp.handoverId);
          }
          appendEntry({
            role: 'tool',
            toolName: String(msg.toolName || ''),
            text: `Tool ${String(msg.toolName || '')} ${msg.ok ? 'completed' : 'rejected'} (${rec?.latencyMs ?? 0} ms).`,
            source: 'tool_event',
          });
          break;
        }

        case 'error': {
          setError(String(msg.message || 'Gemini Live error.'));
          break;
        }

        case 'session_closed': {
          setConnectionState('disconnected');
          break;
        }
      }
    };

    ws.onerror = () => {
      setError('Gemini Live WebSocket error. Explicit Manual Text Fallback remains available.');
    };

    ws.onclose = (ev) => {
      if (manualDisconnectRef.current) {
        setConnectionState('disconnected');
        return;
      }

      // Do not auto-retry auth/config permanent failures
      if (ev.code === 4001 || ev.code === 4002 || ev.code === 4003) {
        stopResources();
        setConnectionState('disconnected');
        return;
      }

      if (reconnectAttemptRef.current < 3) {
        reconnectAttemptRef.current += 1;
        setConnectionState('reconnecting');
        const delayMs = 800 * Math.pow(2, reconnectAttemptRef.current - 1);
        reconnectTimerRef.current = setTimeout(() => {
          void connect();
        }, delayMs);
      } else {
        stopResources();
        setConnectionState('disconnected');
        setError('Gemini Live disconnected after reconnection attempts. Use explicit Manual Text Fallback.');
      }
    };
  }, [appendEntry, interrupt, stopResources]);

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    stopResources();
    setConnectionState('disconnected');
  }, [stopResources]);

  /**
   * Explicit Manual Text Fallback:
   * - If Gemini Live WebSocket is connected, sends text turn directly to Gemini Live.
   * - Otherwise, explicitly executes server-side verify_handover_claim & get_pending_obligations
   *   tools so reviewers can test the full evidence reconciliation pipeline without a microphone.
   */
  const sendTextFallback = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      lastUserTurnAtRef.current = Date.now();
      setInputTranscript(trimmed);
      appendEntry({
        role: 'worker',
        text: trimmed,
        source: wsRef.current?.readyState === WebSocket.OPEN ? 'gemini_live' : 'manual_fallback',
      });

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        setConnectionState('processing');
        wsRef.current.send(JSON.stringify({ type: 'text_input', text: trimmed }));
        return;
      }

      // Explicit Manual Text Fallback via real server tool handlers
      try {
        setError(null);
        const started = Date.now();
        if (paramsRef.current.sessionToken) {
          const toolRes = await executeToolApi({
            toolName: 'verify_handover_claim',
            args: {
              claimText: trimmed,
              handoverId: paramsRef.current.handoverId ?? undefined,
            },
          });
          setLastResponseLatencyMs(Date.now() - started);
          setToolExecutions((prev) => [toolRes.executionRecord, ...prev.slice(0, 39)]);
          paramsRef.current.onToolExecution?.(toolRes.executionRecord);

          const findings = (toolRes.response.findings as EvidenceFindingRecord[] | undefined) ?? [];
          paramsRef.current.onFindingsDiscovered?.(findings);

          const summary = String(toolRes.response.reconciliationSummary || 'Reconciliation complete.');
          setOutputTranscript(summary);
          appendEntry({
            role: 'assistant',
            text: `[Manual Text Fallback] ${summary}`,
            source: 'manual_fallback',
          });
        } else {
          const recon = await reconcileClaimApi({
            claimText: trimmed,
            handoverId: paramsRef.current.handoverId ?? undefined,
          });
          setLastResponseLatencyMs(Date.now() - started);
          paramsRef.current.onFindingsDiscovered?.(recon.findings);
          setOutputTranscript(recon.reconciliationSummary);
          appendEntry({
            role: 'assistant',
            text: `[Manual Text Fallback] ${recon.reconciliationSummary}`,
            source: 'manual_fallback',
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Manual fallback evaluation failed.');
      }
    },
    [appendEntry]
  );

  // Sync handoverId / language updates to live session
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'set_context',
          handoverId: params.handoverId,
          language: params.language,
        })
      );
    }
  }, [params.handoverId, params.language]);

  // Strict resource cleanup on unmount
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      stopResources();
    };
  }, [stopResources]);

  const analyser = audioRef.current?.getActiveAnalyser(connectionState === 'speaking') ?? null;

  return {
    connectionState,
    liveModel,
    liveProvider,
    inputTranscript,
    outputTranscript,
    entries,
    toolExecutions,
    lastInterruptionLatencyMs,
    lastResponseLatencyMs,
    micDiagnostics,
    micLevel,
    analyser,
    error,
    connect,
    disconnect,
    interrupt,
    sendTextFallback,
    setToolExecutions,
  };
}
