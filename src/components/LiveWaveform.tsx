import React, { useEffect, useRef } from 'react';
import { AudioMetricsSnapshot } from '../shared/types';

interface LiveWaveformProps {
  analyser: AnalyserNode | null;
  isRecording: boolean;
  metrics: AudioMetricsSnapshot;
}

/**
 * Genuine time-domain waveform canvas driven solely by Web Audio API AnalyserNode.
 * When idle (no microphone stream), draws a flat horizontal reference baseline — never fabricated noise.
 */
export const LiveWaveform: React.FC<LiveWaveformProps> = ({ analyser, isRecording, metrics }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isClippingRef = useRef<boolean>(metrics.isClipping);
  isClippingRef.current = metrics.isClipping;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;

    const drawBaseline = () => {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#1B2220';
      ctx.fillRect(0, 0, width, height);

      // Center reference line
      ctx.strokeStyle = '#35413A';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
    };

    if (!isRecording || !analyser) {
      drawBaseline();
      return;
    }

    const bufferLength = analyser.fftSize;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      const { width, height } = canvas;
      analyser.getByteTimeDomainData(dataArray);

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#1B2220';
      ctx.fillRect(0, 0, width, height);

      // Subtle reference axis
      ctx.strokeStyle = '#35413A';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      // Genuine microphone time-domain trace
      ctx.lineWidth = 2;
      ctx.strokeStyle = isClippingRef.current ? '#EF7777' : '#DCA46B';
      ctx.beginPath();

      const sliceWidth = width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [analyser, isRecording]);

  return (
    <div className="w-full">
      <div className="rounded-lg border border-[#35413A] overflow-hidden bg-[#1B2220]">
        <canvas
          ref={canvasRef}
          width={640}
          height={72}
          className="w-full h-[72px] block"
          aria-label="Live microphone audio waveform"
        />
      </div>

      {/* Real measured audio telemetry without fake dB/percentage claims */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A5B2AA] font-mono-tech tabular-nums">
        <div className="flex items-center gap-2">
          <span>RMS {isRecording ? metrics.rms.toFixed(3) : '0.000'}</span>
          <span aria-hidden="true" className="text-[#35413A]">·</span>
          <span>Peak {isRecording ? metrics.peak.toFixed(3) : '0.000'}</span>
        </div>
        <div>
          {!isRecording ? (
            <span>Microphone idle</span>
          ) : metrics.isClipping ? (
            <span className="text-[#EF7777]">Clipping detected</span>
          ) : metrics.speechActivityDetected ? (
            <span className="text-[#79C6A3]">Speech activity detected</span>
          ) : metrics.isSilent ? (
            <span className="text-[#E8B96E]">Low / silent input</span>
          ) : (
            <span>Monitoring ambient input</span>
          )}
        </div>
      </div>

      {isRecording && metrics.qualityWarning && (
        <p className="mt-2 text-xs text-[#E8B96E]">{metrics.qualityWarning}</p>
      )}
    </div>
  );
};
