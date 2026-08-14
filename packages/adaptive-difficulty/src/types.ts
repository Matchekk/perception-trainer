export type AdaptationDirection = "harder" | "easier";
export type HarderWhen = "increase" | "decrease";
export type AdaptationSplit = "train" | "validation" | "test" | "retention";

export interface DifficultyParameter<Key extends string = string> {
  readonly key: Key;
  readonly value: number;
  readonly minimum: number;
  readonly maximum: number;
  readonly step: number;
  readonly harderWhen: HarderWhen;
  /** Lower values are adjusted first. */
  readonly priority?: number;
  /** Locked parameters stay visible in telemetry but cannot be adapted. */
  readonly locked?: boolean;
  readonly precision?: number;
}

export interface AdaptiveDifficultyState<Key extends string = string> {
  readonly parameters: readonly DifficultyParameter<Key>[];
  /** Attempt-weighted estimate at the current difficulty. */
  readonly estimatedAccuracy: number | null;
  readonly evidenceAttempts: number;
  readonly evidenceCorrect: number;
  readonly attemptsSinceAdjustment: number;
  readonly adjustmentCount: number;
  readonly lastDirection: AdaptationDirection | null;
}

export interface PerformanceObservation {
  readonly correct: number;
  readonly attempts: number;
  /** Only training observations may mutate difficulty. */
  readonly split?: AdaptationSplit;
}

export interface AdaptiveDifficultyConfig {
  /** Inclusive lower edge of the desired solution-rate range. */
  readonly targetLower: number;
  /** Inclusive upper edge of the desired solution-rate range. */
  readonly targetUpper: number;
  /** Dead-band added outside both target edges to avoid oscillation. */
  readonly hysteresis: number;
  readonly minimumEvidenceAttempts: number;
  readonly cooldownAttempts: number;
  /** Defaults to one to preserve interpretability of cause and effect. */
  readonly maximumParametersPerAdjustment: number;
}

export type AdaptationReason =
  | "inside-control-band"
  | "non-training-split"
  | "insufficient-evidence"
  | "cooldown"
  | "adjusted"
  | "all-parameters-at-bound";

export interface ParameterChange<Key extends string = string> {
  readonly key: Key;
  readonly from: number;
  readonly to: number;
  readonly direction: AdaptationDirection;
}

export interface AdaptationResult<Key extends string = string> {
  readonly state: AdaptiveDifficultyState<Key>;
  readonly direction: AdaptationDirection | null;
  readonly reason: AdaptationReason;
  readonly changes: readonly ParameterChange<Key>[];
}
