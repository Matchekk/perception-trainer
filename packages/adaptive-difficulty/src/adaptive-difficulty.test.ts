import { describe, expect, it } from "vitest";
import {
  adaptDifficulty,
  createAdaptiveDifficultyState,
  createFootballDifficultyState,
  difficultyValue,
  type DifficultyParameter,
} from "./index";

const parameters: readonly DifficultyParameter<"window" | "speed">[] = [
  { key: "window", value: 1_000, minimum: 800, maximum: 1_200, step: 100, harderWhen: "decrease", priority: 1 },
  { key: "speed", value: 1, minimum: 0.8, maximum: 1.2, step: 0.1, harderWhen: "increase", priority: 2, precision: 1 },
];

const readyConfig = {
  minimumEvidenceAttempts: 1,
  cooldownAttempts: 0,
};

describe("adaptive difficulty controller", () => {
  it("holds performance inside the 75–85% target and hysteresis band", () => {
    const initial = createAdaptiveDifficultyState(parameters);
    const target = adaptDifficulty(initial, { correct: 8, attempts: 10 }, readyConfig);
    const nearEdge = adaptDifficulty(initial, { correct: 88, attempts: 100 }, readyConfig);

    expect(target.reason).toBe("inside-control-band");
    expect(nearEdge.reason).toBe("inside-control-band");
    expect(target.changes).toHaveLength(0);
  });

  it("increases difficulty above the upper trigger and changes one dimension", () => {
    const initial = createAdaptiveDifficultyState(parameters);
    const result = adaptDifficulty(initial, { correct: 9, attempts: 10 }, readyConfig);

    expect(result).toMatchObject({ direction: "harder", reason: "adjusted" });
    expect(result.changes).toEqual([{ key: "window", from: 1_000, to: 900, direction: "harder" }]);
    expect(result.state.adjustmentCount).toBe(1);
  });

  it("decreases difficulty below the lower trigger while respecting bounds", () => {
    const initial = createAdaptiveDifficultyState([
      { ...parameters[0]!, value: 1_200 },
      parameters[1]!,
    ]);
    const result = adaptDifficulty(initial, { correct: 5, attempts: 10 }, readyConfig);

    expect(result.direction).toBe("easier");
    expect(result.changes).toEqual([{ key: "speed", from: 1, to: 0.9, direction: "easier" }]);
    expect(result.state.parameters[0]?.value).toBe(1_200);
  });

  it("gates changes behind evidence and a post-change cooldown", () => {
    const initial = createAdaptiveDifficultyState(parameters);
    const sparse = adaptDifficulty(initial, { correct: 4, attempts: 4 });
    expect(sparse.reason).toBe("insufficient-evidence");

    const adjusted = adaptDifficulty(initial, { correct: 12, attempts: 12 }, { cooldownAttempts: 0 });
    const cooling = adaptDifficulty(adjusted.state, { correct: 2, attempts: 2 }, {
      minimumEvidenceAttempts: 1,
      cooldownAttempts: 6,
    });
    expect(cooling.reason).toBe("cooldown");
  });

  it("reports saturation instead of exceeding parameter bounds", () => {
    const initial = createAdaptiveDifficultyState([
      { ...parameters[0]!, value: 800 },
      { ...parameters[1]!, value: 1.2 },
    ]);
    const result = adaptDifficulty(initial, { correct: 10, attempts: 10 }, readyConfig);
    expect(result.reason).toBe("all-parameters-at-bound");
    expect(result.state.parameters.map((item) => item.value)).toEqual([800, 1.2]);
  });

  it("is invariant to how an attempt batch is partitioned", () => {
    const initial = createAdaptiveDifficultyState(parameters);
    const oneBatch = adaptDifficulty(initial, { correct: 9, attempts: 12, split: "train" }, {
      minimumEvidenceAttempts: 13,
    });
    let partitioned = initial;
    for (const correct of [true, false, true, true, false, true, true, false, true, true, true, true]) {
      partitioned = adaptDifficulty(partitioned, {
        correct: Number(correct),
        attempts: 1,
        split: "train",
      }, { minimumEvidenceAttempts: 13 }).state;
    }
    expect(partitioned.estimatedAccuracy).toBe(oneBatch.state.estimatedAccuracy);
    expect(partitioned.evidenceAttempts).toBe(oneBatch.state.evidenceAttempts);
    expect(partitioned.evidenceCorrect).toBe(oneBatch.state.evidenceCorrect);
  });

  it.each(["validation", "test", "retention"] as const)(
    "keeps state bit-identical for %s observations",
    (split) => {
      const initial = createAdaptiveDifficultyState(parameters);
      const result = adaptDifficulty(initial, { correct: 10, attempts: 10, split }, readyConfig);
      expect(result.reason).toBe("non-training-split");
      expect(result.state).toBe(initial);
    },
  );

  it.each([
    [72, 100],
    [75, 100],
    [85, 100],
    [88, 100],
  ])("does not adjust at the inclusive control boundary %i/%i", (correct, attempts) => {
    const initial = createAdaptiveDifficultyState(parameters);
    expect(adaptDifficulty(initial, { correct, attempts }, readyConfig).reason).toBe("inside-control-band");
  });
});

describe("football difficulty vector", () => {
  it("models football complexity and keeps pressure locked during skill acquisition", () => {
    const initial = createFootballDifficultyState();
    expect(difficultyValue(initial, "decisionWindowMs")).toBe(2_000);
    expect(initial.parameters.find((item) => item.key === "pressureLevel")?.locked).toBe(true);
    expect(initial.parameters).toHaveLength(11);
  });

  it("allows pressure only when the caller explicitly enables it", () => {
    const state = createFootballDifficultyState({ allowPressure: true, pressureLevel: 0.3 });
    expect(difficultyValue(state, "pressureLevel")).toBe(0.3);
    expect(state.parameters.find((item) => item.key === "pressureLevel")?.locked).toBe(false);
  });
});
