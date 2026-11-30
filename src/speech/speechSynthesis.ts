import { LANGUAGE_LABELS, SupportedLanguage } from '../shared/types';

export interface SpeechPlaybackOptions {
  text: string;
  language: SupportedLanguage;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

class CoordinatedSpeechSynthesis {
  private speaking = false;

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public isSpeaking(): boolean {
    if (!this.isSupported()) return false;
    return this.speaking || window.speechSynthesis.speaking;
  }

  public listVoices(): SpeechSynthesisVoice[] {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices();
  }

  public stop(): void {
    if (!this.isSupported()) return;
    this.speaking = false;
    window.speechSynthesis.cancel();
  }

  public speak(options: SpeechPlaybackOptions): boolean {
    if (!this.isSupported()) {
      options.onError?.('Browser SpeechSynthesis is not supported in this browser.');
      return false;
    }

    const cleanText = options.text.trim();
    if (!cleanText) return false;

    // Prevent overlapping speech playback
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const targetLang = LANGUAGE_LABELS[options.language]?.ttsLang ?? 'en-IN';
    utterance.lang = targetLang;
    utterance.rate = Math.min(1.4, Math.max(0.65, options.rate ?? 0.96));
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const exactMatch = voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase());
    const prefixMatch = voices.find((v) =>
      v.lang.toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase())
    );
    if (exactMatch) {
      utterance.voice = exactMatch;
    } else if (prefixMatch) {
      utterance.voice = prefixMatch;
    }

    utterance.onstart = () => {
      this.speaking = true;
      options.onStart?.();
    };
    utterance.onend = () => {
      this.speaking = false;
      options.onEnd?.();
    };
    utterance.onerror = (ev) => {
      this.speaking = false;
      if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
        options.onError?.(`Speech playback error: ${ev.error}`);
      } else {
        options.onEnd?.();
      }
    };

    this.speaking = true;
    window.speechSynthesis.speak(utterance);
    return true;
  }
}

export const speechPlayback = new CoordinatedSpeechSynthesis();
