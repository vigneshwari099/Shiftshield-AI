import { BenchmarkRunRecord } from './types';

export interface RoiAssumptions {
  handoversPerDay: number;
  operatingDaysPerMonth: number;
  hourlyLaborRateUsd: number;
  monthlySystemCostUsd: number;
}

export const DEFAULT_ROI_ASSUMPTIONS: RoiAssumptions = {
  handoversPerDay: 6,
  operatingDaysPerMonth: 26,
  hourlyLaborRateUsd: 15,
  monthlySystemCostUsd: 250,
};

export interface BenchmarkModeStats {
  runCount: number;
  avgDurationMinutes: number | null;
  obligationDiscoveryRatePercent: number | null;
  contradictionDetectionRatePercent: number | null;
  comprehensionVerificationRatePercent: number | null;
  avgInterruptionLatencyMs: number | null;
  avgVoiceResponseLatencyMs: number | null;
}

export interface BenchmarkSummary {
  manualBaseline: BenchmarkModeStats;
  aiAssisted: BenchmarkModeStats;
}

export interface QuantifiedRoiResult {
  isMeasured: boolean;
  timeSavedMinutesPerHandover: number | null;
  monthlyProductivityValueUsd: number | null;
  netMonthlyValueUsd: number | null;
  roiPercent: number | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function summarizeMode(runs: BenchmarkRunRecord[]): BenchmarkModeStats {
  if (runs.length === 0) {
    return {
      runCount: 0,
      avgDurationMinutes: null,
      obligationDiscoveryRatePercent: null,
      contradictionDetectionRatePercent: null,
      comprehensionVerificationRatePercent: null,
      avgInterruptionLatencyMs: null,
      avgVoiceResponseLatencyMs: null,
    };
  }

  const avgDurationMinutes = round1(
    runs.reduce((acc, r) => acc + r.handoverDurationMinutes, 0) / runs.length
  );

  const totalObsExpected = runs.reduce((acc, r) => acc + r.obligationsExpected, 0);
  const totalObsDiscovered = runs.reduce((acc, r) => acc + r.obligationsDiscovered, 0);
  const obligationDiscoveryRatePercent =
    totalObsExpected > 0 ? round1((totalObsDiscovered / totalObsExpected) * 100) : null;

  const totalContraExpected = runs.reduce((acc, r) => acc + r.contradictionsExpected, 0);
  const totalContraCaught = runs.reduce((acc, r) => acc + r.contradictionsCaught, 0);
  const contradictionDetectionRatePercent =
    totalContraExpected > 0 ? round1((totalContraCaught / totalContraExpected) * 100) : null;

  const totalComp = runs.reduce((acc, r) => acc + r.comprehensionTotalCount, 0);
  const totalVerified = runs.reduce((acc, r) => acc + r.comprehensionVerifiedCount, 0);
  const comprehensionVerificationRatePercent =
    totalComp > 0 ? round1((totalVerified / totalComp) * 100) : null;

  const interruptionValues = runs
    .map((r) => r.interruptionLatencyMs)
    .filter((v): v is number => typeof v === 'number');
  const avgInterruptionLatencyMs =
    interruptionValues.length > 0
      ? round1(interruptionValues.reduce((a, b) => a + b, 0) / interruptionValues.length)
      : null;

  const voiceLatencyValues = runs
    .map((r) => r.voiceResponseLatencyMs)
    .filter((v): v is number => typeof v === 'number');
  const avgVoiceResponseLatencyMs =
    voiceLatencyValues.length > 0
      ? round1(voiceLatencyValues.reduce((a, b) => a + b, 0) / voiceLatencyValues.length)
      : null;

  return {
    runCount: runs.length,
    avgDurationMinutes,
    obligationDiscoveryRatePercent,
    contradictionDetectionRatePercent,
    comprehensionVerificationRatePercent,
    avgInterruptionLatencyMs,
    avgVoiceResponseLatencyMs,
  };
}

export function summarizeBenchmarks(runs: BenchmarkRunRecord[]): BenchmarkSummary {
  const manualRuns = runs.filter((r) => r.mode === 'manual_baseline');
  const aiRuns = runs.filter((r) => r.mode === 'ai_assisted');
  return {
    manualBaseline: summarizeMode(manualRuns),
    aiAssisted: summarizeMode(aiRuns),
  };
}

/**
 * Computes transparent ROI strictly from measured manual vs AI handover durations
 * and explicit operational assumptions. Never fabricates figures when unmeasured.
 *
 * Exact formulas:
 * - timeSaved = manualDuration - aiDuration
 * - monthlyProductivityValue = (timeSaved / 60) * handoversPerDay * operatingDaysPerMonth * hourlyLaborRateUsd
 * - netMonthlyValue = monthlyProductivityValue - monthlySystemCostUsd
 * - roiPercent = (netMonthlyValue / monthlySystemCostUsd) * 100
 */
export function calculateQuantifiedRoi(params: {
  manualDurationMinutes: number | null;
  aiDurationMinutes: number | null;
  assumptions: RoiAssumptions;
}): QuantifiedRoiResult {
  const { manualDurationMinutes, aiDurationMinutes, assumptions } = params;
  if (
    manualDurationMinutes === null ||
    aiDurationMinutes === null ||
    !Number.isFinite(manualDurationMinutes) ||
    !Number.isFinite(aiDurationMinutes) ||
    assumptions.monthlySystemCostUsd <= 0
  ) {
    return {
      isMeasured: false,
      timeSavedMinutesPerHandover: null,
      monthlyProductivityValueUsd: null,
      netMonthlyValueUsd: null,
      roiPercent: null,
    };
  }

  const timeSavedMinutesPerHandover = round2(manualDurationMinutes - aiDurationMinutes);
  const monthlyProductivityValueUsd = round2(
    (timeSavedMinutesPerHandover / 60) *
      assumptions.handoversPerDay *
      assumptions.operatingDaysPerMonth *
      assumptions.hourlyLaborRateUsd
  );
  const netMonthlyValueUsd = round2(monthlyProductivityValueUsd - assumptions.monthlySystemCostUsd);
  const roiPercent = round1((netMonthlyValueUsd / assumptions.monthlySystemCostUsd) * 100);

  return {
    isMeasured: true,
    timeSavedMinutesPerHandover,
    monthlyProductivityValueUsd,
    netMonthlyValueUsd,
    roiPercent,
  };
}
