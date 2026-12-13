import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Hand,
  Mic,
  RefreshCw,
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
  interruptionLatencyMs?: number | null;
  onPrimaryAction: () => void;
  onInterrupt?: () => void;
  onRetry?: () => void;
  onFallbackAction?: () => void;
  fallbackActionLabel?: string;
  compact?: boolean;
  minimal?: boolean;
}

const DEFAULT_HEADLINES: Record<LivingVoiceOrbState, string> = {
  idle: 'Ready',
  connecting: 'Connecting',
  requesting_permission: 'Allow microphone access',
  listening: 'Listening',
  silence_detected: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking — tap to interrupt',
  interrupted: 'Interrupted',
  reconnecting: 'Reconnecting',
  awaiting_confirmation: 'Ready to confirm',
  success: 'Verified',
  error_or_clarification: 'Error',
};

const PALETTE = {
  bg: '#101715',
  surface: '#1B2520',
  surfaceElevated: '#212E28',
  copper: '#DFA76E',
  ivory: '#F4F2ED',
  sage: '#A9B8B0',
  border: '#34443B',
  success: '#6BC69A',
  warning: '#E9B66C',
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
 * Living Voice Orb — audio-reactive Gemini Live interface for ShiftShield AI.
 * Driven by real Web Audio API AnalyserNode data (16kHz mic input or 24kHz Gemini Live PCM playback).
 * Never fabricates audio activity when disconnected or silent.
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
  interruptionLatencyMs,
  onPrimaryAction,
  onInterrupt,
  onRetry,
  onFallbackAction,
  fallbackActionLabel,
  compact = false,
  minimal = false,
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

    const cssSize = compact ? 210 : 248;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = cssSize * dpr;
    canvas.height = cssSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const innerRadius = compact ? 42 : 50;
    const maxRadius = cssSize / 2 - 8;

    const isLiveAudioState =
      (orbState === 'listening' || orbState === 'silence_detected' || orbState === 'speaking') &&
      analyser !== null;

    const timeData = isLiveAudioState ? new Uint8Array(analyser.fftSize) : null;
    const freqData = isLiveAudioState ? new Uint8Array(analyser.frequencyBinCount) : null;

    const barCount = 56;
    const smoothedBars = new Float32Array(barCount);
    let smoothedRms = 0;
    let rafId: number | null = null;
    const startTime = performance.now();

    const drawStaticBackdropRings = (accentHex: string, opacityBoost = 1) => {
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

      if (isLiveAudioState && analyser && timeData && freqData) {
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const sample = (timeData[i] - 128) / 128;
          sumSq += sample * sample;
        }
        const rawRms = Math.sqrt(sumSq / timeData.length);
        const smoothingFactor = rawRms > smoothedRms ? 0.24 : 0.1;
        smoothedRms += (rawRms - smoothedRms) * smoothingFactor;

        const energy = Math.min(1, smoothedRms * 5.2);
        const accent =
          orbState === 'speaking'
            ? PALETTE.success
            : isClippingRef.current
              ? PALETTE.danger
              : PALETTE.copper;

        const glowRadius = innerRadius + 24 + energy * 40;
        const glow = ctx.createRadialGradient(cx, cy, innerRadius * 0.65, cx, cy, glowRadius);
        glow.addColorStop(0, hexToRgba(accent, 0.12 + energy * 0.2));
        glow.addColorStop(0.65, hexToRgba(accent, 0.05 + energy * 0.08));
        glow.addColorStop(1, hexToRgba(accent, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
        ctx.fill();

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
            const idx = (p * stride + layer.phaseStep * 11) % timeData.length;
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

        const voiceBinsMax = Math.min(freqData.length - 1, Math.floor(freqData.length * 0.45));
        const barBaseRadius = innerRadius + 6;
        const maxBarLen = compact ? 28 : 36;

        ctx.lineCap = 'round';
        for (let b = 0; b < barCount; b++) {
          const binIndex = Math.max(1, Math.floor((b / barCount) * voiceBinsMax));
          const rawNorm = freqData[binIndex] / 255;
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

      if (orbState === 'idle') {
        const breath = reducedMotion ? 0 : Math.sin(elapsedSec * 1.4) * 3.5;
        drawStaticBackdropRings(PALETTE.copper, 0.85);
        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.42);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 10 + breath, 0, Math.PI * 2);
        ctx.stroke();
        if (!reducedMotion) rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (orbState === 'connecting' || orbState === 'requesting_permission' || orbState === 'reconnecting') {
        const accent = orbState === 'reconnecting' ? PALETTE.warning : PALETTE.copper;
        drawStaticBackdropRings(accent, 0.85);
        const startA = reducedMotion ? -Math.PI / 2 : elapsedSec * 2.2 - Math.PI / 2;
        const arcRadius = innerRadius + 16;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, arcRadius, startA, startA + Math.PI * 0.72);
        ctx.stroke();
        if (!reducedMotion) rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (orbState === 'processing') {
        drawStaticBackdropRings(PALETTE.copper, 0.9);
        const rot = reducedMotion ? 0 : elapsedSec * 1.35;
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
        if (!reducedMotion) rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (orbState === 'speaking') {
        drawStaticBackdropRings(PALETTE.success, 1.0);
        for (let w = 0; w < 3; w++) {
          const cycle = reducedMotion ? (w + 1) / 4 : (elapsedSec * 0.55 + w / 3) % 1;
          const r = innerRadius + 8 + cycle * (maxRadius - innerRadius - 10);
          ctx.strokeStyle = hexToRgba(PALETTE.success, (1 - cycle) * 0.6);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (!reducedMotion) rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (orbState === 'interrupted') {
        drawStaticBackdropRings(PALETTE.warning, 1.0);
        ctx.strokeStyle = hexToRgba(PALETTE.warning, 0.85);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 14, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }

      if (orbState === 'awaiting_confirmation') {
        const pulse = reducedMotion ? 0.5 : (Math.sin(elapsedSec * 2.2) + 1) / 2;
        drawStaticBackdropRings(PALETTE.copper, 0.95);
        ctx.strokeStyle = hexToRgba(PALETTE.copper, 0.35 + pulse * 0.45);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 12 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
        if (!reducedMotion) rafId = requestAnimationFrame(drawFrame);
        return;
      }

      if (orbState === 'success') {
        drawStaticBackdropRings(PALETTE.success, 1.05);
        ctx.strokeStyle = hexToRgba(PALETTE.success, 0.85);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, innerRadius + 20, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }

      const tone = errorSeverity === 'error' ? PALETTE.danger : PALETTE.warning;
      drawStaticBackdropRings(tone, 0.9);
      ctx.strokeStyle = hexToRgba(tone, 0.72);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, innerRadius + 14, 0, Math.PI * 2);
      ctx.stroke();
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [analyser, compact, errorSeverity, orbState, reducedMotion]);

  const isListening = orbState === 'listening' || orbState === 'silence_detected';
  const headline = customHeadline || DEFAULT_HEADLINES[orbState];

  const orbButtonBorderClass = (() => {
    if (isListening) return isClipping ? 'border-[#EF7777] bg-[#212E28]' : 'border-[#DFA76E] bg-[#212E28]';
    if (orbState === 'speaking' || orbState === 'success') return 'border-[#6BC69A] bg-[#1B2520]';
    if (orbState === 'interrupted' || orbState === 'reconnecting') return 'border-[#E9B66C] bg-[#1B2520]';
    if (orbState === 'error_or_clarification') {
      return errorSeverity === 'error' ? 'border-[#EF7777] bg-[#1B2520]' : 'border-[#E9B66C] bg-[#1B2520]';
    }
    if (orbState === 'processing' || orbState === 'connecting' || orbState === 'requesting_permission') {
      return 'border-[#DFA76E]/85 bg-[#1B2520]';
    }
    return 'border-[#34443B] hover:border-[#DFA76E] bg-[#1B2520]';
  })();

  const handleOrbClick = () => {
    if (orbState === 'speaking' && onInterrupt) {
      onInterrupt();
      return;
    }
    if (orbState === 'connecting' || orbState === 'requesting_permission') {
      return;
    }
    onPrimaryAction();
  };

  return (
    <div className="flex flex-col items-center text-center select-none w-full">
      {!minimal && (
        <div className="min-h-[22px] mb-1 flex items-center justify-center gap-2 text-xs tabular-nums">
          {isListening ? (
            <span className="inline-flex items-center gap-2 text-[#DFA76E]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#EF7777]" aria-hidden="true" />
              <span>Listening</span>
              <span aria-hidden="true" className="text-[#34443B]">·</span>
              <span className="font-mono-tech text-[#F4F2ED]">{formatDuration(durationMs)}</span>
            </span>
          ) : orbState === 'speaking' ? (
            <span className="text-[#6BC69A]">Speaking · Tap orb to interrupt</span>
          ) : orbState === 'interrupted' ? (
            <span className="text-[#E9B66C]">
              Interrupted{interruptionLatencyMs !== null && interruptionLatencyMs !== undefined ? ` · ${interruptionLatencyMs} ms` : ''}
            </span>
          ) : orbState === 'processing' ? (
            <span className="text-[#DFA76E]">Processing</span>
          ) : orbState === 'connecting' || orbState === 'reconnecting' ? (
            <span className="text-[#E9B66C]">{orbState === 'connecting' ? 'Connecting' : 'Reconnecting'}</span>
          ) : orbState === 'error_or_clarification' ? (
            <span className={errorSeverity === 'error' ? 'text-[#EF7777]' : 'text-[#E9B66C]'}>
              {errorSeverity === 'error' ? 'Connection issue' : 'Attention required'}
            </span>
          ) : orbState === 'success' ? (
            <span className="text-[#6BC69A]">Verified</span>
          ) : (
            <span className="text-[#A9B8B0]">Ready</span>
          )}
        </div>
      )}

      <div
        className={`relative flex items-center justify-center ${
          compact ? 'w-[200px] h-[200px]' : 'w-[236px] h-[236px]'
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
          disabled={orbState === 'connecting' || orbState === 'requesting_permission'}
          aria-label={
            orbState === 'speaking'
              ? 'Interrupt assistant playback'
              : isListening
                ? 'Stop voice session'
                : 'Start voice handover'
          }
          className={`relative z-10 flex flex-col items-center justify-center rounded-full border transition-colors cursor-pointer disabled:cursor-wait ${
            compact ? 'w-[82px] h-[82px]' : 'w-[96px] h-[96px]'
          } ${orbButtonBorderClass}`}
        >
          {isListening ? (
            <>
              <Square className="w-5 h-5 text-[#DFA76E] fill-[#DFA76E]" />
              <span className="mt-1 text-[11px] font-medium text-[#F4F2ED]">Stop</span>
            </>
          ) : orbState === 'speaking' ? (
            <>
              <Volume2 className="w-6 h-6 text-[#6BC69A]" />
              <span className="mt-1 text-[11px] font-medium text-[#6BC69A]">Interrupt</span>
            </>
          ) : orbState === 'interrupted' ? (
            <>
              <Hand className="w-6 h-6 text-[#E9B66C]" />
              <span className="mt-1 text-[10px] font-medium text-[#E9B66C]">Paused</span>
            </>
          ) : orbState === 'reconnecting' ? (
            <RefreshCw className="w-6 h-6 text-[#E9B66C] animate-spin" />
          ) : orbState === 'success' ? (
            <Check className="w-8 h-8 text-[#6BC69A]" strokeWidth={2.25} />
          ) : orbState === 'error_or_clarification' ? (
            <AlertTriangle
              className={`w-6 h-6 ${errorSeverity === 'error' ? 'text-[#EF7777]' : 'text-[#E9B66C]'}`}
            />
          ) : (
            <Mic className="w-7 h-7 text-[#DFA76E]" />
          )}
        </button>
      </div>

      {!minimal && (
        <div className="mt-1 space-y-1 max-w-md px-2">
          <p
            className={`text-sm font-medium tracking-tight ${
              orbState === 'speaking' || orbState === 'success'
                ? 'text-[#6BC69A]'
                : orbState === 'interrupted' || orbState === 'reconnecting'
                  ? 'text-[#E9B66C]'
                  : orbState === 'error_or_clarification'
                    ? errorSeverity === 'error'
                      ? 'text-[#EF7777]'
                      : 'text-[#E9B66C]'
                    : 'text-[#F4F2ED]'
            }`}
          >
            {headline}
          </p>

          {liveTranscript && (isListening || orbState === 'processing') && (
            <p className="text-xs text-[#DFA76E] leading-snug break-words">&ldquo;{liveTranscript}&rdquo;</p>
          )}

          {secondaryPrompt && <p className="text-xs text-[#A9B8B0] leading-relaxed">{secondaryPrompt}</p>}

          {orbState === 'error_or_clarification' && (onRetry || onFallbackAction) && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#DFA76E] hover:bg-[#E7B683] text-[#101715] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Try again</span>
                </button>
              )}
              {onFallbackAction && (
                <button
                  type="button"
                  onClick={onFallbackAction}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#34443B] bg-[#1B2520] text-xs font-medium text-[#F4F2ED] hover:border-[#DFA76E] cursor-pointer"
                >
                  {fallbackActionLabel || 'Type instead'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
