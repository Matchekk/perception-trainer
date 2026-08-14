import { assertFinite, assertUnitInterval, mean, quantile, round } from "./statistics";
import type {
  AttemptMetrics,
  DistributionSummary,
  PerformanceSummary,
  RateSummary,
  ScenarioSplit,
} from "./types";

function distribution(values: readonly number[]): DistributionSummary {
  return {
    count: values.length,
    mean: nullableRound(mean(values)),
    median: nullableRound(quantile(values, 0.5)),
    p90: nullableRound(quantile(values, 0.9)),
  };
}

function rate(numerator: number, denominator: number): RateSummary {
  return {
    numerator,
    denominator,
    rate: denominator === 0 ? null : round(numerator / denominator),
  };
}

function nullableRound(value: number | null): number | null {
  return value === null ? null : round(value);
}

export function validateAttempt(attempt: AttemptMetrics): void {
  if (!attempt.attemptId || !attempt.sessionId || !attempt.scenarioId || !attempt.scenarioFamilyId) {
    throw new TypeError("attempt, session, scenario and scenario-family identifiers are required");
  }
  assertFinite(attempt.occurredAtMs, "occurredAtMs");
  if (attempt.decisionTimeMs !== undefined) {
    assertFinite(attempt.decisionTimeMs, "decisionTimeMs");
    if (attempt.decisionTimeMs < 0) throw new RangeError("decisionTimeMs cannot be negative");
  }
  if (attempt.decisionQuality !== undefined) {
    assertUnitInterval(attempt.decisionQuality, "decisionQuality");
  }
  if (attempt.condition?.pressure !== undefined) {
    assertUnitInterval(attempt.condition.pressure, "condition.pressure");
  }
  if (attempt.condition?.fatigue !== undefined) {
    assertUnitInterval(attempt.condition.fatigue, "condition.fatigue");
  }

  const counts: ReadonlyArray<readonly [number | undefined, string]> = [
    [attempt.scan?.opportunities, "scan.opportunities"],
    [attempt.scan?.completed, "scan.completed"],
    [attempt.scan?.relevantTargets, "scan.relevantTargets"],
    [attempt.scan?.observedTargets, "scan.observedTargets"],
    [attempt.perception?.relevantObjects, "perception.relevantObjects"],
    [attempt.perception?.detectedObjects, "perception.detectedObjects"],
    [attempt.recall?.relevantItems, "recall.relevantItems"],
    [attempt.recall?.recalledItems, "recall.recalledItems"],
  ];
  for (const [value, label] of counts) {
    if (value === undefined) continue;
    assertFinite(value, label);
    if (!Number.isInteger(value) || value < 0) throw new RangeError(`${label} must be a non-negative integer`);
  }
  if (attempt.scan) {
    if (attempt.scan.completed > attempt.scan.opportunities) {
      throw new RangeError("scan.completed cannot exceed scan.opportunities");
    }
    if (attempt.scan.observedTargets > attempt.scan.relevantTargets) {
      throw new RangeError("scan.observedTargets cannot exceed scan.relevantTargets");
    }
    if (attempt.scan.timingQuality !== undefined) {
      assertUnitInterval(attempt.scan.timingQuality, "scan.timingQuality");
    }
  }
  if (attempt.perception && attempt.perception.detectedObjects > attempt.perception.relevantObjects) {
    throw new RangeError("perception.detectedObjects cannot exceed perception.relevantObjects");
  }
  if (attempt.recall && attempt.recall.recalledItems > attempt.recall.relevantItems) {
    throw new RangeError("recall.recalledItems cannot exceed recall.relevantItems");
  }
}

export function aggregateAttempts(attempts: readonly AttemptMetrics[]): PerformanceSummary {
  attempts.forEach(validateAttempt);
  if (new Set(attempts.map((attempt) => attempt.attemptId)).size !== attempts.length) {
    throw new RangeError("attemptId values must be unique within an aggregation");
  }

  const correct = attempts.filter((attempt) => attempt.correct).length;
  const correctDecisionTimes = attempts.flatMap((attempt) =>
    attempt.correct && attempt.decisionTimeMs !== undefined ? [attempt.decisionTimeMs] : [],
  );
  const decisionQuality = attempts.map((attempt) => attempt.decisionQuality ?? Number(attempt.correct));
  const scanTiming = attempts.flatMap((attempt) =>
    attempt.scan?.timingQuality !== undefined ? [attempt.scan.timingQuality] : [],
  );

  return {
    attempts: attempts.length,
    correct,
    accuracy: attempts.length === 0 ? null : round(correct / attempts.length),
    correctDecisionTimeMs: distribution(correctDecisionTimes),
    decisionQuality: distribution(decisionQuality),
    scanFrequency: rate(
      attempts.reduce((sum, attempt) => sum + (attempt.scan?.completed ?? 0), 0),
      attempts.reduce((sum, attempt) => sum + (attempt.scan?.opportunities ?? 0), 0),
    ),
    scanCoverage: rate(
      attempts.reduce((sum, attempt) => sum + (attempt.scan?.observedTargets ?? 0), 0),
      attempts.reduce((sum, attempt) => sum + (attempt.scan?.relevantTargets ?? 0), 0),
    ),
    scanTimingQuality: distribution(scanTiming),
    objectDetection: rate(
      attempts.reduce((sum, attempt) => sum + (attempt.perception?.detectedObjects ?? 0), 0),
      attempts.reduce((sum, attempt) => sum + (attempt.perception?.relevantObjects ?? 0), 0),
    ),
    anticipationAccuracy: rate(
      attempts.reduce((sum, attempt) => sum + Number(attempt.anticipationCorrect === true), 0),
      attempts.reduce((sum, attempt) => sum + Number(attempt.anticipationCorrect !== undefined), 0),
    ),
    situationalRecall: rate(
      attempts.reduce((sum, attempt) => sum + (attempt.recall?.recalledItems ?? 0), 0),
      attempts.reduce((sum, attempt) => sum + (attempt.recall?.relevantItems ?? 0), 0),
    ),
  };
}

export interface SessionAggregate {
  readonly sessionId: string;
  readonly startedAtMs: number | null;
  readonly endedAtMs: number | null;
  readonly overall: PerformanceSummary;
  readonly bySplit: Readonly<Record<ScenarioSplit, PerformanceSummary>>;
}

export function aggregateSession(attempts: readonly AttemptMetrics[]): SessionAggregate {
  const sessionIds = new Set(attempts.map((attempt) => attempt.sessionId));
  if (sessionIds.size > 1) throw new RangeError("aggregateSession accepts attempts from exactly one session");
  const timestamps = attempts.map((attempt) => attempt.occurredAtMs);
  const forSplit = (split: ScenarioSplit) => aggregateAttempts(attempts.filter((attempt) => attempt.split === split));

  return {
    sessionId: attempts[0]?.sessionId ?? "",
    startedAtMs: timestamps.length === 0 ? null : Math.min(...timestamps),
    endedAtMs: timestamps.length === 0 ? null : Math.max(...timestamps),
    overall: aggregateAttempts(attempts),
    bySplit: {
      train: forSplit("train"),
      validation: forSplit("validation"),
      test: forSplit("test"),
      retention: forSplit("retention"),
    },
  };
}

export function aggregateSessions(attempts: readonly AttemptMetrics[]): readonly SessionAggregate[] {
  const grouped = new Map<string, AttemptMetrics[]>();
  for (const attempt of attempts) {
    const group = grouped.get(attempt.sessionId) ?? [];
    group.push(attempt);
    grouped.set(attempt.sessionId, group);
  }
  return [...grouped.values()]
    .map(aggregateSession)
    .sort((left, right) => (left.startedAtMs ?? 0) - (right.startedAtMs ?? 0));
}
