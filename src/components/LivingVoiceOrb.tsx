import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Keyboard,
  Mic,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { LivingVoiceOrbState } from '../shared/types';

export interface LivingVoiceOrbProps {
  orbState: LivingVoiceOrbState;
  analyser: AnalyserNode | null;
  durationMs: number;
  isClipping?: boolean;
  errorSeverity?: 'warning' | 'error';
  customHeadline?: string | null;
  secondaryPrompt?: string | null;
  liveTranscript?: string | null;
  onPrimaryAction: () => void;
  onStopSpeaking?: () => void;
  onRetry?: () => void;
  onFallbackAction?: () => void;
  fallbackActionLabel?: string;
  compact?: boolean;
}

const DEFAULT_HEADLINES: Record<LivingVoiceOrbState, string> = {
  idle: 'Tap to speak.',
  requesting_permission: 'Connecting to your microphone...',
  listening: "I'm listening...",
  silence_detected: "Take your time. I'm listening.",
  processing: 'Understanding your handover...',
  speaking: 'ShiftShield is speaking...',
  awaiting_confirmation: 'Is this information correct?',
  success: 'Operation completed.',
  error_or_clarification: 'Attention required.',
  wispr_ready: 'Wispr Flow dictation ready.',
};

const PALETTE = {
  bg: '#151A19',
  surface: '#232B28',
  surfaceElevated: '#2C3630',
  copper: '#DCA46B',
  ivory: '#F5F2EA',
  sage: '#A5B2AA',
  border: '#35413A',
  success: '#79C6A3',
  warning: '#E8B96E',
  danger: '#EF7777',
};

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Living Voice Orb — signature audio-reactive voice interface for ShiftShield Voice AI.
 *
 * Audio-honesty guarantees:
 * - In `listening` and `silence_detected`, radial frequency bars and concentric sound waves
 *   are driven strictly by real Web Audio API AnalyserNode time-domain + frequency-domain data
 *   and real RMS amplitude via requestAnimationFrame with zero React re-renders per frame.
 * - Never generates random numbers pretending to be microphone audio.
 * - In `speaking`, browser SpeechSynthesis does not expose raw playback audio samples, so the
 *   sage-green wave animation is explicitly marked as a decorative speaking-state indicator.
 * - In `wispr_ready`, microphone is never activated and no audio-reactive waves are drawn.
 * - Respects `prefers-reduced-motion`.
 */
export const LivingVoiceOrb: React.FC<LivingVoiceOrbProps> = ({
  orbState,
  analyser,
  durationMs,
  isClipping = false,
  errorSeverity = 'warning',
  customHeadline,
  secondaryPrompt,
  liveTranscript,
  onPrimaryAction,
  onStopSpeaking,
  onRetry,
  onFallbackAction,
  fallbackActionLabel,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isClippingRef = useRef<boolean>(isClipping);
  isClippingRef.current = isClipping;

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cssSize = compact ? 216 : 256;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = cssSize * dpr;
    canvas.height = cssSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const innerRadius = compact ? 44 : 52;
    const maxRadius = cssSize / 2 - 8;

    const isLiveAudioState =
      (orbState === 'listening' || orbState === 'silence_detected') && analyser !== null;

    const timeData = isLiveAudioState ? new Uint8Array(analyser.fftSize) : null;
    const freqData = isLiveAudioState ? new Uint8Array(analyser.frequencyBinCount) : null;

    const barCount = 56;
    const smoothedBars = new Float32Array(barCount);
    let smoothedRms = 0;
    let rafId: number | null = null;
    const startTime = performance.now();

    const drawStaticBackdropRings = (accentHex: string, opacityBoost = 1) => {
      // Subtle concentric reference circles for industrial precision
      ctx.strokeStyle = hexToRgba(PALETTE.border, 0.7 * opacityBoost);
      ctx.lineWidth = 1;
      for (const rOffset of [14, 30, 48]) {
        const r = innerRadius + rOffset;
        if (r < maxRadius) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Subtle inner copper/accent perimeter halo
      const halo = ctx.createRadialGradient(cx, cy, innerRadius * 0.75, cx, cy, innerRadius + 38);
      halo.addColorStop(0, hexToRgba(accentHex, 0.16 * opacityBoost));
      halo.addColorStop(1, hexToRgba(accentHex, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, innerRadius + 38, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawFrame = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      ctx.clearRect(0, 0, cssSize, cssSize);

      // ============================================================
      // STATES 3 & 4: LISTENING / SILENCE DETECTED (REAL WEB AUDIO)
      // ============================================================
      if (isLiveAudioState && analyser && timeData && freqData) {
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const sample = (timeData[i] - 128) / 128;
          sumSq += sample * sample;
        }
        const rawRms = Math.sqrt(sumSq / timeData.length);
        // Smooth decay so waves settle gracefully during silence
        const smoothingFactor = rawRms > smoothedRms ? 0.24 : 0.1;
        smoothedRms += (rawRms - smoothedRms) * smoothingFactor;

        // Normalized voice energy (0.0 -> 1.0) derived strictly from measured RMS
        const energy = Math.min(1, smoothedRms * 5.2);
        const accent = isClippingRef.current ? PALETTE.danger : PALETTE.copper;

        // Subtle reactive copper ambient glow
        const glowRadius = innerRadius + 24 + energy * 40;
        const glow = ctx.createRadialGradient(cx, cy, innerRadius * 0.65, cx, cy, glowRadius);
        glow.addColorStop(0, hexToRgba(accent, 0.12 + energy * 0.2));
        glow.addColorStop(0.65, hexToRgba(accent, 0.05 + energy * 0.08));
        glow.addColorStop(1, hexToRgba(accent, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        // 3 concentric organic circular sound-wave layers modulated by real time-domain samples
        const layerSpecs = [
          { baseOffset: 14, gain: 22, alpha: 0.65, width: 1.8, phaseStep: 1 },
          { baseOffset: 28, gain: 32, alpha: 0.36, width: 1.4, phaseStep: 2 },
          { baseOffset: 42, gain: 40, alpha: 0.2, width: 1.1, phaseStep: 3 },
        ];

        const samplePoints = 96;
        const stride = Math.max(1, Math.floor(timeData.length / samplePoints));

        for (const layer of layerSpecs) {
          ctx.beginPath();
          for (let p = 0; p <= samplePoints; p++) {
            const idx = ((p * stride + layer.phaseStep * 11) % timeData.length);
            const normalizedSample = (timeData[idx] - 128) / 128;
            const angle = (p / samplePoints) * Math.PI * 2;
            const waveDisplacement = reducedMotion
              ? energy * layer.gain * 0.35
              : normalizedSample * layer.gain * (0.4 + energy * 0.9) + energy * (layer.baseOffset * 0.28);
            const radius = Math.min(
              maxRadius,
              Math.max(innerRadius + 4, innerRadius + layer.baseOffset + waveDisplacement)
            );
            const x = cx + Math.cos(angle) * radius;
            const y = cy + Math.sin(angle) * radius;
            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = hexToRgba(accent, layer.alpha);
          ctx.lineWidth = layer.width;
          ctx.stroke();
        }

        // 56 radial copper frequency bars driven directly by AnalyserNode frequency bins (voice band)
        const voiceBinsMax = Math.min(freqData.length - 1, Math.floor(freqData.length * 0.45));
        const barBaseRadius = innerRadius + 6;
        const maxBarLen = compact ? 30 : 38;

        ctx.lineCap = 'round';
        for (let b = 0; b < barCount; b++) {
          const binIndex = Math.max(1, Math.floor((b / barCount) * voiceBinsMax));
          const rawNorm = freqData[binIndex] / 255;
          // Smooth each bar without fabricating floor jitter
          smoothedBars[b] += (rawNorm - smoothedBars[b]) * (rawNorm > smoothedBars[b] ? 0.35 : 0.15);
          const barLen = Math.max(2, smoothedBars[b] * maxBarLen);

          const angle = (b / barCount) * Math.PI * 2 - Math.PI / 2;
          const x1 = cx + Math.cos(angle) * barBaseRadius;
          const y1 = cy + Math.sin(angle) * barBaseRadius;
          const x2 = cx + Math.cos(angle) * (barBaseRadius + barLen);
          const y2 = cy + Math.sin(angle) * (barBaseRadius + barLen);

          ctx.strokeStyle = hexToRgba(accent, 0.28 + smoothedBars[b] * 0.68);
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }

        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      // ============================================================
      // STATE 1: IDLE (Calm decorative breathing, mic inactive)
      // ============================================================
      if (orbState === 'idle') {
        const breath = reducedMotion ? 0 : Math.sin(elapsedSec * 1.4) * 3.5;
        drawStaticBackdropRings(PALETTE.copper, 0.85);

        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.42);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 10 + breath, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.18);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 24 + breath * 1.4, 0, Math.PI * 2);
        ctx.stroke();

        if (!reducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 2: REQUESTING PERMISSION (Gentle circular progress arc)
      // ============================================================
      if (orbState === 'requesting_permission') {
        drawStaticBackdropRings(PALETTE.copper, 0.8);
        const startA = reducedMotion ? -Math.PI / 2 : elapsedSec * 2.1 - Math.PI / 2;
        const arcRadius = innerRadius + 16;

        ctx.strokeStyle = hexToRgba(PALETTE.border, 0.85);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, arcRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = PALETTE.copper;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, arcRadius, startA, startA + Math.PI * 0.72);
        ctx.stroke();

        if (!reducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 5: PROCESSING (Smooth rotating copper precision rings)
      // Distinct from live mic waveforms so users know mic is inactive
      // ============================================================
      if (orbState === 'processing') {
        drawStaticBackdropRings(PALETTE.copper, 0.9);
        const rot = reducedMotion ? 0 : elapsedSec * 1.35;

        // Outer segmented arc rotating clockwise
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.78);
        ctx.lineWidth = 2;
        ctx.setLineDash([20, 14]);
        ctx.beginPath();
        ctx.arc(0, 0, innerRadius + 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Inner segmented arc rotating counter-clockwise
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-rot * 0.75);
        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.42);
        ctx.lineWidth = 1.5;
        ctx.setLineDash([10, 16]);
        ctx.beginPath();
        ctx.arc(0, 0, innerRadius + 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        if (!reducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 6: AI SPEAKING (Sage-green decorative speaking waves)
      // Explicitly decorative — SpeechSynthesis exposes no PCM stream
      // ============================================================
      if (orbState === 'speaking') {
        drawStaticBackdropRings(PALETTE.success, 1.0);
        const waveCount = 3;
        for (let w = 0; w < waveCount; w++) {
          const cycle = reducedMotion ? (w + 1) / (waveCount + 1) : ((elapsedSec * 0.55 + w / waveCount) % 1);
          const r = innerRadius + 8 + cycle * (maxRadius - innerRadius - 10);
          const alpha = (1 - cycle) * 0.6;
          ctx.strokeStyle = hexToRgba(PALETTE.success, alpha);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!reducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 7: AWAITING CONFIRMATION (Calm rhythmic copper pulse)
      // ============================================================
      if (orbState === 'awaiting_confirmation') {
        const pulse = reducedMotion ? 0.5 : (Math.sin(elapsedSec * 2.2) + 1) / 2;
        drawStaticBackdropRings(PALETTE.copper, 0.95);

        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.35 + pulse * 0.45);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 12 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.16 + pulse * 0.2);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 28 + pulse * 6, 0, Math.PI * 2);
        ctx.stroke();

        if (!reducedMotion) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 8: SUCCESS (Smooth sage-green confirmation ring)
      // ============================================================
      if (orbState === 'success') {
        drawStaticBackdropRings(PALETTE.success, 1.05);
        const settle = reducedMotion ? 1 : Math.min(1, elapsedSec * 1.8);
        const ringR = innerRadius + 14 + settle * 8;

        ctx.strokeStyle = hexToRgba(PALETTE.success, 0.85);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = hexToRgba(PALETTE.success, 0.28);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR + 14, 0, Math.PI * 2);
        ctx.stroke();

        if (!reducedMotion && settle < 1) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }

      // ============================================================
      // STATE 9: ERROR OR CLARIFICATION (Restrained amber or red)
      // ============================================================
      if (orbState === 'error_or_clarification') {
        const tone = errorSeverity === 'error' ? PALETTE.danger : PALETTE.warning;
        drawStaticBackdropRings(tone, 0.9);
        ctx.strokeStyle = hexToRgba(tone, 0.72);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 14, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }

      // ============================================================
      // WISPR FLOW DICTATION-READY STATE (Calm static geometry, no mic)
      // ============================================================
      if (orbState === 'wispr_ready') {
        drawStaticBackdropRings(PALETTE.copper, 0.75);
        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.55);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [analyser, compact, errorSeverity, orbState, reducedMotion]);

  const isListening = orbState === 'listening' || orbState === 'silence_detected';
  const headline = customHeadline || DEFAULT_HEADLINES[orbState];

  const orbButtonBorderClass = (() => {
    if (isListening) return isClipping ? 'border-[#EF7777] bg-[#2C3630]' : 'border-[#DCA46B] bg-[#2C3630]';
    if (orbState === 'speaking' || orbState === 'success') return 'border-[#79C6A3] bg-[#232B28]';
    if (orbState === 'error_or_clarification') {
      return errorSeverity === 'error'
        ? 'border-[#EF7777] bg-[#232B28]'
        : 'border-[#E8B96E] bg-[#232B28]';
    }
    if (orbState === 'processing' || orbState === 'requesting_permission' || orbState === 'awaiting_confirmation') {
      return 'border-[#DCA46B]/85 bg-[#232B28]';
    }
    if (orbState === 'wispr_ready') {
      return 'border-[#DCA46B]/60 bg-[#1B2220]';
    }
    return 'border-[#35413A] hover:border-[#DCA46B] bg-[#232B28]';
  })();

  const orbActionLabel = (() => {
    if (isListening) return 'Stop recording and process speech';
    if (orbState === 'speaking') return 'Stop spoken playback';
    if (orbState === 'wispr_ready') return 'Focus Wispr Flow dictation input';
    if (orbState === 'processing') return 'Processing speech';
    if (orbState === 'requesting_permission') return 'Connecting to microphone';
    return 'Start voice capture';
  })();

  const handleOrbClick = () => {
    if (orbState === 'speaking' && onStopSpeaking) {
      onStopSpeaking();
      return;
    }
    if (orbState === 'processing' || orbState === 'requesting_permission') {
      return;
    }
    onPrimaryAction();
  };

  return (
    <div className="flex flex-col items-center text-center select-none w-full">
      {/* Visible Recording Indicator Strip when microphone is actively capturing */}
      <div className="min-h-[24px] mb-1 flex items-center justify-center gap-2 text-xs font-mono-tech tabular-nums">
        {isListening ? (
          <span className="inline-flex items-center gap-2 text-[#DCA46B]">
            <span
              className="w-2 h-2 rounded-full bg-[#EF7777]"
              aria-hidden="true"
            />
            <span>MIC ACTIVE</span>
            <span aria-hidden="true" className="text-[#35413A]">|</span>
            <span className="text-[#F5F2EA]">{formatDuration(durationMs)}</span>
          </span>
        ) : orbState === 'speaking' ? (
          <span className="text-[#79C6A3]">AUDIO PLAYBACK · MIC SUSPENDED</span>
        ) : orbState === 'processing' ? (
          <span className="text-[#DCA46B]">ANALYZING · MIC INACTIVE</span>
        ) : orbState === 'wispr_ready' ? (
          <span className="text-[#A5B2AA]">WISPR FLOW DICTATION · BROWSER MIC OFF</span>
        ) : orbState === 'success' ? (
          <span className="text-[#79C6A3]">COMPLETED · MIC INACTIVE</span>
        ) : (
          <span className="text-[#A5B2AA]">MICROPHONE STANDBY</span>
        )}
      </div>

      {/* Signature Living Voice Orb Canvas + Centered Interactive Trigger */}
      <div
        className={`relative flex items-center justify-center ${
          compact ? 'w-[216px] h-[216px]' : 'w-[256px] h-[256px]'
        } max-w-full`}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={handleOrbClick}
          disabled={orbState === 'requesting_permission' || orbState === 'processing'}
          aria-label={orbActionLabel}
          className={`relative z-10 flex flex-col items-center justify-center rounded-full border-2 transition-colors cursor-pointer disabled:cursor-wait shadow-[0_0_24px_rgba(21,26,25,0.65)] ${
            compact ? 'w-[88px] h-[88px]' : 'w-[104px] h-[104px]'
          } ${orbButtonBorderClass}`}
        >
          {isListening ? (
            <>
              <Square className="w-6 h-6 text-[#DCA46B] fill-[#DCA46B]" />
              <span className="mt-1 text-[11px] font-medium text-[#F5F2EA]">Stop</span>
            </>
          ) : orbState === 'speaking' ? (
            <>
              <Volume2 className="w-7 h-7 text-[#79C6A3]" />
              <span className="mt-1 text-[11px] font-medium text-[#79C6A3]">Mute</span>
            </>
          ) : orbState === 'success' ? (
            <Check className="w-9 h-9 text-[#79C6A3]" strokeWidth={2.5} />
          ) : orbState === 'error_or_clarification' ? (
            <AlertTriangle
              className={`w-7 h-7 ${
                errorSeverity === 'error' ? 'text-[#EF7777]' : 'text-[#E8B96E]'
              }`}
            />
          ) : orbState === 'wispr_ready' ? (
            <>
              <Keyboard className="w-7 h-7 text-[#DCA46B]" />
              <span className="mt-1 text-[10px] font-medium text-[#A5B2AA]">Dictate</span>
            </>
          ) : (
            <>
              <Mic
                className={`w-8 h-8 ${
                  orbState === 'processing' || orbState === 'requesting_permission'
                    ? 'text-[#DCA46B]/80'
                    : 'text-[#DCA46B]'
                }`}
              />
              {orbState === 'awaiting_confirmation' && (
                <span className="mt-0.5 text-[10px] font-medium text-[#DCA46B]">Confirm</span>
              )}
            </>
          )}
        </button>
      </div>

      {/* Primary State Text */}
      <div className="mt-1 space-y-1.5 max-w-md px-2">
        <p
          className={`text-base sm:text-lg font-semibold tracking-tight ${
            orbState === 'speaking' || orbState === 'success'
              ? 'text-[#79C6A3]'
              : orbState === 'error_or_clarification'
                ? errorSeverity === 'error'
                  ? 'text-[#EF7777]'
                  : 'text-[#E8B96E]'
                : 'text-[#F5F2EA]'
          }`}
        >
          {headline}
        </p>

        {/* Live Transcript Display when supported */}
        {isListening && liveTranscript && (
          <p className="text-sm text-[#DCA46B] leading-snug break-words">
            &ldquo;{liveTranscript}&rdquo;
          </p>
        )}

        {/* Secondary Contextual Prompt */}
        {secondaryPrompt && (
          <p className="text-xs text-[#A5B2AA] leading-relaxed">
            {secondaryPrompt}
          </p>
        )}

        {/* Honest disclosure during AI speaking */}
        {orbState === 'speaking' && (
          <p className="text-[11px] text-[#A5B2AA]/80">
            Decorative speaking indicator — browser speech synthesis does not expose live playback audio samples.
          </p>
        )}

        {/* Restrained Retry & Fallback Controls on Error/Clarification */}
        {orbState === 'error_or_clarification' && (onRetry || onFallbackAction) && (
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            )}
            {onFallbackAction && (
              <button
                type="button"
                onClick={onFallbackAction}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#35413A] bg-[#19201E] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] cursor-pointer"
              >
                {fallbackActionLabel || 'Use Wispr Flow / Manual Input'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
