import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  BenchmarkRunRecord,
  SupervisorSummary,
  WorkspaceMode,
} from '../shared/types';
import {
  BenchmarkSummary,
  calculateQuantifiedRoi,
  DEFAULT_ROI_ASSUMPTIONS,
  RoiAssumptions,
} from '../shared/roiCalculator';
import {
  fetchBenchmarks,
  fetchSupervisorSummary,
  recordBenchmarkApi,
} from '../services/apiClient';
import {
  Button,
  compactInputClass,
  EmptyState,
  PageHeader,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';

interface AnalyticsRoiPageProps {
  workspaceMode: WorkspaceMode;
}

/**
 * Clean BI Analytics, Controlled Benchmark Comparison, and Quantified ROI Workspace.
 * Strictly separates measured persisted outcomes from user-configurable illustrative assumptions.
 */
export const AnalyticsRoiPage: React.FC<AnalyticsRoiPageProps> = ({ workspaceMode }) => {
  const [scope, setScope] = useState<'live' | 'demo' | 'all'>(workspaceMode);
  const [summary, setSummary] = useState<SupervisorSummary | null>(null);
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [benchSummary, setBenchSummary] = useState<BenchmarkSummary | null>(null);

  const [assumptions, setAssumptions] = useState<RoiAssumptions>(DEFAULT_ROI_ASSUMPTIONS);
  const [recordingMode, setRecordingMode] = useState<'manual_baseline' | 'ai_assisted'>(
    'manual_baseline'
  );
  const [durationMin, setDurationMin] = useState('18');
  const [obligationsFound, setObligationsFound] = useState('1');
  const [contradictionsCaught, setContradictionsCaught] = useState('0');
  const [verifiedCount, setVerifiedCount] = useState('1');
  const [savingRun, setSavingRun] = useState(false);

  useEffect(() => {
    setScope(workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    void fetchSupervisorSummary(scope)
      .then(setSummary)
      .catch(() => undefined);
  }, [scope]);

  useEffect(() => {
    void fetchBenchmarks()
      .then((res) => {
        setRuns(res.runs);
        setBenchSummary(res.summary);
      })
      .catch(() => undefined);
  }, []);

  const handleRecordRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRun(true);
    try {
      const res = await recordBenchmarkApi({
        mode: recordingMode,
        scenarioLabel:
          recordingMode === 'manual_baseline'
            ? 'Manual Verbal + Paper Handover Baseline'
            : 'ShiftShield AI Live Voice + HIP v2 Run',
        handoverDurationMinutes: Math.max(0.5, Number(durationMin) || 5),
        obligationsExpected: 4,
        obligationsDiscovered: Math.max(0, Math.min(4, Number(obligationsFound) || 0)),
        contradictionsExpected: 1,
        contradictionsCaught: Math.max(0, Math.min(1, Number(contradictionsCaught) || 0)),
        comprehensionVerifiedCount: Math.max(0, Math.min(3, Number(verifiedCount) || 0)),
        comprehensionTotalCount: 3,
        notes:
          recordingMode === 'manual_baseline'
            ? 'Controlled manual baseline observation.'
            : 'Measured ShiftShield AI session.',
      });
      setBenchSummary(res.summary);
      setRuns((prev) => [res.run, ...prev]);
    } finally {
      setSavingRun(false);
    }
  };

  const roi = calculateQuantifiedRoi({
    manualDurationMinutes: benchSummary?.manualBaseline.avgDurationMinutes ?? null,
    aiDurationMinutes: benchSummary?.aiAssisted.avgDurationMinutes ?? null,
    assumptions,
  });

  const manualDur = benchSummary?.manualBaseline.avgDurationMinutes ?? null;
  const aiDur = benchSummary?.aiAssisted.avgDurationMinutes ?? null;
  const maxDur = Math.max(manualDur ?? 0, aiDur ?? 0, 1);

  const manualDisc = benchSummary?.manualBaseline.obligationDiscoveryRatePercent ?? null;
  const aiDisc = benchSummary?.aiAssisted.obligationDiscoveryRatePercent ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operational Intelligence"
        title="Analytics & Quantified ROI"
        subtitle="Measured operational outcomes computed directly from persisted records. Unmeasured values display “Not measured”."
        actions={
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#151E19] border border-[#2B3831]">
            {(['live', 'demo', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors ${
                  scope === s
                    ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                    : 'text-[#A9B8B0] hover:text-[#F4F2ED] border border-transparent'
                }`}
              >
                {s === 'all' ? 'All' : `${s}`}
              </button>
            ))}
          </div>
        }
      />

      {/* Measured KPI Row */}
      <section className="rounded-2xl border border-[#2B3831] bg-[#1B2520] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#2B3831]">
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Avg completion time</p>
          <p className="mt-1.5 text-xl font-semibold text-[#F4F2ED] tabular-nums">
            {summary?.avgCompletionMinutes != null
              ? `${summary.avgCompletionMinutes} min`
              : 'Not measured'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Completion rate</p>
          <p className="mt-1.5 text-xl font-semibold text-[#6BC69A] tabular-nums">
            {summary?.handoverCompletionRatePercent != null
              ? `${summary.handoverCompletionRatePercent}%`
              : 'Not measured'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Evidence traceability</p>
          <p className="mt-1.5 text-xl font-semibold text-[#DFA76E] tabular-nums">
            {summary?.evidenceTraceabilityPercent != null
              ? `${summary.evidenceTraceabilityPercent}%`
              : 'Not measured'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Measured tool latency</p>
          <p className="mt-1.5 text-xl font-semibold text-[#F4F2ED] tabular-nums font-mono-tech">
            {summary?.avgToolLatencyMs != null ? `${summary.avgToolLatencyMs} ms` : 'Not measured'}
          </p>
        </div>
      </section>

      {/* Persisted Detection Breakdown & Recurring Operational Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F4F2ED]">
              Measured Detection & Verification
            </h2>
            <StatusIndicator tone="success" label="Persisted data" />
          </div>
          <dl className="divide-y divide-[#2B3831] border-y border-[#2B3831] text-xs tabular-nums">
            <div className="py-3 flex justify-between">
              <dt className="text-[#A9B8B0]">Handovers persisted</dt>
              <dd className="text-[#F4F2ED] font-semibold">{summary?.totalHandovers ?? 0}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-[#A9B8B0]">Missing obligations discovered</dt>
              <dd className="text-[#E9B66C] font-semibold">
                {summary?.missingObligationsDiscovered ?? 0}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-[#A9B8B0]">Contradictions detected</dt>
              <dd className="text-[#EF7777] font-semibold">
                {summary?.contradictionsDetected ?? 0}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-[#A9B8B0]">Understanding checks (Pass / Fail / Ambiguous)</dt>
              <dd className="text-[#F4F2ED] font-mono-tech">
                {summary?.correctVerificationAttempts ?? 0} /{' '}
                {summary?.incorrectVerificationAttempts ?? 0} /{' '}
                {summary?.ambiguousVerificationAttempts ?? 0}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-[#A9B8B0]">Open supervisor escalations</dt>
              <dd className="text-[#F4F2ED] font-semibold">{summary?.escalatedCases ?? 0}</dd>
            </div>
          </dl>
        </Surface>

        <Surface padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F4F2ED]">
              HIP-Learn Recurring Operational Gaps
            </h2>
            <span className="text-xs text-[#83948A] tabular-nums">
              {summary?.learningGaps.length ?? 0} tracked
            </span>
          </div>

          {!summary || summary.learningGaps.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="w-5 h-5" />}
              title="No recurring gaps logged yet"
              description="Failed comprehension checks and SOP contradictions automatically populate this operational memory."
            />
          ) : (
            <div className="divide-y divide-[#2B3831] border-t border-[#2B3831] text-xs">
              {summary.learningGaps.slice(0, 5).map((gap) => (
                <div key={gap.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#F4F2ED]">
                      {gap.machineId}{' '}
                      <span className="text-[#83948A] font-normal">· {gap.gapCategory}</span>
                    </p>
                    <p className="text-[#A9B8B0] mt-0.5">{gap.description}</p>
                  </div>
                  <span className="font-mono-tech text-[#DFA76E] shrink-0 tabular-nums font-semibold">
                    {gap.occurrenceCount}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Controlled Benchmark Comparison & Quantified ROI */}
      <Surface padding="lg" className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F4F2ED]">
              Controlled Manual Baseline vs ShiftShield AI Benchmark
            </h2>
            <p className="text-xs text-[#A9B8B0] mt-0.5">
              Proportional comparisons render strictly from persisted benchmark observations.
              Illustrative business assumptions remain isolated below.
            </p>
          </div>
          <span className="text-xs text-[#83948A] font-mono-tech tabular-nums">
            {runs.length} persisted run{runs.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Visual Comparison Bars (Strictly From Measured Runs) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Duration Comparison */}
          <div className="rounded-xl border border-[#2B3831] bg-[#151E19] p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F4F2ED]">Average Handover Duration</span>
              <span className="text-[#83948A]">Lower is faster</span>
            </div>
            <div className="space-y-2.5 tabular-nums">
              <div className="space-y-1">
                <div className="flex justify-between text-[#A9B8B0]">
                  <span>Manual Baseline ({benchSummary?.manualBaseline.runCount ?? 0} runs)</span>
                  <span className="font-mono-tech text-[#F4F2ED]">
                    {manualDur != null ? `${manualDur} min` : 'Not measured'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#24302A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#83948A]"
                    style={{ width: manualDur != null ? `${(manualDur / maxDur) * 100}%` : '0%' }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[#DFA76E]">
                  <span>ShiftShield AI ({benchSummary?.aiAssisted.runCount ?? 0} runs)</span>
                  <span className="font-mono-tech text-[#6BC69A] font-semibold">
                    {aiDur != null ? `${aiDur} min` : 'Not measured'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#24302A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#6BC69A]"
                    style={{ width: aiDur != null ? `${(aiDur / maxDur) * 100}%` : '0%' }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Obligation Discovery Comparison */}
          <div className="rounded-xl border border-[#2B3831] bg-[#151E19] p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F4F2ED]">Obligation Discovery Rate</span>
              <span className="text-[#83948A]">Higher is safer</span>
            </div>
            <div className="space-y-2.5 tabular-nums">
              <div className="space-y-1">
                <div className="flex justify-between text-[#A9B8B0]">
                  <span>Manual Baseline</span>
                  <span className="font-mono-tech text-[#F4F2ED]">
                    {manualDisc != null ? `${manualDisc}%` : 'Not measured'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#24302A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#83948A]"
                    style={{ width: manualDisc != null ? `${manualDisc}%` : '0%' }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[#DFA76E]">
                  <span>ShiftShield AI</span>
                  <span className="font-mono-tech text-[#DFA76E] font-semibold">
                    {aiDisc != null ? `${aiDisc}%` : 'Not measured'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#24302A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#DFA76E]"
                    style={{ width: aiDisc != null ? `${aiDisc}%` : '0%' }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Log Benchmark Observation Form */}
        <form onSubmit={handleRecordRun} className="space-y-3 pt-5 border-t border-[#2B3831] text-xs">
          <p className="font-semibold text-[#F4F2ED]">Log Controlled Benchmark Observation</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <select
              value={recordingMode}
              onChange={(e) => {
                const next = e.target.value as 'manual_baseline' | 'ai_assisted';
                setRecordingMode(next);
                if (next === 'manual_baseline') {
                  setDurationMin('18');
                  setObligationsFound('1');
                  setContradictionsCaught('0');
                  setVerifiedCount('1');
                } else {
                  setDurationMin('6');
                  setObligationsFound('4');
                  setContradictionsCaught('1');
                  setVerifiedCount('3');
                }
              }}
              className={compactInputClass}
            >
              <option value="manual_baseline">Manual Baseline</option>
              <option value="ai_assisted">AI-Assisted</option>
            </select>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={durationMin}
              onChange={(e) => setDurationMin(e.target.value)}
              aria-label="Duration minutes"
              placeholder="Minutes"
              className={`${compactInputClass} font-mono-tech`}
            />
            <input
              type="number"
              min="0"
              max="4"
              value={obligationsFound}
              onChange={(e) => setObligationsFound(e.target.value)}
              aria-label="Obligations found out of 4"
              placeholder="Obligations /4"
              className={`${compactInputClass} font-mono-tech`}
            />
            <input
              type="number"
              min="0"
              max="1"
              value={contradictionsCaught}
              onChange={(e) => setContradictionsCaught(e.target.value)}
              aria-label="Contradictions caught out of 1"
              placeholder="Contradictions /1"
              className={`${compactInputClass} font-mono-tech`}
            />
            <input
              type="number"
              min="0"
              max="3"
              value={verifiedCount}
              onChange={(e) => setVerifiedCount(e.target.value)}
              aria-label="Verified out of 3"
              placeholder="Verified /3"
              className={`${compactInputClass} font-mono-tech`}
            />
          </div>
          <Button type="submit" variant="secondary" size="sm" loading={savingRun}>
            <span>{savingRun ? 'Saving...' : 'Save Benchmark Observation'}</span>
          </Button>
        </form>

        {/* Explicitly Separated Illustrative Business Assumptions */}
        <div className="space-y-4 pt-5 border-t border-[#2B3831] text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <p className="font-semibold text-[#F4F2ED]">Illustrative Business Assumptions</p>
              <StatusIndicator tone="warning" label="User-configurable model" />
            </div>
            <span className="text-[#83948A]">
              {roi.isMeasured
                ? 'Derived from measured benchmark delta + inputs below'
                : 'Log both Manual and AI-Assisted runs to calculate ROI'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[#83948A]">Handovers / day</span>
              <input
                type="number"
                min="1"
                value={assumptions.handoversPerDay}
                onChange={(e) =>
                  setAssumptions((a) => ({
                    ...a,
                    handoversPerDay: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className={`${compactInputClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#83948A]">Operating days / mo</span>
              <input
                type="number"
                min="1"
                max="31"
                value={assumptions.operatingDaysPerMonth}
                onChange={(e) =>
                  setAssumptions((a) => ({
                    ...a,
                    operatingDaysPerMonth: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className={`${compactInputClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#83948A]">Labor rate ($/hr)</span>
              <input
                type="number"
                min="1"
                value={assumptions.hourlyLaborRateUsd}
                onChange={(e) =>
                  setAssumptions((a) => ({
                    ...a,
                    hourlyLaborRateUsd: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className={`${compactInputClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#83948A]">Monthly system cost ($)</span>
              <input
                type="number"
                min="1"
                value={assumptions.monthlySystemCostUsd}
                onChange={(e) =>
                  setAssumptions((a) => ({
                    ...a,
                    monthlySystemCostUsd: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className={`${compactInputClass} font-mono-tech`}
              />
            </label>
          </div>

          <div className="rounded-xl border border-[#2B3831] bg-[#151E19] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
            <div>
              <p className="text-[#83948A]">Measured time saved</p>
              <p className="mt-1 text-base font-semibold text-[#F4F2ED]">
                {roi.isMeasured ? `${roi.timeSavedMinutesPerHandover} min / shift` : 'Not measured'}
              </p>
            </div>
            <div>
              <p className="text-[#83948A]">Illustrative monthly net value</p>
              <p className="mt-1 text-base font-semibold text-[#6BC69A]">
                {roi.isMeasured ? `$${roi.netMonthlyValueUsd}` : 'Not measured'}
              </p>
            </div>
            <div>
              <p className="text-[#83948A]">Illustrative monthly ROI</p>
              <p className="mt-1 text-base font-semibold text-[#DFA76E]">
                {roi.isMeasured ? `${roi.roiPercent}%` : 'Not measured'}
              </p>
            </div>
          </div>
        </div>
      </Surface>
    </div>
  );
};
