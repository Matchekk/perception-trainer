import { aggregateAttempts } from "./aggregate";
import { round } from "./statistics";
import type { AttemptMetrics, PerformanceSummary } from "./types";

export type CostKind = "pressure" | "fatigue";
export type MatchField = "scenarioFamilyId" | "difficultyFingerprint" | "split";

export interface ConditionCostOptions {
  /** Maximum condition exposure accepted as baseline. */
  readonly baselineMaximum?: number;
  /** Minimum condition exposure accepted as exposed. */
  readonly exposedMinimum?: number;
  readonly minimumAttemptsPerCondition?: number;
  /** Fields used to prevent comparisons between unlike tasks. */
  readonly matchBy?: readonly MatchField[];
  /** Exclude attempts elevated on the other condition to reduce confounding. */
  readonly controlOtherCondition?: boolean;
}

export interface ConditionCost {
  readonly kind: CostKind;
  readonly status: "ready" | "insufficient-data";
  readonly matchedStrata: number;
  readonly baseline: PerformanceSummary;
  readonly exposed: PerformanceSummary;
  /** Exposed minus baseline; a negative value means accuracy deteriorated. */
  readonly accuracyDeltaPercentagePoints: number | null;
  /** Positive values mean responses became slower under the condition. */
  readonly decisionTimeDeltaMs: number | null;
  /** Positive deterioration magnitude, clamped at zero when performance improves. */
  readonly accuracyCostPercentagePoints: number | null;
  /** Positive deterioration magnitude, clamped at zero when performance improves. */
  readonly decisionTimeCostMs: number | null;
}

const DEFAULT_MATCH_FIELDS: readonly MatchField[] = ["scenarioFamilyId", "difficultyFingerprint", "split"];

function stratumKey(attempt: AttemptMetrics, fields: readonly MatchField[]): string {
  return JSON.stringify(fields.map((field) => attempt[field] ?? null));
}

function weightedMean(values: readonly { readonly value: number; readonly weight: number }[]): number | null {
  const weight = values.reduce((sum, item) => sum + item.weight, 0);
  if (weight === 0) return null;
  return values.reduce((sum, item) => sum + item.value * item.weight, 0) / weight;
}

function calculateConditionCost(
  attempts: readonly AttemptMetrics[],
  kind: CostKind,
  options: ConditionCostOptions = {},
): ConditionCost {
  const baselineMaximum = options.baselineMaximum ?? 0.1;
  const exposedMinimum = options.exposedMinimum ?? 0.5;
  const minimum = options.minimumAttemptsPerCondition ?? 3;
  const matchBy = options.matchBy ?? DEFAULT_MATCH_FIELDS;
  const controlOtherCondition = options.controlOtherCondition ?? true;
  if (
    !Number.isFinite(baselineMaximum) ||
    !Number.isFinite(exposedMinimum) ||
    baselineMaximum < 0 ||
    baselineMaximum > 1 ||
    exposedMinimum < 0 ||
    exposedMinimum > 1 ||
    baselineMaximum >= exposedMinimum
  ) {
    throw new RangeError("condition thresholds must be ordered within [0, 1]");
  }
  if (!Number.isInteger(minimum) || minimum < 1) {
    throw new RangeError("minimumAttemptsPerCondition must be a positive integer");
  }

  const exposure = (attempt: AttemptMetrics): number | undefined => attempt.condition?.[kind];
  const otherKind: CostKind = kind === "pressure" ? "fatigue" : "pressure";
  const isOtherConditionControlled = (attempt: AttemptMetrics): boolean => {
    if (!controlOtherCondition) return true;
    const value = attempt.condition?.[otherKind];
    return value === undefined || value <= baselineMaximum;
  };
  const baseline = attempts.filter((attempt) => {
    const value = exposure(attempt);
    return value !== undefined && value <= baselineMaximum && isOtherConditionControlled(attempt);
  });
  const exposed = attempts.filter((attempt) => {
    const value = exposure(attempt);
    return value !== undefined && value >= exposedMinimum && isOtherConditionControlled(attempt);
  });
  const baselineKeys = new Set(baseline.map((attempt) => stratumKey(attempt, matchBy)));
  const exposedKeys = new Set(exposed.map((attempt) => stratumKey(attempt, matchBy)));
  const matchedKeys = new Set([...baselineKeys].filter((key) => exposedKeys.has(key)));
  const matchedBaseline = baseline.filter((attempt) => matchedKeys.has(stratumKey(attempt, matchBy)));
  const matchedExposed = exposed.filter((attempt) => matchedKeys.has(stratumKey(attempt, matchBy)));
  const baselineSummary = aggregateAttempts(matchedBaseline);
  const exposedSummary = aggregateAttempts(matchedExposed);
  const enoughData = matchedBaseline.length >= minimum && matchedExposed.length >= minimum;
  const stratumPairs = [...matchedKeys].map((key) => {
    const baselineForStratum = aggregateAttempts(
      matchedBaseline.filter((attempt) => stratumKey(attempt, matchBy) === key),
    );
    const exposedForStratum = aggregateAttempts(
      matchedExposed.filter((attempt) => stratumKey(attempt, matchBy) === key),
    );
    return { baseline: baselineForStratum, exposed: exposedForStratum };
  });
  // Weight each within-stratum contrast by the smaller arm. This prevents an
  // imbalanced mix of scenario families from creating a Simpson's-paradox cost.
  const accuracyDeltaRaw = enoughData
    ? weightedMean(stratumPairs.flatMap(({ baseline: left, exposed: right }) =>
      left.accuracy === null || right.accuracy === null
        ? []
        : [{ value: (right.accuracy - left.accuracy) * 100, weight: Math.min(left.attempts, right.attempts) }],
    ))
    : null;
  const timeDeltaRaw = enoughData
    ? weightedMean(stratumPairs.flatMap(({ baseline: left, exposed: right }) => {
      const leftTime = left.correctDecisionTimeMs.median;
      const rightTime = right.correctDecisionTimeMs.median;
      return leftTime === null || rightTime === null
        ? []
        : [{
          value: rightTime - leftTime,
          weight: Math.min(left.correctDecisionTimeMs.count, right.correctDecisionTimeMs.count),
        }];
    }))
    : null;
  const accuracyDelta = accuracyDeltaRaw === null ? null : round(accuracyDeltaRaw);
  const timeDelta = timeDeltaRaw === null ? null : round(timeDeltaRaw);

  return {
    kind,
    status: enoughData ? "ready" : "insufficient-data",
    matchedStrata: matchedKeys.size,
    baseline: baselineSummary,
    exposed: exposedSummary,
    accuracyDeltaPercentagePoints: accuracyDelta,
    decisionTimeDeltaMs: timeDelta,
    accuracyCostPercentagePoints: accuracyDelta === null ? null : Math.max(0, -accuracyDelta),
    decisionTimeCostMs: timeDelta === null ? null : Math.max(0, timeDelta),
  };
}

export function calculatePressureCost(
  attempts: readonly AttemptMetrics[],
  options?: ConditionCostOptions,
): ConditionCost {
  return calculateConditionCost(attempts, "pressure", options);
}

export function calculateFatigueCost(
  attempts: readonly AttemptMetrics[],
  options?: ConditionCostOptions,
): ConditionCost {
  return calculateConditionCost(attempts, "fatigue", options);
}
