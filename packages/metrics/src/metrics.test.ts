import { describe, expect, it } from "vitest";
import type { ScenarioSplit as AppScenarioSplit } from "../../../apps/trainer/src/domain";
import {
  aggregateAttempts,
  aggregateSession,
  analyzeSession,
  buildPerceptionProfile,
  calculateFatigueCost,
  calculatePressureCost,
  normalizePressureLevel,
  SCENARIO_SPLITS,
  type AttemptMetrics,
  type ScenarioSplit,
} from "./index";

function attempt(
  id: string,
  overrides: Partial<AttemptMetrics> = {},
): AttemptMetrics {
  return {
    attemptId: id,
    sessionId: "session-1",
    scenarioId: `scenario-${id}`,
    scenarioFamilyId: "receive-under-pressure",
    split: "train",
    occurredAtMs: Number(id.replace(/\D/g, "")) || 1,
    correct: true,
    decisionTimeMs: 800,
    difficultyFingerprint: "difficulty-a",
    ...overrides,
  };
}

describe("attempt aggregation", () => {
  it("keeps missing dimensions missing and excludes fast errors from decision speed", () => {
    const result = aggregateAttempts([
      attempt("1", { decisionTimeMs: 900 }),
      attempt("2", { correct: false, decisionTimeMs: 100 }),
      attempt("3", { decisionTimeMs: 700 }),
    ]);

    expect(result.accuracy).toBeCloseTo(2 / 3);
    expect(result.correctDecisionTimeMs).toMatchObject({ count: 2, median: 800 });
    expect(result.scanCoverage.rate).toBeNull();
    expect(result.situationalRecall.rate).toBeNull();
  });

  it("aggregates opportunity-weighted football perception measurements", () => {
    const result = aggregateAttempts([
      attempt("1", {
        scan: { opportunities: 2, completed: 2, relevantTargets: 4, observedTargets: 3, timingQuality: 0.8 },
        perception: { relevantObjects: 5, detectedObjects: 4 },
        recall: { relevantItems: 3, recalledItems: 2 },
        anticipationCorrect: true,
      }),
      attempt("2", {
        scan: { opportunities: 1, completed: 0, relevantTargets: 2, observedTargets: 1, timingQuality: 0.6 },
        perception: { relevantObjects: 1, detectedObjects: 1 },
        recall: { relevantItems: 1, recalledItems: 1 },
        anticipationCorrect: false,
      }),
    ]);

    expect(result.scanFrequency.rate).toBeCloseTo(2 / 3);
    expect(result.scanCoverage.rate).toBeCloseTo(4 / 6);
    expect(result.objectDetection.rate).toBeCloseTo(5 / 6);
    expect(result.anticipationAccuracy.rate).toBe(0.5);
    expect(result.situationalRecall.rate).toBe(0.75);
  });

  it("rejects mixed sessions and impossible measurement counts", () => {
    expect(() => aggregateSession([
      attempt("1"),
      attempt("2", { sessionId: "session-2" }),
    ])).toThrow(/exactly one session/);
    expect(() => aggregateAttempts([
      attempt("1", { scan: { opportunities: 1, completed: 2, relevantTargets: 0, observedTargets: 0 } }),
    ])).toThrow(/completed cannot exceed/);
    expect(() => aggregateAttempts([attempt("duplicate"), attempt("duplicate")])).toThrow(/unique/);
  });
});

describe("matched condition costs", () => {
  const conditionAttempts = [
    ...Array.from({ length: 5 }, (_, index) => attempt(`b${index}`, {
      correct: index < 4,
      decisionTimeMs: 700 + index * 20,
      condition: { pressure: 0, fatigue: 0 },
    })),
    ...Array.from({ length: 5 }, (_, index) => attempt(`p${index}`, {
      correct: index < 3,
      decisionTimeMs: 1_000 + index * 20,
      condition: { pressure: 0.8, fatigue: 0 },
    })),
    ...Array.from({ length: 5 }, (_, index) => attempt(`f${index}`, {
      correct: index < 2,
      decisionTimeMs: 1_100 + index * 20,
      condition: { pressure: 0, fatigue: 0.9 },
    })),
  ];

  it("reports pressure loss as both a signed delta and positive cost", () => {
    const result = calculatePressureCost(conditionAttempts);
    expect(result.status).toBe("ready");
    expect(result.matchedStrata).toBe(1);
    expect(result.accuracyDeltaPercentagePoints).toBe(-20);
    expect(result.accuracyCostPercentagePoints).toBe(20);
    expect(result.decisionTimeDeltaMs).toBeGreaterThan(250);
  });

  it("does not compare unmatched scenario families", () => {
    const exposedElsewhere = conditionAttempts.map((item) =>
      item.condition?.pressure === 0.8 ? { ...item, scenarioFamilyId: "different-family" } : item,
    );
    expect(calculatePressureCost(exposedElsewhere)).toMatchObject({
      status: "insufficient-data",
      matchedStrata: 0,
      accuracyDeltaPercentagePoints: null,
    });
  });

  it("calculates fatigue independently from pressure", () => {
    const result = calculateFatigueCost(conditionAttempts);
    expect(result.status).toBe("ready");
    expect(result.accuracyDeltaPercentagePoints).toBe(-40);
  });

  it("provides session performance and both costs without a composite score", () => {
    const result = analyzeSession(conditionAttempts);
    expect(result.performance.sessionId).toBe("session-1");
    expect(result.pressureCost.status).toBe("ready");
    expect(result.fatigueCost.status).toBe("ready");
    expect(result).not.toHaveProperty("score");
  });

  it("uses within-stratum contrasts when condition arms are imbalanced", () => {
    const easyBaseline = Array.from({ length: 10 }, (_, index) => attempt(`eb${index}`, {
      scenarioFamilyId: "easy",
      condition: { pressure: 0, fatigue: 0 },
    }));
    const easyPressure = Array.from({ length: 2 }, (_, index) => attempt(`ep${index}`, {
      scenarioFamilyId: "easy",
      condition: { pressure: 1, fatigue: 0 },
    }));
    const hardBaseline = Array.from({ length: 2 }, (_, index) => attempt(`hb${index}`, {
      scenarioFamilyId: "hard",
      correct: false,
      condition: { pressure: 0, fatigue: 0 },
    }));
    const hardPressure = Array.from({ length: 10 }, (_, index) => attempt(`hp${index}`, {
      scenarioFamilyId: "hard",
      correct: false,
      condition: { pressure: 1, fatigue: 0 },
    }));

    const result = calculatePressureCost([
      ...easyBaseline,
      ...easyPressure,
      ...hardBaseline,
      ...hardPressure,
    ]);
    expect(result.matchedStrata).toBe(2);
    expect(result.accuracyDeltaPercentagePoints).toBe(0);
  });
});

describe("multidimensional perception profile", () => {
  it("provides actionable dimensions without an overall brain score", () => {
    const attempts = Array.from({ length: 10 }, (_, index) => attempt(String(index + 1), {
      split: index >= 7 ? "test" : "train",
      correct: index !== 9,
      decisionQuality: index === 9 ? 0.25 : 0.9,
      anticipationCorrect: index < 8,
      recall: { relevantItems: 2, recalledItems: index === 9 ? 1 : 2 },
      perception: { relevantObjects: 3, detectedObjects: index === 9 ? 2 : 3 },
      scan: { opportunities: 1, completed: 1, relevantTargets: 2, observedTargets: 2, timingQuality: 0.8 },
    }));
    const profile = buildPerceptionProfile(attempts, {
      generatedAtMs: 123,
      retentionProbes: [{ acquired: 0.9, retained: 0.81 }],
    });

    expect(profile.generatedAtMs).toBe(123);
    expect(profile.scanning.score.score).toBeGreaterThan(80);
    expect(profile.anticipation.score).toBe(80);
    expect(profile.learningRetention.score).toBe(90);
    expect(profile.transfer.sampleSize).toBe(3);
    expect(profile).not.toHaveProperty("overall");
    expect(profile).not.toHaveProperty("brainScore");
  });
});

describe("app telemetry contract", () => {
  it("shares the canonical app split vocabulary and normalizes its 1–5 pressure scale", () => {
    const appSplits = ["train", "validation", "test", "retention"] as const satisfies readonly AppScenarioSplit[];
    const metricsSplits: readonly ScenarioSplit[] = appSplits;
    expect(SCENARIO_SPLITS).toEqual(metricsSplits);
    expect([1, 2, 3, 4, 5].map(normalizePressureLevel)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});
