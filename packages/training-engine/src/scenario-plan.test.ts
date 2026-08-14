import type { Scenario } from "@perception/scenario-schema";
import { describe, expect, it } from "vitest";

import { advanceTraining, applyTrainingCommand, createInitialTrainingState } from "./state-machine";
import { compileScenarioRuntime } from "./scenario-plan";

const SCENARIO: Scenario = {
  schemaVersion: 1,
  id: "golden-scan",
  familyId: "golden",
  variantId: "v1",
  title: "Golden scan",
  description: "Schema to engine contract fixture.",
  module: "scan",
  split: "train",
  tags: [],
  targetPositions: ["DM"],
  durationMs: 2_400,
  environment: { pitch: { lengthM: 105, widthM: 68, surface: "grass" } },
  actors: [{ id: "user", team: "user", role: "DM", startPosition: { x: 0, y: 0, z: 0 }, trajectory: [] }],
  ball: { startPosition: { x: 0, y: 0, z: -5 }, trajectory: [] },
  relevantInformation: [{
    id: "space-left",
    kind: "space",
    label: "Left half-space",
    position: { x: -5, y: 0, z: 2 },
    available: { startMs: 400, endMs: 1_000 },
    priority: "primary",
  }],
  scanWindows: [{ id: "scan-left", startMs: 500, endMs: 1_000, direction: "left", informationIds: ["space-left"] }],
  decisionWindow: { startMs: 1_200, endMs: 2_000, actionIds: ["pass-left"] },
  validActions: [{ id: "pass-left", kind: "pass", label: "Pass left", optimal: true, outcomeId: "retain" }],
  outcomeWeights: { decisionQuality: 0.5, decisionSpeed: 0.2, scanCoverage: 0.2, scanTiming: 0.1, anticipation: 0 },
  pressure: { level: 0 },
  occlusion: [],
  difficulty: {
    band: "A",
    opponentSpeed: 0.8,
    ballSpeed: 0.8,
    playerMovementSpeed: 0.8,
    relevantPlayers: 1,
    distractors: 0,
    viewingAngleDeg: 60,
    memoryDelayMs: 0,
    sceneComplexity: 0.1,
  },
};

describe("scenario to engine contract", () => {
  it("compiles exact scenario-relative phases and a stable renderer timeline", () => {
    const runtime = compileScenarioRuntime(SCENARIO);
    expect(runtime.flow.phases).toEqual([
      { phase: "briefing", durationMs: null, manualCompletion: true },
      { phase: "observe", durationMs: 500, manualCompletion: false },
      { phase: "scan", durationMs: 700, manualCompletion: false },
      { phase: "decision", durationMs: 800, manualCompletion: false },
      { phase: "feedback", durationMs: 400, manualCompletion: false },
    ]);
    expect(runtime.timeline.map(({ atMs, kind }) => `${atMs}:${kind}`)).toEqual([
      "400:information.available",
      "500:scan.opened",
      "1000:information.unavailable",
      "1000:scan.closed",
      "1200:decision.opened",
      "2000:decision.closed",
      "2400:scenario.completed",
    ]);
  });

  it("replays schema deadlines through the deterministic machine", () => {
    const runtime = compileScenarioRuntime(SCENARIO);
    let state = createInitialTrainingState(runtime.flow);
    const started = applyTrainingCommand(state, { type: "START", elapsedMs: 0 });
    expect(started.ok).toBe(true);
    state = started.state;
    const briefed = applyTrainingCommand(state, { type: "COMPLETE_PHASE", expectedPhase: "briefing", elapsedMs: 0 });
    expect(briefed.ok).toBe(true);

    const completed = advanceTraining(briefed.state, SCENARIO.durationMs);
    expect(completed.ok).toBe(true);
    expect(completed.state.phase).toBe("complete");
    expect(completed.state.decision).toEqual({
      status: "timed-out",
      decisionStartedAtMs: 1_200,
      timedOutAtMs: 2_000,
      responseTimeMs: 800,
    });
    expect(completed.state.completion).toEqual({ reason: "finished", completedAtMs: 2_400 });
  });
});
