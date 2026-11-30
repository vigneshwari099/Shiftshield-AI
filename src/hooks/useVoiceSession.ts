import { useCallback, useEffect, useRef, useState } from 'react';
import { blobToBase64, CapturedAudioResult, NoiseShieldEngine } from '../audio/noiseShieldEngine';
import {
  BrowserRecognitionInstance,
  createBrowserRecognitionSession,
  isBrowserSpeechRecognitionSupported,
} from '../speech/speechProviders';
import { speechPlayback } from '../speech/speechSynthesis';
import { apiClient } from '../services/apiClient';
import {
  AppliedAudioConstraints,
  AudioMetricsSnapshot,
  NoiseShieldSettings,
  SpeechProviderId,
  SupportedLanguage,
} from '../shared/types';
import { UNCLEAR_SPEECH_PROMPT } from '../shared/vhipEngine';

export interface VoiceSessionResult {
  transcript: string;
  source: SpeechProviderId;
  audioCapture: CapturedAudioResult | null;
  recognitionError?: string;
}

const SILENCE_HOLD_MS = 1800;
const METRICS_UI_THROTTLE_MS = 150;

export function useVoiceSession(params: {
  language: SupportedLanguage;
  provider: SpeechProviderId;
  noiseShieldSettings: NoiseShieldSettings;
  onTranscriptReady: (result: VoiceSessionResult) => void;
  onPermissionOrCaptureError: (
    message: string,
    errorKind: 'permission' | 'hardware' | 'recognition' | 'provider'
  ) => void;
  onSpeechPlaybackEnded?: () => void;
}) {
  const {
    language,
    provider,
    noiseShieldSettings,
    onTranscriptReady,
    onPermissionOrCaptureError,
    onSpeechPlaybackEnded,
  } = params;

  const [isRecording, setIsRecording] = useState(false);
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSilenceDetected, setIsSilenceDetected] = useState(false);
  const [durationMs, setDurationMs] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioMetrics, setAudioMetrics] = useState<AudioMetricsSnapshot>({
    rms: 0,
    peak: 0,
    isClipping: false,
    isSilent: true,
    speechActivityDetected: false,
    qualityWarning: null,
  });
  const [appliedConstraints, setAppliedConstraints] = useState<AppliedAudioConstraints>({
    supported: NoiseShieldEngine.getSupportedConstraints(),
    applied: null,
  });
  const [lastCapture, setLastCapture] = useState<CapturedAudioResult | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const engineRef = useRef<NoiseShieldEngine | null>(null);
  const recognitionRef = useRef<BrowserRecognitionInstance | null>(null);
  const transcriptBufferRef = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const lastSpeechAtRef = useRef<number>(0);
  const lastMetricsPushRef = useRef<number>(0);
  const isStartingRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);
  const onSpeechEndedRef = useRef<(() => void) | undefined>(onSpeechPlaybackEnded);
  onSpeechEndedRef.current = onSpeechPlaybackEnded;

  const stopLoops = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const releaseAllAudio = useCallback(() => {
    stopLoops();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    }
    if (engineRef.current) {
      engineRef.current.cancel();
      engineRef.current = null;
    }
    isStartingRef.current = false;
    setAnalyserNode(null);
    setIsRecording(false);
    setIsRequestingPermission(false);
    setIsSilenceDetected(false);
    setDurationMs(0);
  }, [stopLoops]);

  // Release microphone tracks, animation frames, and speech playback on unmount
  useEffect(() => {
    return () => {
      releaseAllAudio();
      speechPlayback.stop();
    };
  }, [releaseAllAudio]);

  useEffect(() => {
    return () => {
      if (lastCapture?.rawUrl) URL.revokeObjectURL(lastCapture.rawUrl);
      if (lastCapture?.processedUrl) URL.revokeObjectURL(lastCapture.processedUrl);
    };
  }, [lastCapture]);

  const speakResponse = useCallback(
    (
      text: string,
      overrideRate?: number,
      overrideLanguage?: SupportedLanguage,
      options?: { allowAutoContinue?: boolean }
    ) => {
      if (!noiseShieldSettings.autoSpeakResponses && overrideRate === undefined) {
        return;
      }
      // Guarantee microphone & speech recognition are suspended during AI speech playback
      if (isRecording || engineRef.current || recognitionRef.current) {
        releaseAllAudio();
      }
      speechPlayback.speak({
        text,
        language: overrideLanguage ?? language,
        rate: overrideRate ?? noiseShieldSettings.speechRate,
        onStart: () => setIsSpeaking(true),
        onEnd: () => {
          setIsSpeaking(false);
          if (options?.allowAutoContinue !== false) {
            onSpeechEndedRef.current?.();
          }
        },
        onError: () => setIsSpeaking(false),
      });
    },
    [
      isRecording,
      language,
      noiseShieldSettings.autoSpeakResponses,
      noiseShieldSettings.speechRate,
      releaseAllAudio,
    ]
  );

  const stopSpeaking = useCallback(() => {
    speechPlayback.stop();
    setIsSpeaking(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (isStartingRef.current || isRecording || isRequestingPermission || isTranscribingAudio) {
      return;
    }

    // Stop any active TTS playback before opening microphone
    if (speechPlayback.isSpeaking()) {
      speechPlayback.stop();
      setIsSpeaking(false);
    }

    if (provider === SpeechProviderId.WISPR_FLOW || provider === SpeechProviderId.MANUAL) {
      onPermissionOrCaptureError(
        provider === SpeechProviderId.WISPR_FLOW
          ? 'Wispr Flow dictation mode is selected. Focus the dictation box below and activate your Wispr Flow hotkey to dictate.'
          : 'Manual fallback mode is selected. Type your shift instruction below or switch to Browser Mic / Audio AI.',
        'provider'
      );
      return;
    }

    if (!NoiseShieldEngine.isSupported()) {
      onPermissionOrCaptureError(
        'This browser does not support navigator.mediaDevices.getUserMedia. Use Wispr Flow dictation or Manual Fallback.',
        'hardware'
      );
      return;
    }

    if (provider === SpeechProviderId.BROWSER && !isBrowserSpeechRecognitionSupported()) {
      onPermissionOrCaptureError(
        'Browser SpeechRecognition is not available in this browser. Switch to NoiseShield Audio AI, Wispr Flow dictation, or Manual Fallback.',
        'provider'
      );
      return;
    }

    isStartingRef.current = true;
    isStoppingRef.current = false;
    transcriptBufferRef.current = '';
    setInterimTranscript('');
    setIsSilenceDetected(false);
    setIsRequestingPermission(true);

    try {
      const engine = new NoiseShieldEngine();
      engineRef.current = engine;
      const { analyser, appliedConstraints: applied } = await engine.start(noiseShieldSettings);
      isStartingRef.current = false;
      setAnalyserNode(analyser);
      setAppliedConstraints(applied);
      setIsRequestingPermission(false);
      setIsRecording(true);
      const now = Date.now();
      startedAtRef.current = now;
      lastSpeechAtRef.current = now;
      lastMetricsPushRef.current = 0;
      setDurationMs(0);

      timerRef.current = setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current;
        setDurationMs(elapsed);
        const silentForMs = Date.now() - lastSpeechAtRef.current;
        setIsSilenceDetected(elapsed >= SILENCE_HOLD_MS && silentForMs >= SILENCE_HOLD_MS);
      }, 200);

      // Accumulate real audio metrics every frame, but throttle React state updates to ~150ms
      // to avoid 60fps React re-renders. Canvas visualizations read AnalyserNode directly.
      const sampleLoop = () => {
        if (!engineRef.current) return;
        const snap = engineRef.current.sampleMetrics();
        if (snap.speechActivityDetected || snap.rms >= 0.018) {
          lastSpeechAtRef.current = Date.now();
        }
        const ts = performance.now();
        if (ts - lastMetricsPushRef.current >= METRICS_UI_THROTTLE_MS) {
          lastMetricsPushRef.current = ts;
          setAudioMetrics(snap);
        }
        rafRef.current = requestAnimationFrame(sampleLoop);
      };
      rafRef.current = requestAnimationFrame(sampleLoop);

      if (provider === SpeechProviderId.BROWSER) {
        const rec = createBrowserRecognitionSession({
          language,
          onInterim: (text) => {
            transcriptBufferRef.current = text;
            lastSpeechAtRef.current = Date.now();
            setIsSilenceDetected(false);
            setInterimTranscript(text);
          },
          onFinal: (text) => {
            transcriptBufferRef.current = text;
            lastSpeechAtRef.current = Date.now();
            setIsSilenceDetected(false);
            setInterimTranscript(text);
          },
          onError: (code, message) => {
            if (code === 'aborted') return;
            if (code === 'no-speech') {
              onPermissionOrCaptureError(UNCLEAR_SPEECH_PROMPT, 'recognition');
            } else if (code === 'not-allowed' || code === 'service-not-allowed') {
              onPermissionOrCaptureError(message, 'permission');
            } else {
              onPermissionOrCaptureError(message, 'recognition');
            }
          },
          onEnd: () => {
            // Handled explicitly on stopRecording
          },
        });

        if (rec) {
          recognitionRef.current = rec;
          try {
            rec.start();
          } catch {
            onPermissionOrCaptureError('Unable to start browser speech recognition.', 'recognition');
          }
        }
      }
    } catch (err) {
      releaseAllAudio();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onPermissionOrCaptureError(
          'Microphone permission was denied. Allow microphone access in browser settings, or continue using Wispr Flow dictation or Manual Fallback.',
          'permission'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        onPermissionOrCaptureError(
          'No microphone device was detected. Connect a microphone or use Wispr Flow / Manual Fallback.',
          'hardware'
        );
      } else {
        onPermissionOrCaptureError(
          err instanceof Error ? err.message : 'Unable to initialize microphone capture.',
          'hardware'
        );
      }
    }
  }, [
    isRecording,
    isRequestingPermission,
    isTranscribingAudio,
    language,
    noiseShieldSettings,
    onPermissionOrCaptureError,
    provider,
    releaseAllAudio,
  ]);

  const stopRecording = useCallback(async () => {
    if (!isRecording || isStoppingRef.current) return;
    isStoppingRef.current = true;
    stopLoops();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop error
      }
      recognitionRef.current = null;
    }

    let capture: CapturedAudioResult | null = null;
    if (engineRef.current) {
      capture = await engineRef.current.stop();
      engineRef.current = null;
      if (noiseShieldSettings.consentTemporaryAudioPlayback) {
        setLastCapture(capture);
      } else {
        if (capture.rawUrl) URL.revokeObjectURL(capture.rawUrl);
        if (capture.processedUrl) URL.revokeObjectURL(capture.processedUrl);
        setLastCapture(null);
      }
    }

    setAnalyserNode(null);
    setIsRecording(false);
    setIsSilenceDetected(false);
    setDurationMs(0);

    // Path A: NoiseShield Processed Audio -> Server Audio AI Transcription
    if (provider === SpeechProviderId.AUDIO_AI) {
      const targetBlob = capture?.processedBlob ?? capture?.rawBlob;
      if (!targetBlob || targetBlob.size < 100) {
        onPermissionOrCaptureError(UNCLEAR_SPEECH_PROMPT, 'recognition');
        isStoppingRef.current = false;
        return;
      }

      setIsTranscribingAudio(true);
      try {
        const audioBase64 = await blobToBase64(targetBlob);
        const res = await apiClient.transcribeAudio({
          audioBase64,
          mimeType: capture?.mimeType || 'audio/webm',
          language,
        });
        setIsTranscribingAudio(false);
        isStoppingRef.current = false;
        onTranscriptReady({
          transcript: res.transcript,
          source: SpeechProviderId.AUDIO_AI,
          audioCapture: capture,
        });
      } catch (err) {
        setIsTranscribingAudio(false);
        isStoppingRef.current = false;
        onPermissionOrCaptureError(
          err instanceof Error
            ? `${err.message} Switch to Browser Mic, Wispr Flow, or Manual Fallback.`
            : 'Audio AI transcription failed.',
          'provider'
        );
      }
      return;
    }

    // Path B: Browser SpeechRecognition
    await new Promise((r) => setTimeout(r, 250));
    const finalTranscript = transcriptBufferRef.current.trim();
    isStoppingRef.current = false;

    if (!finalTranscript) {
      if (capture && capture.speechFrames === 0) {
        onPermissionOrCaptureError(
          'Silence detected — no speech activity reached the microphone. ' + UNCLEAR_SPEECH_PROMPT,
          'recognition'
        );
      } else {
        onPermissionOrCaptureError(UNCLEAR_SPEECH_PROMPT, 'recognition');
      }
      return;
    }

    onTranscriptReady({
      transcript: finalTranscript,
      source: SpeechProviderId.BROWSER,
      audioCapture: capture,
    });
  }, [
    isRecording,
    language,
    noiseShieldSettings.consentTemporaryAudioPlayback,
    onPermissionOrCaptureError,
    onTranscriptReady,
    provider,
    stopLoops,
  ]);

  const cancelRecording = useCallback(() => {
    isStoppingRef.current = false;
    transcriptBufferRef.current = '';
    setInterimTranscript('');
    releaseAllAudio();
  }, [releaseAllAudio]);

  return {
    isRecording,
    isRequestingPermission,
    isTranscribingAudio,
    isSpeaking,
    isSilenceDetected,
    durationMs,
    interimTranscript,
    audioMetrics,
    appliedConstraints,
    lastCapture,
    analyserNode,
    startRecording,
    stopRecording,
    cancelRecording,
    speakResponse,
    stopSpeaking,
  };
}
