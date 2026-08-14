/** All scenario times are absolute milliseconds from scenario start. */
export interface TimeWindow {
  readonly startMs: number;
  readonly endMs: number;
}

export interface Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface EulerRotation {
  readonly pitch: number;
  readonly yaw: number;
  readonly roll: number;
}

export interface TrajectoryKeyframe {
  readonly atMs: number;
  readonly position: Vector3;
  readonly rotation?: EulerRotation;
}

export type ScenarioModule =
  | "scan"
  | "read"
  | "remember"
  | "decide"
  | "pressure"
  | "endure"
  | "attention";

/** Kept distinct in storage so trained exemplars cannot leak into transfer tests. */
export type DatasetSplit = "train" | "validation" | "test" | "retention";

export type FootballPosition =
  | "GK"
  | "CB"
  | "FB"
  | "WB"
  | "DM"
  | "CM"
  | "AM"
  | "WM"
  | "W"
  | "ST";

export interface ScenarioEnvironment {
  readonly pitch: {
    readonly lengthM: number;
    readonly widthM: number;
    readonly surface: "grass" | "artificial";
  };
  readonly timeOfDay?: "day" | "night";
  readonly crowd?: "off" | "ambient" | "pressure";
}

export interface ScenarioActor {
  readonly id: string;
  readonly team: "user" | "teammate" | "opponent" | "neutral";
  readonly role: FootballPosition;
  readonly shirtNumber?: number;
  readonly startPosition: Vector3;
  readonly startRotation?: EulerRotation;
  readonly trajectory: readonly TrajectoryKeyframe[];
}

export interface ScenarioBall {
  readonly startPosition: Vector3;
  readonly trajectory: readonly TrajectoryKeyframe[];
}

export type InformationKind =
  | "player"
  | "space"
  | "pressure"
  | "passing-lane"
  | "ball"
  | "body-cue";

export interface RelevantInformation {
  readonly id: string;
  readonly kind: InformationKind;
  readonly label: string;
  readonly actorId?: string;
  readonly position?: Vector3;
  readonly available: TimeWindow;
  readonly priority: "primary" | "secondary";
}

export interface ScanWindow extends TimeWindow {
  readonly id: string;
  readonly direction: "left" | "right" | "behind" | "center" | "any";
  readonly informationIds: readonly string[];
  readonly minYawDeg?: number;
}

export type FootballActionKind =
  | "pass"
  | "turn"
  | "carry"
  | "hold"
  | "press"
  | "cover"
  | "run";

export interface ValidAction {
  readonly id: string;
  readonly kind: FootballActionKind;
  readonly label: string;
  readonly targetActorId?: string;
  readonly targetPosition?: Vector3;
  readonly optimal: boolean;
  readonly outcomeId: string;
}

export interface DecisionWindow extends TimeWindow {
  readonly actionIds: readonly string[];
}

export interface OutcomeWeights {
  readonly decisionQuality: number;
  readonly decisionSpeed: number;
  readonly scanCoverage: number;
  readonly scanTiming: number;
  readonly anticipation: number;
}

export interface OcclusionWindow extends TimeWindow {
  readonly mode: "full" | "ball" | "actors" | "freeze";
  readonly actorIds?: readonly string[];
}

export interface PressureDefinition {
  /** Normalized intensity; 0 is baseline and 1 is maximum configured pressure. */
  readonly level: number;
  readonly lives?: number;
  readonly scoreVisible?: boolean;
  readonly crowdAudio?: boolean;
  readonly match?: {
    readonly minute: number;
    readonly addedMinutes?: number;
    readonly homeScore: number;
    readonly awayScore: number;
    readonly objective?: string;
  };
}

export type DifficultyBand = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";

export interface DifficultyDefinition {
  readonly band: DifficultyBand;
  readonly opponentSpeed: number;
  readonly ballSpeed: number;
  readonly playerMovementSpeed: number;
  readonly relevantPlayers: number;
  readonly distractors: number;
  readonly viewingAngleDeg: number;
  readonly memoryDelayMs: number;
  readonly sceneComplexity: number;
}

export interface Scenario {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly familyId: string;
  readonly variantId: string;
  readonly title: string;
  readonly description: string;
  readonly module: ScenarioModule;
  readonly split: DatasetSplit;
  readonly tags: readonly string[];
  readonly targetPositions: readonly FootballPosition[];
  readonly durationMs: number;
  readonly environment: ScenarioEnvironment;
  readonly actors: readonly ScenarioActor[];
  readonly ball: ScenarioBall;
  readonly relevantInformation: readonly RelevantInformation[];
  readonly scanWindows: readonly ScanWindow[];
  readonly decisionWindow: DecisionWindow;
  readonly validActions: readonly ValidAction[];
  readonly outcomeWeights: OutcomeWeights;
  readonly pressure: PressureDefinition;
  readonly occlusion: readonly OcclusionWindow[];
  readonly difficulty: DifficultyDefinition;
}

export interface ScenarioValidationIssue {
  readonly path: string;
  readonly code:
    | "invalid_type"
    | "invalid_value"
    | "out_of_range"
    | "duplicate_id"
    | "unknown_reference"
    | "invalid_timeline";
  readonly message: string;
}

export interface ScenarioValidationResult {
  readonly success: boolean;
  readonly issues: readonly ScenarioValidationIssue[];
}

export type ScenarioParseResult =
  | { readonly success: true; readonly data: Scenario }
  | { readonly success: false; readonly issues: readonly ScenarioValidationIssue[] };
