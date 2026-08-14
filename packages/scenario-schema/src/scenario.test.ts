import { describe, expect, it } from "vitest";

import { parseScenario, safeParseScenario, ScenarioValidationError, type Scenario } from "./index";

const VALID_SCENARIO: Scenario = {
  schemaVersion: 1,
  id: "scan-receive/right-shoulder/v1",
  familyId: "scan-receive/right-shoulder",
  variantId: "v1",
  title: "Pressure over the right shoulder",
  description: "Scan, receive and play away from pressure.",
  module: "scan",
  split: "train",
  tags: ["half-space", "blind-side-pressure"],
  targetPositions: ["DM", "CM"],
  durationMs: 4_000,
  environment: { pitch: { lengthM: 105, widthM: 68, surface: "grass" }, crowd: "off" },
  actors: [
    { id: "user", team: "user", role: "DM", startPosition: { x: 0, y: 0, z: 0 }, trajectory: [] },
    { id: "press", team: "opponent", role: "CM", startPosition: { x: 4, y: 0, z: 5 }, trajectory: [
      { atMs: 500, position: { x: 4, y: 0, z: 5 } },
      { atMs: 2_000, position: { x: 1, y: 0, z: 1 } },
    ] },
    { id: "option", team: "teammate", role: "FB", startPosition: { x: -8, y: 0, z: 3 }, trajectory: [] },
  ],
  ball: { startPosition: { x: 0, y: 0.22, z: -10 }, trajectory: [
    { atMs: 700, position: { x: 0, y: 0.22, z: -10 } },
    { atMs: 2_500, position: { x: 0, y: 0.22, z: 0 } },
  ] },
  relevantInformation: [{
    id: "pressure-right",
    kind: "pressure",
    label: "Pressure from the right",
    actorId: "press",
    available: { startMs: 500, endMs: 2_400 },
    priority: "primary",
  }],
  scanWindows: [{
    id: "pre-receive",
    startMs: 700,
    endMs: 2_100,
    direction: "right",
    minYawDeg: 25,
    informationIds: ["pressure-right"],
  }],
  decisionWindow: { startMs: 2_500, endMs: 3_600, actionIds: ["pass-left", "turn-right"] },
  validActions: [
    { id: "pass-left", kind: "pass", label: "Pass left", targetActorId: "option", optimal: true, outcomeId: "retain" },
    { id: "turn-right", kind: "turn", label: "Turn right", optimal: false, outcomeId: "turnover" },
  ],
  outcomeWeights: { decisionQuality: 0.4, decisionSpeed: 0.2, scanCoverage: 0.2, scanTiming: 0.1, anticipation: 0.1 },
  pressure: { level: 0.25, crowdAudio: false },
  occlusion: [{ startMs: 2_100, endMs: 2_450, mode: "actors", actorIds: ["press"] }],
  difficulty: {
    band: "E",
    opponentSpeed: 1,
    ballSpeed: 1,
    playerMovementSpeed: 1,
    relevantPlayers: 2,
    distractors: 0,
    viewingAngleDeg: 110,
    memoryDelayMs: 350,
    sceneComplexity: 0.45,
  },
};

describe("scenario schema", () => {
  it("parses a complete football scenario", () => {
    expect(parseScenario(VALID_SCENARIO)).toBe(VALID_SCENARIO);
    expect(safeParseScenario(VALID_SCENARIO)).toEqual({ success: true, data: VALID_SCENARIO });
  });

  it("enforces referential integrity across actors, information and actions", () => {
    const invalid = structuredClone(VALID_SCENARIO) as unknown as Record<string, unknown>;
    (invalid.decisionWindow as { actionIds: string[] }).actionIds = ["missing-action"];
    ((invalid.scanWindows as Array<{ informationIds: string[] }>)[0] as { informationIds: string[] }).informationIds = ["missing-information"];

    const result = safeParseScenario(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.map((entry) => entry.path)).toEqual(expect.arrayContaining([
        "decisionWindow.actionIds[0]",
        "scanWindows[0].informationIds[0]",
      ]));
    }
  });

  it("rejects duplicate ids, invalid timelines and non-normalized weights", () => {
    const invalid = structuredClone(VALID_SCENARIO) as unknown as Record<string, unknown>;
    (invalid.actors as Array<{ id: string }>)[1]!.id = "user";
    ((invalid.ball as { trajectory: Array<{ atMs: number }> }).trajectory)[1]!.atMs = 600;
    (invalid.outcomeWeights as { anticipation: number }).anticipation = 0.8;

    expect(() => parseScenario(invalid)).toThrow(ScenarioValidationError);
    const result = safeParseScenario(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.map((entry) => entry.code)).toEqual(expect.arrayContaining([
        "duplicate_id",
        "invalid_timeline",
        "invalid_value",
      ]));
    }
  });

  it("keeps test variants explicitly separated from training data", () => {
    const transfer = { ...VALID_SCENARIO, id: "scan-receive/right-shoulder/unseen-01", variantId: "unseen-01", split: "test" } satisfies Scenario;
    expect(parseScenario(transfer).split).toBe("test");
  });

  it("rejects values outside nested domain unions", () => {
    const invalid = structuredClone(VALID_SCENARIO) as unknown as Record<string, unknown>;
    (invalid.targetPositions as string[])[0] = "quarterback";
    (invalid.actors as Array<Record<string, unknown>>)[0]!.startRotation = { pitch: Number.NaN, yaw: 0, roll: 0 };
    (invalid.relevantInformation as Array<Record<string, unknown>>)[0]!.priority = "urgent";
    (invalid.scanWindows as Array<Record<string, unknown>>)[0]!.direction = "up";
    (invalid.occlusion as Array<Record<string, unknown>>)[0]!.mode = "transparent";

    const result = safeParseScenario(invalid);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.issues.map((entry) => entry.path)).toEqual(expect.arrayContaining([
      "targetPositions[0]",
      "actors[0].startRotation",
      "relevantInformation[0].priority",
      "scanWindows[0].direction",
      "occlusion[0].mode",
    ]));
  });

  it("rejects malformed pressure and impossible scan information", () => {
    const invalid = structuredClone(VALID_SCENARIO) as unknown as Record<string, unknown>;
    (invalid.pressure as Record<string, unknown>).lives = -1;
    (invalid.pressure as Record<string, unknown>).crowdAudio = "yes";
    ((invalid.relevantInformation as Array<Record<string, unknown>>)[0]!.available as Record<string, unknown>).endMs = 600;

    const result = safeParseScenario(invalid);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.issues.map((entry) => entry.path)).toEqual(expect.arrayContaining([
      "pressure.lives",
      "pressure.crowdAudio",
      "scanWindows[0].informationIds[0]",
    ]));
  });

  it("rejects scenarios without an offered optimal action or required module cues", () => {
    const invalid = structuredClone(VALID_SCENARIO) as unknown as Record<string, unknown>;
    invalid.scanWindows = [];
    (invalid.decisionWindow as { actionIds: string[] }).actionIds = ["turn-right"];

    const result = safeParseScenario(invalid);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.issues.map((entry) => entry.path)).toEqual(expect.arrayContaining([
      "scanWindows",
      "decisionWindow.actionIds",
    ]));
  });
});
