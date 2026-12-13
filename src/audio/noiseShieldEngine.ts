import { NoiseShieldSettings } from '../shared/types';

export interface MicrophoneDiagnosticsSnapshot {
  supportedConstraints: {
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
  };
  appliedConstraints: {
    echoCancellation: boolean | null;
    noiseSuppression: boolean | null;
    autoGainControl: boolean | null;
    sampleRate: number | null;
  };
  deviceLabel: string;
  rmsLevel: number;
  peakLevel: number;
  clippingDetected: boolean;
  active: boolean;
  error: string | null;
}

/**
 * Simplified NoiseShield Microphone Diagnostics Engine (Settings View).
 * Provides real browser getUserMedia constraint verification (echo cancellation,
 * noise suppression, auto gain control) and live RMS/clipping metering.
 * No synthetic dB noise-reduction claims are made.
 */
export class NoiseShieldDiagnostics {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private timeData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));

  public getSupportedConstraints(): MicrophoneDiagnosticsSnapshot['supportedConstraints'] {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getSupportedConstraints) {
      return { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    }
    const supported = navigator.mediaDevices.getSupportedConstraints();
    return {
      echoCancellation: Boolean(supported.echoCancellation),
      noiseSuppression: Boolean(supported.noiseSuppression),
      autoGainControl: Boolean(supported.autoGainControl),
    };
  }

  public async startTest(
    settings: NoiseShieldSettings,
    onUpdate: (snapshot: MicrophoneDiagnosticsSnapshot) => void
  ): Promise<void> {
    this.stopTest();
    const supportedConstraints = this.getSupportedConstraints();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onUpdate({
        supportedConstraints,
        appliedConstraints: {
          echoCancellation: null,
          noiseSuppression: null,
          autoGainControl: null,
          sampleRate: null,
        },
        deviceLabel: 'Unavailable',
        rmsLevel: 0,
        peakLevel: 0,
        clippingDetected: false,
        active: false,
        error: 'Microphone API (navigator.mediaDevices.getUserMedia) is not supported in this browser.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: settings.echoCancellation,
          noiseSuppression: settings.noiseSuppression,
          autoGainControl: settings.autoGainControl,
        },
        video: false,
      });
      this.stream = stream;

      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      this.analyser = analyser;

      const track = stream.getAudioTracks()[0];
      const applied = track?.getSettings ? track.getSettings() : {};
      const appliedConstraints = {
        echoCancellation: typeof applied.echoCancellation === 'boolean' ? applied.echoCancellation : null,
        noiseSuppression: typeof applied.noiseSuppression === 'boolean' ? applied.noiseSuppression : null,
        autoGainControl: typeof applied.autoGainControl === 'boolean' ? applied.autoGainControl : null,
        sampleRate: typeof applied.sampleRate === 'number' ? applied.sampleRate : ctx.sampleRate,
      };
      const deviceLabel = track?.label || 'Default System Microphone';

      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getFloatTimeDomainData(this.timeData);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < this.timeData.length; i++) {
          const v = Math.abs(this.timeData[i]);
          sumSq += v * v;
          if (v > peak) peak = v;
        }
        const rms = Math.sqrt(sumSq / this.timeData.length);
        onUpdate({
          supportedConstraints,
          appliedConstraints,
          deviceLabel,
          rmsLevel: Number(rms.toFixed(4)),
          peakLevel: Number(peak.toFixed(4)),
          clippingDetected: peak >= 0.96,
          active: true,
          error: null,
        });
        this.rafId = requestAnimationFrame(tick);
      };

      this.rafId = requestAnimationFrame(tick);
    } catch (err) {
      onUpdate({
        supportedConstraints,
        appliedConstraints: {
          echoCancellation: null,
          noiseSuppression: null,
          autoGainControl: null,
          sampleRate: null,
        },
        deviceLabel: 'Permission denied or unavailable',
        rmsLevel: 0,
        peakLevel: 0,
        clippingDetected: false,
        active: false,
        error: err instanceof Error ? err.message : 'Unable to access microphone.',
      });
    }
  }

  public stopTest(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.analyser = null;
  }
}
