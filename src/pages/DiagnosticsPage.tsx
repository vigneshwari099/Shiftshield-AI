import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Mic, RefreshCw, Square } from 'lucide-react';
import {
  AppliedAudioConstraints,
  AudioMetricsSnapshot,
  HealthResponse,
  NoiseShieldSettings,
  OperatingMode,
  SupportedLanguage,
} from '../shared/types';
import { blobToBase64, CapturedAudioResult, NoiseShieldEngine } from '../audio/noiseShieldEngine';
import { isBrowserSpeechRecognitionSupported } from '../speech/speechProviders';
import { speechPlayback } from '../speech/speechSynthesis';
import { apiClient } from '../services/apiClient';
import { calculateCriticalFieldAccuracy, calculateWordErrorRate } from '../shared/vhipEngine';
import { DIAGNOSTIC_TEST_SCENARIOS } from '../shared/sampleData';
import { LiveWaveform } from '../components/LiveWaveform';

interface DiagnosticsPageProps {
  health: HealthResponse | null;
  onRefreshHealth: () => Promise<void>;
  operatingMode: OperatingMode;
  language: SupportedLanguage;
  noiseShieldSettings: NoiseShieldSettings;
}

export const DiagnosticsPage: React.FC<DiagnosticsPageProps> = ({
  health,
  onRefreshHealth,
  operatingMode,
  language,
  noiseShieldSettings,
}) => {
  const [isRecordingSample, setIsRecordingSample] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [metrics, setMetrics] = useState<AudioMetricsSnapshot>({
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
  const [sampleResult, setSampleResult] = useState<CapturedAudioResult | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [transcribingComparison, setTranscribingComparison] = useState(false);
  const [comparisonTranscripts, setComparisonTranscripts] = useState<{
    raw: string | null;
    processed: string | null;
    note: string;
  } | null>(null);

  // Real WER & critical-field calculator (never fabricated)
  const [refTranscript, setRefTranscript] = useState('');
  const [hypTranscript, setHypTranscript] = useState('');
  const [expectedMachine, setExpectedMachine] = useState('');
  const [actualMachine, setActualMachine] = useState('');
  const [expectedRestriction, setExpectedRestriction] = useState('');
  const [actualRestriction, setActualRestriction] = useState('');

  const engineRef = useRef<NoiseShieldEngine | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      engineRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (sampleResult?.rawUrl) URL.revokeObjectURL(sampleResult.rawUrl);
      if (sampleResult?.processedUrl) URL.revokeObjectURL(sampleResult.processedUrl);
    };
  }, [sampleResult]);

  const startDiagnosticSample = async () => {
    setSampleError(null);
    setComparisonTranscripts(null);
    try {
      const engine = new NoiseShieldEngine();
      engineRef.current = engine;
      const { analyser: node, appliedConstraints: applied } = await engine.start(noiseShieldSettings);
      setAnalyser(node);
      setAppliedConstraints(applied);
      setIsRecordingSample(true);

      let lastPush = 0;
      const tick = () => {
        if (!engineRef.current) return;
        const snap = engineRef.current.sampleMetrics();
        const now = performance.now();
        if (now - lastPush >= 150) {
          lastPush = now;
          setMetrics(snap);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setSampleError(err instanceof Error ? err.message : 'Unable to start microphone diagnostic capture.');
    }
  };

  const stopDiagnosticSample = useCallback(async () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!engineRef.current) return;
    const capture = await engineRef.current.stop();
    engineRef.current = null;
    setAnalyser(null);
    setIsRecordingSample(false);
    setSampleResult(capture);
    setAppliedConstraints(capture.appliedConstraints);
  }, []);

  const runProcessedVsRawTranscription = async () => {
    if (!sampleResult?.rawBlob || !sampleResult?.processedBlob) return;
    setTranscribingComparison(true);
    setSampleError(null);
    try {
      const [rawB64, procB64] = await Promise.all([
        blobToBase64(sampleResult.rawBlob),
        blobToBase64(sampleResult.processedBlob),
      ]);
      const [rawRes, procRes] = await Promise.all([
        apiClient.transcribeAudio({ audioBase64: rawB64, mimeType: sampleResult.mimeType, language }),
        apiClient.transcribeAudio({ audioBase64: procB64, mimeType: sampleResult.mimeType, language }),
      ]);
      setComparisonTranscripts({
        raw: rawRes.transcript,
        processed: procRes.transcript,
        note: `Genuine A/B comparison transcribed using ${procRes.model} on actual captured audio streams.`,
      });
      setHypTranscript(procRes.transcript);
    } catch (err) {
      setComparisonTranscripts({
        raw: null,
        processed: null,
        note:
          err instanceof Error
            ? `Audio transcription comparison unavailable: ${err.message}`
            : 'Audio transcription comparison requires server GEMINI_API_KEY.',
      });
    } finally {
      setTranscribingComparison(false);
    }
  };

  const micSupported = NoiseShieldEngine.isSupported();
  const speechRecSupported = isBrowserSpeechRecognitionSupported();
  const ttsSupported = speechPlayback.isSupported();
  const voiceCount = speechPlayback.listVoices().length;

  const werResult = calculateWordErrorRate(refTranscript, hypTranscript);
  const fieldAccuracy = calculateCriticalFieldAccuracy([
    { field: 'machineId', expected: expectedMachine, actual: actualMachine },
    { field: 'criticalRestriction', expected: expectedRestriction, actual: actualRestriction },
  ]);

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">
            Diagnostics & NoiseShield Verification Lab
          </h1>
          <p className="mt-1 text-sm text-[#A5B2AA]">
            Live browser capability checks, genuine raw vs. DSP-processed audio capture, and honest evaluation calculators.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRefreshHealth()}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#232B28] text-xs font-medium text-[#F5F2EA] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recheck Health</span>
        </button>
      </div>

      {/* System Capability Matrix */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">System & Provider Health</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1">
            <p className="text-[#A5B2AA]">Microphone API</p>
            <p className={`text-sm font-semibold ${micSupported ? 'text-[#79C6A3]' : 'text-[#EF7777]'}`}>
              {micSupported ? 'Available' : 'Unavailable'}
            </p>
          </div>
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1">
            <p className="text-[#A5B2AA]">Browser SpeechRecognition</p>
            <p className={`text-sm font-semibold ${speechRecSupported ? 'text-[#79C6A3]' : 'text-[#E8B96E]'}`}>
              {speechRecSupported ? 'Supported (Online)' : 'Unsupported — Use Fallback'}
            </p>
          </div>
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1">
            <p className="text-[#A5B2AA]">SpeechSynthesis TTS</p>
            <p className={`text-sm font-semibold ${ttsSupported ? 'text-[#79C6A3]' : 'text-[#E8B96E]'}`}>
              {ttsSupported ? `Available (${voiceCount} voices)` : 'Unavailable'}
            </p>
          </div>
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1">
            <p className="text-[#A5B2AA]">Backend & SQLite</p>
            <p
              className={`text-sm font-semibold ${
                health?.database.connected ? 'text-[#79C6A3]' : 'text-[#EF7777]'
              }`}
            >
              {health?.database.connected
                ? `Connected (${health.database.handoverCount} records)`
                : 'Disconnected'}
            </p>
          </div>
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1 sm:col-span-2">
            <p className="text-[#A5B2AA]">Optional Gemini AI Status</p>
            <p className="text-sm font-semibold text-[#F5F2EA]">
              {health?.aiProvider.configured ? 'Configured (AI-Enhanced Ready)' : 'Not Configured (Key-Free Mode)'}
            </p>
            <p className="text-[11px] text-[#A5B2AA]">{health?.aiProvider.statusMessage}</p>
          </div>
          <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1 sm:col-span-2">
            <p className="text-[#A5B2AA]">Current Operating Mode</p>
            <p className="text-sm font-semibold text-[#DCA46B]">{operatingMode.replace(/_/g, ' ')}</p>
            <p className="text-[11px] text-[#A5B2AA]">
              Uptime: {health?.uptimeSeconds ?? 0}s · Endpoint: /api/health
            </p>
          </div>
        </div>
      </section>

      {/* NoiseShield Engine Capture & A/B Comparison Lab */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#F5F2EA]">
              NoiseShield Engine Audio Sample Lab
            </h2>
            <p className="mt-0.5 text-xs text-[#A5B2AA]">
              Records both the raw MediaStream and the Web Audio DSP chain (85Hz high-pass + 3.8kHz low-pass + DynamicsCompressor) simultaneously for genuine comparison.
            </p>
          </div>
          {!isRecordingSample ? (
            <button
              type="button"
              onClick={() => void startDiagnosticSample()}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>Record Speech Sample</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void stopDiagnosticSample()}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#EF7777] text-[#151A19] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Sample Capture</span>
            </button>
          )}
        </div>

        <LiveWaveform analyser={analyser} isRecording={isRecordingSample} metrics={metrics} />

        {sampleError && <p className="text-xs text-[#EF7777]">{sampleError}</p>}

        {/* Honest technical disclosure */}
        <p className="text-xs text-[#E8B96E]">
          Honest technical limitation: Browser SpeechRecognition manages its own microphone stream and does not consume this Web Audio DSP stream. To evaluate whether NoiseShield DSP improves transcription, use the optional Audio AI comparison below (requires GEMINI_API_KEY) or inspect playback manually.
        </p>

        {/* Applied Audio Constraints Table */}
        <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 text-xs space-y-2">
          <p className="font-medium text-[#F5F2EA]">Supported & Applied Browser Audio Constraints</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono-tech text-[#A5B2AA]">
            <span>
              noiseSuppression:{' '}
              <strong className="text-[#F5F2EA]">
                {appliedConstraints.applied?.noiseSuppression !== undefined
                  ? String(appliedConstraints.applied.noiseSuppression)
                  : appliedConstraints.supported.noiseSuppression
                    ? 'supported (idle)'
                    : 'n/a'}
              </strong>
            </span>
            <span>
              echoCancellation:{' '}
              <strong className="text-[#F5F2EA]">
                {appliedConstraints.applied?.echoCancellation !== undefined
                  ? String(appliedConstraints.applied.echoCancellation)
                  : appliedConstraints.supported.echoCancellation
                    ? 'supported (idle)'
                    : 'n/a'}
              </strong>
            </span>
            <span>
              autoGainControl:{' '}
              <strong className="text-[#F5F2EA]">
                {appliedConstraints.applied?.autoGainControl !== undefined
                  ? String(appliedConstraints.applied.autoGainControl)
                  : appliedConstraints.supported.autoGainControl
                    ? 'supported (idle)'
                    : 'n/a'}
              </strong>
            </span>
            {appliedConstraints.applied?.sampleRate && (
              <span>
                sampleRate: <strong className="text-[#F5F2EA]">{appliedConstraints.applied.sampleRate} Hz</strong>
              </span>
            )}
            {appliedConstraints.applied?.label && (
              <span className="col-span-2 truncate">
                device: <strong className="text-[#F5F2EA]">{appliedConstraints.applied.label}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Captured A/B Playback */}
        {sampleResult && (
          <div className="space-y-3 pt-2 border-t border-[#35413A]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tech text-[#A5B2AA] tabular-nums">
              <span>Duration: {(sampleResult.durationMs / 1000).toFixed(1)}s</span>
              <span>·</span>
              <span>Avg RMS: {sampleResult.averageRms.toFixed(4)}</span>
              <span>·</span>
              <span>Max Peak: {sampleResult.maxPeak.toFixed(4)}</span>
              <span>·</span>
              <span>Clipping frames: {sampleResult.clippingFrames}</span>
              <span>·</span>
              <span>Speech frames: {sampleResult.speechFrames}/{sampleResult.totalFrames}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3 space-y-2">
                <p className="text-xs font-medium text-[#F5F2EA]">Unprocessed Raw Capture</p>
                {sampleResult.rawUrl ? (
                  <audio controls src={sampleResult.rawUrl} className="w-full h-9" />
                ) : (
                  <p className="text-xs text-[#A5B2AA]">Raw stream recorder unavailable in this browser.</p>
                )}
              </div>
              <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3 space-y-2">
                <p className="text-xs font-medium text-[#DCA46B]">
                  NoiseShield DSP-Processed ({noiseShieldSettings.dspVoiceBandFilter ? 'Filter ON' : 'Bypass'})
                </p>
                {sampleResult.processedUrl ? (
                  <audio controls src={sampleResult.processedUrl} className="w-full h-9" />
                ) : (
                  <p className="text-xs text-[#A5B2AA]">Processed stream recorder unavailable in this browser.</p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={transcribingComparison}
              onClick={() => void runProcessedVsRawTranscription()}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#35413A] bg-[#2C3630] text-xs font-medium text-[#DCA46B] hover:border-[#DCA46B] disabled:opacity-50 cursor-pointer"
            >
              {transcribingComparison
                ? 'Transcribing Raw & Processed Audio...'
                : 'Compare Raw vs. Processed Transcription (Requires GEMINI_API_KEY)'}
            </button>

            {comparisonTranscripts && (
              <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 text-xs space-y-2">
                <p className="text-[#A5B2AA]">{comparisonTranscripts.note}</p>
                {comparisonTranscripts.raw && (
                  <p className="text-[#F5F2EA]">
                    <strong>Raw transcript:</strong> {comparisonTranscripts.raw}
                  </p>
                )}
                {comparisonTranscripts.processed && (
                  <p className="text-[#DCA46B]">
                    <strong>Processed transcript:</strong> {comparisonTranscripts.processed}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Real WER & Critical-Field Accuracy Calculator */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#F5F2EA]">
            Manual Speech Evaluation Calculator (WER & Critical-Field Accuracy)
          </h2>
          <p className="mt-0.5 text-xs text-[#A5B2AA]">
            Computes Word Error Rate and critical-field accuracy strictly from your entered reference and actual recognized transcripts. No values are fabricated when fields are empty.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="wer-ref" className="text-xs text-[#A5B2AA]">
              Reference Spoken Transcript (Ground Truth)
            </label>
            <textarea
              id="wer-ref"
              rows={2}
              value={refTranscript}
              onChange={(e) => setRefTranscript(e.target.value)}
              placeholder="Enter exact words spoken..."
              className="w-full rounded-lg border border-[#35413A] bg-[#151A19] p-2.5 text-xs text-[#F5F2EA]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="wer-hyp" className="text-xs text-[#A5B2AA]">
              Actual Recognized Transcript (Provider Output)
            </label>
            <textarea
              id="wer-hyp"
              rows={2}
              value={hypTranscript}
              onChange={(e) => setHypTranscript(e.target.value)}
              placeholder="Enter actual recognized text..."
              className="w-full rounded-lg border border-[#35413A] bg-[#151A19] p-2.5 text-xs text-[#F5F2EA]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={expectedMachine}
              onChange={(e) => setExpectedMachine(e.target.value)}
              placeholder="Expected Machine ID"
              className="min-h-[38px] rounded-lg border border-[#35413A] bg-[#151A19] px-2.5 text-xs text-[#F5F2EA]"
            />
            <input
              type="text"
              value={actualMachine}
              onChange={(e) => setActualMachine(e.target.value)}
              placeholder="Extracted Machine ID"
              className="min-h-[38px] rounded-lg border border-[#35413A] bg-[#151A19] px-2.5 text-xs text-[#F5F2EA]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={expectedRestriction}
              onChange={(e) => setExpectedRestriction(e.target.value)}
              placeholder="Expected Restriction"
              className="min-h-[38px] rounded-lg border border-[#35413A] bg-[#151A19] px-2.5 text-xs text-[#F5F2EA]"
            />
            <input
              type="text"
              value={actualRestriction}
              onChange={(e) => setActualRestriction(e.target.value)}
              placeholder="Extracted Restriction"
              className="min-h-[38px] rounded-lg border border-[#35413A] bg-[#151A19] px-2.5 text-xs text-[#F5F2EA]"
            />
          </div>
        </div>

        <div className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 flex flex-wrap items-center gap-6 text-xs font-mono-tech tabular-nums">
          <div>
            <span className="text-[#A5B2AA]">WER: </span>
            <strong className="text-[#DCA46B]">
              {werResult ? `${(werResult.wer * 100).toFixed(1)}% (S:${werResult.substitutions} D:${werResult.deletions} I:${werResult.insertions})` : 'Awaiting both transcripts'}
            </strong>
          </div>
          <div>
            <span className="text-[#A5B2AA]">Critical-Field Accuracy: </span>
            <strong className="text-[#79C6A3]">
              {fieldAccuracy.accuracyPercent !== null
                ? `${fieldAccuracy.accuracyPercent}% (${fieldAccuracy.matched}/${fieldAccuracy.total})`
                : 'Awaiting expected fields'}
            </strong>
          </div>
        </div>
      </section>

      {/* 15 Prototype Verification Scenarios */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#DCA46B]" />
          <h2 className="text-sm font-semibold text-[#F5F2EA]">
            15 Hackathon Verification Test Scenarios
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#35413A] text-[#A5B2AA]">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Scenario</th>
                <th className="py-2 pr-3 font-medium">Area</th>
                <th className="py-2 font-medium">Expected Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#35413A]">
              {DIAGNOSTIC_TEST_SCENARIOS.map((sc) => (
                <tr key={sc.id} className="align-top">
                  <td className="py-2.5 pr-3 font-mono-tech text-[#DCA46B] tabular-nums">{sc.id}</td>
                  <td className="py-2.5 pr-3 font-medium text-[#F5F2EA] whitespace-nowrap">{sc.title}</td>
                  <td className="py-2.5 pr-3 text-[#A5B2AA] whitespace-nowrap">{sc.category}</td>
                  <td className="py-2.5 text-[#A5B2AA]">{sc.expectedBehavior}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
