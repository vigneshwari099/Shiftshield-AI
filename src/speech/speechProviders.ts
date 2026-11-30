import { LANGUAGE_LABELS, SpeechProviderId, SupportedLanguage } from '../shared/types';

export interface SpeechProviderDescriptor {
  id: SpeechProviderId;
  name: string;
  shortLabel: string;
  description: string;
  honestLimitation: string;
  consumesProcessedAudio: boolean;
}

export const SPEECH_PROVIDERS: SpeechProviderDescriptor[] = [
  {
    id: SpeechProviderId.BROWSER,
    name: 'Browser Speech Recognition',
    shortLabel: 'Browser Mic',
    description: 'Uses the browser Web Speech API for live microphone transcription.',
    honestLimitation:
      'Browser SpeechRecognition manages its own microphone stream (does not consume the separate Web Audio DSP stream) and may require internet connectivity.',
    consumesProcessedAudio: false,
  },
  {
    id: SpeechProviderId.AUDIO_AI,
    name: 'NoiseShield Audio AI Transcription',
    shortLabel: 'Audio AI',
    description: 'Sends NoiseShield DSP-processed recorded audio to the optional server-side Gemini transcription adapter.',
    honestLimitation:
      'Requires GEMINI_API_KEY on the server. Truly evaluates NoiseShield-processed audio buffers rather than browser stream.',
    consumesProcessedAudio: true,
  },
  {
    id: SpeechProviderId.WISPR_FLOW,
    name: 'Wispr Flow Desktop Dictation',
    shortLabel: 'Wispr Flow',
    description: 'Dedicated editable voice-dictation field for hands-free dictation through the Wispr Flow desktop app.',
    honestLimitation:
      'Operates via desktop OS voice dictation into the focused input field (no unofficial API or fabricated SDK).',
    consumesProcessedAudio: false,
  },
  {
    id: SpeechProviderId.MANUAL,
    name: 'Manual Fallback Input',
    shortLabel: 'Manual Text',
    description: 'Explicit text fallback when microphones, browser recognition, or noisy environments prevent speech capture.',
    honestLimitation: 'Typed fallback; clearly logged as manual input in audit records.',
    consumesProcessedAudio: false,
  },
];

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string; confidence?: number };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface BrowserRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserRecognitionInstance;

export function getBrowserSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isBrowserSpeechRecognitionSupported(): boolean {
  return getBrowserSpeechRecognitionCtor() !== null;
}

export function createBrowserRecognitionSession(params: {
  language: SupportedLanguage;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (code: string, message: string) => void;
  onEnd: () => void;
}): BrowserRecognitionInstance | null {
  const Ctor = getBrowserSpeechRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = LANGUAGE_LABELS[params.language]?.recognitionLang ?? 'en-IN';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let accumulatedFinal = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const text = res[0]?.transcript ?? '';
      if (res.isFinal) {
        accumulatedFinal = `${accumulatedFinal} ${text}`.trim();
      } else {
        interim = `${interim} ${text}`.trim();
      }
    }
    const combined = `${accumulatedFinal} ${interim}`.trim();
    if (interim) {
      params.onInterim(combined);
    } else if (accumulatedFinal) {
      params.onFinal(accumulatedFinal);
    }
  };

  recognition.onerror = (ev) => {
    const code = ev.error || 'unknown';
    const map: Record<string, string> = {
      'not-allowed': 'Microphone permission was denied by the browser.',
      'service-not-allowed': 'Speech recognition service was blocked by browser permissions.',
      'no-speech': 'No speech was detected. Please speak clearly when safe or use Wispr Flow / manual fallback.',
      'audio-capture': 'No working microphone hardware was found.',
      network: 'Browser speech recognition requires network access and could not connect.',
      aborted: 'Speech recognition session stopped.',
    };
    params.onError(code, map[code] ?? `Speech recognition error: ${code}`);
  };

  recognition.onend = () => {
    params.onEnd();
  };

  return recognition;
}
