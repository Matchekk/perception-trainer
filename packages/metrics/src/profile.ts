import { aggregateAttempts } from "./aggregate";
import { calculateFatigueCost, calculatePressureCost, type ConditionCostOptions } from "./costs";
import { clamp, mean, round } from "./statistics";
import type {
  AttemptMetrics,
  EvidenceLevel,
  PerceptionProfile,
  ProfileMetric,
  RetentionProbe,
} from "./types";

export interface ProfileBenchmarks {
  readonly decisionSpeed: {
    /** Median correct-response time scoring 100. */
    readonly excellentMs: number;
    /** Median correct-response time scoring 0. */
    readonly poorMs: number;
  };
  readonly resilience: {
    /** Accuracy cost that exhausts the accuracy portion of resilience. */
    readonly severeAccuracyCostPercentagePoints: number;
    /** RT cost that exhausts the speed portion of resilience. */
    readonly severeDecisionTimeCostMs: number;
  };
}

export interface BuildProfileOptions {
  readonly generatedAtMs?: number;
  readonly benchmarks?: {
    readonly decisionSpeed?: Partial<ProfileBenchmarks["decisionSpeed"]>;
    readonly resilience?: Partial<ProfileBenchmarks["resilience"]>;
  };
  readonly costOptions?: ConditionCostOptions;
  readonly retentionProbes?: readonly RetentionProbe[];
}

export const DEFAULT_PROFILE_BENCHMARKS: ProfileBenchmarks = {
  decisionSpeed: { excellentMs: 350, poorMs: 1_800 },
  resilience: {
    severeAccuracyCostPercentagePoints: 30,
    severeDecisionTimeCostMs: 600,
  },
};

function evidence(sampleSize: number): EvidenceLevel {
  if (sampleSize === 0) return "none";
  if (sampleSize < 8) return "emerging";
  if (sampleSize < 24) return "moderate";
  return "strong";
}

function metric(score: number | null, sampleSize: number): ProfileMetric {
  return {
    score: score === null ? null : round(clamp(score, 0, 100), 2),
    sampleSize,
    evidence: evidence(sampleSize),
  };
}

function rateMetric(numerator: number, denominator: number): ProfileMetric {
  return metric(denominator === 0 ? null : (numerator / denominator) * 100, denominator);
}

function resilienceMetric(
  accuracyCost: number | null,
  timeCost: number | null,
  sampleSize: number,
  benchmarks: ProfileBenchmarks["resilience"],
): ProfileMetric {
  if (accuracyCost === null && timeCost === null) return metric(null, sampleSize);
  const components: number[] = [];
  if (accuracyCost !== null) {
    components.push(100 * (1 - clamp(accuracyCost / benchmarks.severeAccuracyCostPercentagePoints, 0, 1)));
  }
  if (timeCost !== null) {
    components.push(100 * (1 - clamp(timeCost / benchmarks.severeDecisionTimeCostMs, 0, 1)));
  }
  return metric(mean(components), sampleSize);
}

export function buildPerceptionProfile(
  attempts: readonly AttemptMetrics[],
  options: BuildProfileOptions = {},
): PerceptionProfile {
  const summary = aggregateAttempts(attempts);
  const decisionSpeedBenchmarks = {
    ...DEFAULT_PROFILE_BENCHMARKS.decisionSpeed,
    ...options.benchmarks?.decisionSpeed,
  };
  const resilienceBenchmarks = {
    ...DEFAULT_PROFILE_BENCHMARKS.resilience,
    ...options.benchmarks?.resilience,
  };
  if (decisionSpeedBenchmarks.excellentMs >= decisionSpeedBenchmarks.poorMs) {
    throw new RangeError("decision-speed excellentMs must be below poorMs");
  }
  if (
    resilienceBenchmarks.severeAccuracyCostPercentagePoints <= 0 ||
    resilienceBenchmarks.severeDecisionTimeCostMs <= 0
  ) {
    throw new RangeError("resilience benchmarks must be positive");
  }

  const scanFrequency = rateMetric(summary.scanFrequency.numerator, summary.scanFrequency.denominator);
  const scanCoverage = rateMetric(summary.scanCoverage.numerator, summary.scanCoverage.denominator);
  const scanTiming = metric(
    summary.scanTimingQuality.mean === null ? null : summary.scanTimingQuality.mean * 100,
    summary.scanTimingQuality.count,
  );
  const availableScanning = [scanFrequency, scanCoverage, scanTiming].filter(
    (item): item is ProfileMetric & { score: number } => item.score !== null,
  );
  const scanningSampleSize = Math.min(
    ...availableScanning.map((item) => item.sampleSize),
    availableScanning.length === 0 ? 0 : Number.POSITIVE_INFINITY,
  );
  const scanning = metric(mean(availableScanning.map((item) => item.score)), scanningSampleSize);

  const medianTime = summary.correctDecisionTimeMs.median;
  const speedRange = decisionSpeedBenchmarks.poorMs - decisionSpeedBenchmarks.excellentMs;
  const decisionSpeed = metric(
    medianTime === null ? null : 100 * (decisionSpeedBenchmarks.poorMs - medianTime) / speedRange,
    summary.correctDecisionTimeMs.count,
  );

  const pressure = calculatePressureCost(attempts, options.costOptions);
  const fatigue = calculateFatigueCost(attempts, options.costOptions);
  const retentionProbes = options.retentionProbes ?? [];
  retentionProbes.forEach((probe) => {
    if (
      !Number.isFinite(probe.acquired) ||
      !Number.isFinite(probe.retained) ||
      probe.acquired < 0 ||
      probe.acquired > 1 ||
      probe.retained < 0 ||
      probe.retained > 1
    ) {
      throw new RangeError("retention probe scores must be between 0 and 1");
    }
  });
  const retentionRatios = retentionProbes.flatMap((probe) =>
    probe.acquired === 0 ? [] : [clamp(probe.retained / probe.acquired, 0, 1)],
  );
  const testAttempts = attempts.filter((attempt) => attempt.split === "test");
  const testSummary = aggregateAttempts(testAttempts);

  return {
    generatedAtMs: options.generatedAtMs ?? Date.now(),
    scanning: {
      score: scanning,
      frequency: scanFrequency,
      timing: scanTiming,
      coverage: scanCoverage,
    },
    perception: rateMetric(summary.objectDetection.numerator, summary.objectDetection.denominator),
    anticipation: rateMetric(summary.anticipationAccuracy.numerator, summary.anticipationAccuracy.denominator),
    situationMemory: rateMetric(summary.situationalRecall.numerator, summary.situationalRecall.denominator),
    decisionSpeed,
    decisionQuality: metric(
      summary.decisionQuality.mean === null ? null : summary.decisionQuality.mean * 100,
      summary.decisionQuality.count,
    ),
    pressureResilience: resilienceMetric(
      pressure.accuracyCostPercentagePoints,
      pressure.decisionTimeCostMs,
      Math.min(pressure.baseline.attempts, pressure.exposed.attempts),
      resilienceBenchmarks,
    ),
    fatigueResilience: resilienceMetric(
      fatigue.accuracyCostPercentagePoints,
      fatigue.decisionTimeCostMs,
      Math.min(fatigue.baseline.attempts, fatigue.exposed.attempts),
      resilienceBenchmarks,
    ),
    learningRetention: metric(
      retentionRatios.length === 0 ? null : (mean(retentionRatios) ?? 0) * 100,
      retentionRatios.length,
    ),
    transfer: metric(
      testSummary.accuracy === null ? null : testSummary.accuracy * 100,
      testSummary.attempts,
    ),
  };
}
