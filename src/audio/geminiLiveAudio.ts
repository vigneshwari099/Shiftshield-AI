/**
 * Gemini Live Native Audio Engine & Barge-In Buffer Manager.
 *
 * - Captures microphone audio with echoCancellation, noiseSuppression, and autoGainControl.
 * - Downsamples browser PCM Float32 to 16kHz signed 16-bit PCM Base64 for Gemini Live input.
 * - Plays back raw 24kHz signed 16-bit PCM from Gemini Live with gapless nextStartTime scheduling.
 * - Implements genuine barge-in: immediately stops all active AudioBufferSourceNode instances,
 *   clears queued chunks, increments playbackEpoch to discard stale chunks, and measures
 *   exact interruption-to-playback-stop latency in milliseconds.
 */

export const GEMINI_INPUT_SAMPLE_RATE = 16000;
export const GEMINI_OUTPUT_SAMPLE_RATE = 24000;

export interface PlayableSourceNode {
  stop: (when?: number) => void;
  disconnect: () => void;
  onended: ((...args: never[]) => unknown) | null;
}

export interface AudioPlaybackMetrics {
  activeSourceCount: number;
  queuedChunkCount: number;
  playbackEpoch: number;
  lastStopLatencyMs: number | null;
  droppedStaleChunks: number;
}

/**
 * Downsamples arbitrary browser sample-rate Float32 PCM to 16kHz Int16 PCM Base64.
 */
export function downsampleFloat32To16kPcmBase64(input: Float32Array, inputSampleRate: number): string {
  const ratio = inputSampleRate / GEMINI_INPUT_SAMPLE_RATE;
  const targetLength = Math.max(1, Math.floor(input.length / ratio));
  const int16 = new Int16Array(targetLength);

  for (let i = 0; i < targetLength; i++) {
    const srcIndex = i * ratio;
    const idx0 = Math.floor(srcIndex);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIndex - idx0;
    const sample = input[idx0] * (1 - frac) + input[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    int16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }

  return uint8ToBase64(new Uint8Array(int16.buffer));
}

/**
 * Decodes raw 16-bit little-endian PCM Base64 (from Gemini Live 24kHz output) to Float32Array.
 */
export function decodePcm16Base64ToFloat32(base64: string): Float32Array {
  const bytes = base64ToUint8(base64);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = 0; i < sampleCount; i++) {
    const s = view.getInt16(i * 2, true);
    float32[i] = s / 32768;
  }
  return float32;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Pure, testable playback queue manager that enforces strict barge-in audio cancellation
 * and epoch-based stale-chunk rejection.
 */
export class AudioPlaybackQueueManager {
  private activeSources = new Set<PlayableSourceNode>();
  private queuedChunks: Array<{ epoch: number; samples: Float32Array }> = [];
  private playbackEpoch = 0;
  private nextStartTime = 0;
  private lastStopLatencyMs: number | null = null;
  private droppedStaleChunks = 0;
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(options?: { onSpeakingChange?: (speaking: boolean) => void }) {
    this.onSpeakingChange = options?.onSpeakingChange;
  }

  public getEpoch(): number {
    return this.playbackEpoch;
  }

  public getMetrics(): AudioPlaybackMetrics {
    return {
      activeSourceCount: this.activeSources.size,
      queuedChunkCount: this.queuedChunks.length,
      playbackEpoch: this.playbackEpoch,
      lastStopLatencyMs: this.lastStopLatencyMs,
      droppedStaleChunks: this.droppedStaleChunks,
    };
  }

  public isSpeaking(): boolean {
    return this.activeSources.size > 0 || this.queuedChunks.length > 0;
  }

  /**
   * Registers a scheduled AudioBufferSourceNode for playback tracking.
   * Rejects any chunk belonging to an outdated epoch (e.g., stale chunk arriving after barge-in).
   */
  public registerChunk(params: {
    epoch: number;
    samples: Float32Array;
    createAndStartSource?: (samples: Float32Array, startAt: number) => { source: PlayableSourceNode; endAt: number };
    currentTime?: number;
  }): boolean {
    if (params.epoch !== this.playbackEpoch) {
      this.droppedStaleChunks += 1;
      return false;
    }

    if (!params.createAndStartSource) {
      this.queuedChunks.push({ epoch: params.epoch, samples: params.samples });
      this.onSpeakingChange?.(true);
      return true;
    }

    const now = params.currentTime ?? 0;
    const startAt = Math.max(now, this.nextStartTime);
    const { source, endAt } = params.createAndStartSource(params.samples, startAt);
    this.nextStartTime = endAt;
    this.activeSources.add(source);
    this.onSpeakingChange?.(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.queuedChunks.length === 0) {
        this.onSpeakingChange?.(false);
      }
    };

    return true;
  }

  /**
   * Genuine barge-in interruption:
   * - Increments playbackEpoch immediately so in-flight stale audio chunks are dropped.
   * - Stops and disconnects every active AudioBufferSourceNode synchronously.
   * - Clears any queued buffers and resets nextStartTime.
   * - Returns measured interruption-to-playback-stop latency in milliseconds.
   */
  public interrupt(nowMs: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())): {
    stoppedSources: number;
    clearedQueuedChunks: number;
    stopLatencyMs: number;
    newEpoch: number;
  } {
    const start = nowMs();
    this.playbackEpoch += 1;

    const clearedQueuedChunks = this.queuedChunks.length;
    this.queuedChunks = [];

    let stoppedSources = 0;
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop(0);
        source.disconnect();
        stoppedSources += 1;
      } catch {
        // Node may have already ended
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.onSpeakingChange?.(false);

    const stopLatencyMs = Number(Math.max(0, nowMs() - start).toFixed(2));
    this.lastStopLatencyMs = stopLatencyMs;

    return {
      stoppedSources,
      clearedQueuedChunks,
      stopLatencyMs,
      newEpoch: this.playbackEpoch,
    };
  }

  public dispose(): void {
    this.interrupt();
  }
}

export interface MicAppliedDiagnostics {
  active: boolean;
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  sampleRate: number | null;
  deviceLabel: string;
}

/**
 * Browser-side audio engine handling microphone capture -> 16kHz PCM streaming
 * and 24kHz PCM playback with barge-in support and AnalyserNode for Living Voice Orb.
 */
export class GeminiLiveAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputGain: GainNode | null = null;
  public readonly playbackQueue: AudioPlaybackQueueManager;
  private localVadHoldFrames = 0;

  constructor(options?: { onSpeakingChange?: (speaking: boolean) => void }) {
    this.playbackQueue = new AudioPlaybackQueueManager(options);
  }

  public getActiveAnalyser(isModelSpeaking: boolean): AnalyserNode | null {
    if (isModelSpeaking && this.outputAnalyser) return this.outputAnalyser;
    return this.inputAnalyser;
  }

  public async startCapture(params: {
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
    onPcmChunk: (base64Pcm16k: string, rms: number) => void;
    onLocalBargeInDetected?: () => void;
  }): Promise<MicAppliedDiagnostics> {
    this.stopCaptureOnly();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser microphone API (getUserMedia) is unavailable.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: params.echoCancellation,
        noiseSuppression: params.noiseSuppression,
        autoGainControl: params.autoGainControl,
        channelCount: 1,
      },
      video: false,
    });
    this.mediaStream = stream;

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const inputCtx = new AudioCtx();
    if (inputCtx.state === 'suspended') {
      await inputCtx.resume();
    }
    this.inputCtx = inputCtx;

    // Ensure 24kHz playback context exists
    if (!this.outputCtx) {
      this.outputCtx = new AudioCtx({ sampleRate: GEMINI_OUTPUT_SAMPLE_RATE });
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = 1.0;
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputCtx.destination);
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }

    const source = inputCtx.createMediaStreamSource(stream);
    const analyser = inputCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    const processor = inputCtx.createScriptProcessor(2048, 1, 1);
    const silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < channel.length; i++) {
        sumSq += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sumSq / channel.length);

      // Local acoustic barge-in safeguard: if user speaks strongly while assistant is speaking,
      // trigger immediate local playback stop alongside server interruption.
      if (this.playbackQueue.isSpeaking() && rms > 0.085) {
        this.localVadHoldFrames += 1;
        if (this.localVadHoldFrames >= 3) {
          this.localVadHoldFrames = 0;
          params.onLocalBargeInDetected?.();
        }
      } else {
        this.localVadHoldFrames = 0;
      }

      const pcm16Base64 = downsampleFloat32To16kPcmBase64(channel, inputCtx.sampleRate);
      params.onPcmChunk(pcm16Base64, rms);
    };

    source.connect(analyser);
    analyser.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(inputCtx.destination);

    this.sourceNode = source;
    this.inputAnalyser = analyser;
    this.processorNode = processor;

    const track = stream.getAudioTracks()[0];
    const settings = track?.getSettings ? track.getSettings() : {};
    return {
      active: true,
      echoCancellation: typeof settings.echoCancellation === 'boolean' ? settings.echoCancellation : null,
      noiseSuppression: typeof settings.noiseSuppression === 'boolean' ? settings.noiseSuppression : null,
      autoGainControl: typeof settings.autoGainControl === 'boolean' ? settings.autoGainControl : null,
      sampleRate: typeof settings.sampleRate === 'number' ? settings.sampleRate : inputCtx.sampleRate,
      deviceLabel: track?.label || 'Default Microphone',
    };
  }

  public enqueuePcm24kPlayback(base64Pcm24k: string, epoch: number): boolean {
    if (!this.outputCtx || !this.outputGain) return false;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const samples = decodePcm16Base64ToFloat32(base64Pcm24k);
    if (samples.length === 0) return false;

    const ctx = this.outputCtx;
    const dest = this.outputGain;

    return this.playbackQueue.registerChunk({
      epoch,
      samples,
      currentTime: ctx.currentTime,
      createAndStartSource: (pcmSamples, startAt) => {
        const audioBuffer = ctx.createBuffer(1, pcmSamples.length, GEMINI_OUTPUT_SAMPLE_RATE);
        audioBuffer.getChannelData(0).set(pcmSamples);
        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        src.connect(dest);
        src.start(startAt);
        return {
          source: src,
          endAt: startAt + audioBuffer.duration,
        };
      },
    });
  }

  public interruptPlayback(): {
    stoppedSources: number;
    clearedQueuedChunks: number;
    stopLatencyMs: number;
    newEpoch: number;
  } {
    return this.playbackQueue.interrupt();
  }

  private stopCaptureOnly(): void {
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => undefined);
      this.inputCtx = null;
    }
    this.inputAnalyser = null;
  }

  public dispose(): void {
    this.playbackQueue.dispose();
    this.stopCaptureOnly();
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => undefined);
      this.outputCtx = null;
    }
    this.outputAnalyser = null;
    this.outputGain = null;
  }
}
