import { AppliedAudioConstraints, AudioMetricsSnapshot, NoiseShieldSettings } from '../shared/types';

export interface CapturedAudioResult {
  rawBlob: Blob | null;
  processedBlob: Blob | null;
  rawUrl: string | null;
  processedUrl: string | null;
  durationMs: number;
  maxPeak: number;
  averageRms: number;
  clippingFrames: number;
  speechFrames: number;
  totalFrames: number;
  appliedConstraints: AppliedAudioConstraints;
  mimeType: string;
}

/**
 * NoiseShield Engine — practical prototype audio-processing module built on
 * browser MediaDevices constraints and Web Audio API DSP filtering.
 *
 * Honesty boundary:
 * - Applies browser-native noiseSuppression, echoCancellation, autoGainControl when supported.
 * - Optional Web Audio DSP chain applies an 85Hz high-pass rumble filter, a 3.8kHz voice-band
 *   low-pass filter, and a gentle DynamicsCompressorNode.
 * - Explicitly NOT labeled as AI neural noise cancellation or speaker isolation.
 */
export class NoiseShieldEngine {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rawRecorder: MediaRecorder | null = null;
  private processedRecorder: MediaRecorder | null = null;
  private rawChunks: BlobPart[] = [];
  private processedChunks: BlobPart[] = [];
  private startedAt = 0;
  private mimeType = 'audio/webm';

  // Cumulative real measurements for the active capture session
  private totalFrames = 0;
  private clippingFrames = 0;
  private speechFrames = 0;
  private rmsSum = 0;
  private maxPeak = 0;
  private appliedConstraints: AppliedAudioConstraints = { supported: {}, applied: null };

  public static isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  public static getSupportedConstraints(): Record<string, boolean> {
    if (!NoiseShieldEngine.isSupported() || typeof navigator.mediaDevices.getSupportedConstraints !== 'function') {
      return {};
    }
    const c = navigator.mediaDevices.getSupportedConstraints();
    return {
      noiseSuppression: Boolean(c.noiseSuppression),
      echoCancellation: Boolean(c.echoCancellation),
      autoGainControl: Boolean(c.autoGainControl),
      sampleRate: Boolean(c.sampleRate),
      channelCount: Boolean(c.channelCount),
    };
  }

  public async start(settings: NoiseShieldSettings): Promise<{
    analyser: AnalyserNode;
    appliedConstraints: AppliedAudioConstraints;
  }> {
    this.cleanup();

    if (!NoiseShieldEngine.isSupported()) {
      throw new Error('Browser does not support microphone capture (navigator.mediaDevices.getUserMedia unavailable).');
    }

    const supported = NoiseShieldEngine.getSupportedConstraints();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        noiseSuppression: settings.noiseSuppression,
        echoCancellation: settings.echoCancellation,
        autoGainControl: settings.autoGainControl,
      },
      video: false,
    });

    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    const trackSettings = track && typeof track.getSettings === 'function' ? track.getSettings() : {};

    this.appliedConstraints = {
      supported,
      applied: {
        noiseSuppression: typeof trackSettings.noiseSuppression === 'boolean' ? trackSettings.noiseSuppression : undefined,
        echoCancellation: typeof trackSettings.echoCancellation === 'boolean' ? trackSettings.echoCancellation : undefined,
        autoGainControl: typeof trackSettings.autoGainControl === 'boolean' ? trackSettings.autoGainControl : undefined,
        sampleRate: typeof trackSettings.sampleRate === 'number' ? trackSettings.sampleRate : undefined,
        channelCount: typeof trackSettings.channelCount === 'number' ? trackSettings.channelCount : undefined,
        deviceId: trackSettings.deviceId ? `${trackSettings.deviceId.slice(0, 8)}...` : undefined,
        label: track?.label || 'Default Microphone',
      },
    };

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.audioContext = ctx;

    const sourceNode = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.72;
    this.analyser = analyser;

    // Destination node to record DSP-processed audio genuinely
    const processedDestination = ctx.createMediaStreamDestination();

    if (settings.dspVoiceBandFilter) {
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 85;
      highPass.Q.value = 0.7;

      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 3800;
      lowPass.Q.value = 0.7;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      sourceNode.connect(highPass);
      highPass.connect(lowPass);
      lowPass.connect(compressor);
      compressor.connect(analyser);
      compressor.connect(processedDestination);
    } else {
      sourceNode.connect(analyser);
      sourceNode.connect(processedDestination);
    }

    this.totalFrames = 0;
    this.clippingFrames = 0;
    this.speechFrames = 0;
    this.rmsSum = 0;
    this.maxPeak = 0;
    this.rawChunks = [];
    this.processedChunks = [];
    this.startedAt = Date.now();

    if (typeof MediaRecorder !== 'undefined') {
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      this.mimeType = preferredMime ?? 'audio/webm';

      try {
        this.rawRecorder = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : undefined);
        this.rawRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.rawChunks.push(ev.data);
        };
        this.rawRecorder.start(200);
      } catch {
        this.rawRecorder = null;
      }

      try {
        this.processedRecorder = new MediaRecorder(
          processedDestination.stream,
          preferredMime ? { mimeType: preferredMime } : undefined
        );
        this.processedRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.processedChunks.push(ev.data);
        };
        this.processedRecorder.start(200);
      } catch {
        this.processedRecorder = null;
      }
    }

    return { analyser, appliedConstraints: this.appliedConstraints };
  }

  public sampleMetrics(): AudioMetricsSnapshot {
    if (!this.analyser) {
      return {
        rms: 0,
        peak: 0,
        isClipping: false,
        isSilent: true,
        speechActivityDetected: false,
        qualityWarning: null,
      };
    }

    const bufferLength = this.analyser.fftSize;
    const data = new Float32Array(bufferLength);
    this.analyser.getFloatTimeDomainData(data);

    let sumSquares = 0;
    let peak = 0;
    for (let i = 0; i < bufferLength; i++) {
      const val = Math.abs(data[i]);
      if (val > peak) peak = val;
      sumSquares += data[i] * data[i];
    }

    const rms = Math.sqrt(sumSquares / bufferLength);
    const isClipping = peak >= 0.96;
    const isSilent = rms < 0.012;
    const speechActivityDetected = rms >= 0.028 && rms < 0.9;

    this.totalFrames += 1;
    this.rmsSum += rms;
    if (peak > this.maxPeak) this.maxPeak = peak;
    if (isClipping) this.clippingFrames += 1;
    if (speechActivityDetected) this.speechFrames += 1;

    let qualityWarning: string | null = null;
    if (isClipping) {
      qualityWarning = 'Input clipping detected. Hold the device slightly further from loud machinery or mouth.';
    } else if (this.totalFrames > 35 && this.speechFrames === 0) {
      qualityWarning = 'Very low audio level detected. Check microphone input or move closer when safe.';
    }

    return {
      rms: Number(rms.toFixed(4)),
      peak: Number(peak.toFixed(4)),
      isClipping,
      isSilent,
      speechActivityDetected,
      qualityWarning,
    };
  }

  public getWaveformTimeDomain(): Uint8Array | null {
    if (!this.analyser) return null;
    const arr = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(arr);
    return arr;
  }

  public async stop(): Promise<CapturedAudioResult> {
    const durationMs = this.startedAt ? Date.now() - this.startedAt : 0;

    const stopRecorder = (rec: MediaRecorder | null): Promise<void> =>
      new Promise((resolve) => {
        if (!rec || rec.state === 'inactive') {
          resolve();
          return;
        }
        rec.onstop = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });

    await Promise.all([stopRecorder(this.rawRecorder), stopRecorder(this.processedRecorder)]);

    const cleanMime = this.mimeType.split(';')[0] || 'audio/webm';
    const rawBlob = this.rawChunks.length > 0 ? new Blob(this.rawChunks, { type: cleanMime }) : null;
    const processedBlob =
      this.processedChunks.length > 0 ? new Blob(this.processedChunks, { type: cleanMime }) : null;

    const result: CapturedAudioResult = {
      rawBlob,
      processedBlob,
      rawUrl: rawBlob ? URL.createObjectURL(rawBlob) : null,
      processedUrl: processedBlob ? URL.createObjectURL(processedBlob) : null,
      durationMs,
      maxPeak: Number(this.maxPeak.toFixed(4)),
      averageRms: this.totalFrames > 0 ? Number((this.rmsSum / this.totalFrames).toFixed(4)) : 0,
      clippingFrames: this.clippingFrames,
      speechFrames: this.speechFrames,
      totalFrames: this.totalFrames,
      appliedConstraints: this.appliedConstraints,
      mimeType: cleanMime,
    };

    this.cleanup();
    return result;
  }

  public cancel(): void {
    this.cleanup();
  }

  public cleanup(): void {
    try {
      if (this.rawRecorder && this.rawRecorder.state !== 'inactive') {
        this.rawRecorder.stop();
      }
    } catch {
      // ignore stop errors on teardown
    }
    try {
      if (this.processedRecorder && this.processedRecorder.state !== 'inactive') {
        this.processedRecorder.stop();
      }
    } catch {
      // ignore stop errors on teardown
    }
    this.rawRecorder = null;
    this.processedRecorder = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }

    this.analyser = null;
    this.rawChunks = [];
    this.processedChunks = [];
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}
