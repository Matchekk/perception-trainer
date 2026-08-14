import type {
  AdaptationDirection,
  AdaptationResult,
  AdaptiveDifficultyConfig,
  AdaptiveDifficultyState,
  DifficultyParameter,
  ParameterChange,
  PerformanceObservation,
} from "./types";

export const DEFAULT_ADAPTIVE_DIFFICULTY_CONFIG: AdaptiveDifficultyConfig = {
  targetLower: 0.75,
  targetUpper: 0.85,
  hysteresis: 0.03,
  minimumEvidenceAttempts: 12,
  cooldownAttempts: 6,
  maximumParametersPerAdjustment: 1,
};

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

function roundTo(value: number, precision: number): number {
  const scale = 10 ** precision;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

function validateParameter<Key extends string>(parameter: DifficultyParameter<Key>): void {
  for (const [value, name] of [
    [parameter.value, `${parameter.key}.value`],
    [parameter.minimum, `${parameter.key}.minimum`],
    [parameter.maximum, `${parameter.key}.maximum`],
    [parameter.step, `${parameter.key}.step`],
  ] as const) {
    assertFinite(value, name);
  }
  if (parameter.minimum > parameter.maximum) {
    throw new RangeError(`${parameter.key}: minimum cannot exceed maximum`);
  }
  if (parameter.value < parameter.minimum || parameter.value > parameter.maximum) {
    throw new RangeError(`${parameter.key}: value must be within its bounds`);
  }
  if (parameter.step <= 0) throw new RangeError(`${parameter.key}: step must be positive`);
  if (parameter.precision !== undefined && (!Number.isInteger(parameter.precision) || parameter.precision < 0)) {
    throw new RangeError(`${parameter.key}: precision must be a non-negative integer`);
  }
  if (
    parameter.precision !== undefined &&
    Math.abs(parameter.value - roundTo(parameter.value, parameter.precision)) > Number.EPSILON * 10
  ) {
    throw new RangeError(`${parameter.key}: value exceeds configured precision`);
  }
}

export function validateAdaptiveConfig(config: AdaptiveDifficultyConfig): void {
  const unitValues: ReadonlyArray<readonly [number, string]> = [
    [config.targetLower, "targetLower"],
    [config.targetUpper, "targetUpper"],
    [config.hysteresis, "hysteresis"],
  ];
  for (const [value, name] of unitValues) {
    assertFinite(value, name);
    if (value < 0 || value > 1) throw new RangeError(`${name} must be between 0 and 1`);
  }
  if (config.targetLower >= config.targetUpper) throw new RangeError("targetLower must be below targetUpper");
  if (config.targetLower - config.hysteresis < 0 || config.targetUpper + config.hysteresis > 1) {
    throw new RangeError("target range plus hysteresis must stay within [0, 1]");
  }
  for (const [value, name] of [
    [config.minimumEvidenceAttempts, "minimumEvidenceAttempts"],
    [config.cooldownAttempts, "cooldownAttempts"],
    [config.maximumParametersPerAdjustment, "maximumParametersPerAdjustment"],
  ] as const) {
    if (!Number.isInteger(value) || value < (name === "cooldownAttempts" ? 0 : 1)) {
      throw new RangeError(`${name} is invalid`);
    }
  }
}

export function createAdaptiveDifficultyState<Key extends string>(
  parameters: readonly DifficultyParameter<Key>[],
): AdaptiveDifficultyState<Key> {
  const seen = new Set<string>();
  parameters.forEach((parameter) => {
    validateParameter(parameter);
    if (seen.has(parameter.key)) throw new RangeError(`duplicate difficulty parameter: ${parameter.key}`);
    seen.add(parameter.key);
  });
  return {
    parameters: parameters.map((parameter) => ({ ...parameter })),
    estimatedAccuracy: null,
    evidenceAttempts: 0,
    evidenceCorrect: 0,
    attemptsSinceAdjustment: 0,
    adjustmentCount: 0,
    lastDirection: null,
  };
}

function nextValue<Key extends string>(
  parameter: DifficultyParameter<Key>,
  direction: AdaptationDirection,
): number | null {
  if (parameter.locked) return null;
  const numericDirection =
    (parameter.harderWhen === "increase") === (direction === "harder") ? 1 : -1;
  const raw = parameter.value + numericDirection * parameter.step;
  const bounded = Math.min(parameter.maximum, Math.max(parameter.minimum, raw));
  const rounded = roundTo(bounded, parameter.precision ?? 6);
  return rounded === parameter.value ? null : rounded;
}

function adjustmentDirection(accuracy: number, config: AdaptiveDifficultyConfig): AdaptationDirection | null {
  if (accuracy > config.targetUpper + config.hysteresis) return "harder";
  if (accuracy < config.targetLower - config.hysteresis) return "easier";
  return null;
}

/**
 * Pure adaptive controller. It changes at most one parameter by default and
 * only after evidence and cooldown gates have passed.
 */
export function adaptDifficulty<Key extends string>(
  previous: AdaptiveDifficultyState<Key>,
  observation: PerformanceObservation,
  overrides: Partial<AdaptiveDifficultyConfig> = {},
): AdaptationResult<Key> {
  const config = { ...DEFAULT_ADAPTIVE_DIFFICULTY_CONFIG, ...overrides };
  validateAdaptiveConfig(config);
  if (!Number.isInteger(observation.attempts) || observation.attempts < 1) {
    throw new RangeError("observation.attempts must be a positive integer");
  }
  if (!Number.isInteger(observation.correct) || observation.correct < 0 || observation.correct > observation.attempts) {
    throw new RangeError("observation.correct must be an integer between zero and attempts");
  }
  previous.parameters.forEach(validateParameter);

  if (observation.split !== undefined && observation.split !== "train") {
    return { state: previous, direction: null, reason: "non-training-split", changes: [] };
  }

  const evidenceAttempts = previous.evidenceAttempts + observation.attempts;
  const evidenceCorrect = previous.evidenceCorrect + observation.correct;
  const estimatedAccuracy = evidenceCorrect / evidenceAttempts;
  const attemptsSinceAdjustment = previous.attemptsSinceAdjustment + observation.attempts;
  const observedState: AdaptiveDifficultyState<Key> = {
    ...previous,
    estimatedAccuracy,
    evidenceAttempts,
    evidenceCorrect,
    attemptsSinceAdjustment,
  };

  if (evidenceAttempts < config.minimumEvidenceAttempts) {
    return { state: observedState, direction: null, reason: "insufficient-evidence", changes: [] };
  }
  const direction = adjustmentDirection(estimatedAccuracy, config);
  if (direction === null) {
    return { state: observedState, direction: null, reason: "inside-control-band", changes: [] };
  }
  if (attemptsSinceAdjustment < config.cooldownAttempts) {
    return { state: observedState, direction, reason: "cooldown", changes: [] };
  }

  const candidates = previous.parameters
    .map((parameter, index) => ({ parameter, index, next: nextValue(parameter, direction) }))
    .filter((candidate): candidate is typeof candidate & { next: number } => candidate.next !== null)
    .sort((left, right) =>
      (left.parameter.priority ?? Number.MAX_SAFE_INTEGER) -
        (right.parameter.priority ?? Number.MAX_SAFE_INTEGER) ||
      left.index - right.index,
    )
    .slice(0, config.maximumParametersPerAdjustment);

  if (candidates.length === 0) {
    return { state: observedState, direction, reason: "all-parameters-at-bound", changes: [] };
  }
  const nextByIndex = new Map(candidates.map((candidate) => [candidate.index, candidate.next]));
  const changes: ParameterChange<Key>[] = candidates.map(({ parameter, next }) => ({
    key: parameter.key,
    from: parameter.value,
    to: next,
    direction,
  }));
  const parameters = previous.parameters.map((parameter, index) => {
    const value = nextByIndex.get(index);
    return value === undefined ? parameter : { ...parameter, value };
  });

  return {
    state: {
      parameters,
      estimatedAccuracy,
      // Evidence is level-specific; old-level outcomes must not drive the next
      // change. The estimate remains available for feedback and telemetry.
      evidenceAttempts: 0,
      evidenceCorrect: 0,
      attemptsSinceAdjustment: 0,
      adjustmentCount: previous.adjustmentCount + 1,
      lastDirection: direction,
    },
    direction,
    reason: "adjusted",
    changes,
  };
}
