import { createAdaptiveDifficultyState } from "./controller";
import type { AdaptiveDifficultyState, DifficultyParameter } from "./types";

export type FootballDifficultyKey =
  | "decisionWindowMs"
  | "opponentSpeed"
  | "relevantPlayers"
  | "distractors"
  | "ballSpeed"
  | "viewingAngleDeg"
  | "occlusionLeadMs"
  | "memoryDelayMs"
  | "pressureLevel"
  | "sceneComplexity"
  | "playerMovementSpeed";

export type FootballDifficultyOverrides = Partial<
  Record<FootballDifficultyKey, number>
> & {
  /** Pressure should be unlocked only after the base skill is learned. */
  readonly allowPressure?: boolean;
};

const BASE_PARAMETERS: readonly DifficultyParameter<FootballDifficultyKey>[] = [
  { key: "decisionWindowMs", value: 2_000, minimum: 650, maximum: 4_000, step: 100, harderWhen: "decrease", priority: 10, precision: 0 },
  { key: "opponentSpeed", value: 0.85, minimum: 0.5, maximum: 1.6, step: 0.05, harderWhen: "increase", priority: 20, precision: 2 },
  { key: "relevantPlayers", value: 3, minimum: 2, maximum: 8, step: 1, harderWhen: "increase", priority: 30, precision: 0 },
  { key: "distractors", value: 0, minimum: 0, maximum: 8, step: 1, harderWhen: "increase", priority: 40, precision: 0 },
  { key: "ballSpeed", value: 0.85, minimum: 0.5, maximum: 1.5, step: 0.05, harderWhen: "increase", priority: 50, precision: 2 },
  { key: "viewingAngleDeg", value: 60, minimum: 30, maximum: 160, step: 10, harderWhen: "increase", priority: 60, precision: 0 },
  { key: "occlusionLeadMs", value: 100, minimum: 0, maximum: 700, step: 50, harderWhen: "increase", priority: 70, precision: 0 },
  { key: "memoryDelayMs", value: 300, minimum: 0, maximum: 3_500, step: 100, harderWhen: "increase", priority: 80, precision: 0 },
  { key: "sceneComplexity", value: 0.2, minimum: 0.1, maximum: 1, step: 0.1, harderWhen: "increase", priority: 90, precision: 1 },
  { key: "playerMovementSpeed", value: 0.8, minimum: 0.5, maximum: 1.6, step: 0.05, harderWhen: "increase", priority: 100, precision: 2 },
  { key: "pressureLevel", value: 0, minimum: 0, maximum: 1, step: 0.1, harderWhen: "increase", priority: 110, precision: 1, locked: true },
];

export function createFootballDifficultyState(
  overrides: FootballDifficultyOverrides = {},
): AdaptiveDifficultyState<FootballDifficultyKey> {
  const { allowPressure = false, ...values } = overrides;
  const parameters = BASE_PARAMETERS.map((parameter) => ({
    ...parameter,
    value: values[parameter.key] ?? parameter.value,
    locked: parameter.key === "pressureLevel" ? !allowPressure : parameter.locked,
  }));
  return createAdaptiveDifficultyState(parameters);
}

export function difficultyValue(
  state: AdaptiveDifficultyState<FootballDifficultyKey>,
  key: FootballDifficultyKey,
): number {
  const parameter = state.parameters.find((candidate) => candidate.key === key);
  if (!parameter) throw new RangeError(`missing football difficulty parameter: ${key}`);
  return parameter.value;
}

