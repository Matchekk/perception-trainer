export const SCENARIO_SPLITS = ["train", "validation", "test", "retention"] as const;
export type ScenarioSplit = (typeof SCENARIO_SPLITS)[number];

export interface ScanMeasurement {
  /** Number of useful scan opportunities in the attempt. */
  readonly opportunities: number;
  /** Number of opportunities on which a scan was completed. */
  readonly completed: number;
  /** Relevant information targets that could have been inspected. */
  readonly relevantTargets: number;
  /** Relevant information targets actually inspected. */
  readonly observedTargets: number;
  /** Optional task-specific timing quality in the inclusive range [0, 1]. */
  readonly timingQuality?: number;
}

export interface RecallMeasurement {
  readonly relevantItems: number;
  readonly recalledItems: number;
}

export interface PerceptionMeasurement {
  readonly relevantObjects: number;
  readonly detectedObjects: number;
}

export interface AttemptCondition {
  /** Normalized pressure exposure, where 0 is baseline and 1 is maximal. */
  readonly pressure?: number;
  /** Normalized mental-fatigue exposure, where 0 is fresh and 1 is maximal. */
  readonly fatigue?: number;
}

/**
 * Atomic, client-independent telemetry for one decision attempt.
 *
 * All normalized quality fields use [0, 1]. Missing measurements remain absent;
 * they must never be silently interpreted as failures.
 */
export interface AttemptMetrics {
  readonly attemptId: string;
  readonly sessionId: string;
  readonly scenarioId: string;
  readonly scenarioFamilyId: string;
  readonly split: ScenarioSplit;
  readonly occurredAtMs: number;
  readonly correct: boolean;
  readonly decisionTimeMs?: number;
  /** Graded decision quality. Falls back to the binary outcome when absent. */
  readonly decisionQuality?: number;
  readonly scan?: ScanMeasurement;
  readonly perception?: PerceptionMeasurement;
  readonly anticipationCorrect?: boolean;
  readonly recall?: RecallMeasurement;
  readonly condition?: AttemptCondition;
  /** Stable representation of relevant difficulty parameters for fair matching. */
  readonly difficultyFingerprint?: string;
}

export interface DistributionSummary {
  readonly count: number;
  readonly mean: number | null;
  readonly median: number | null;
  readonly p90: number | null;
}

export interface RateSummary {
  readonly numerator: number;
  readonly denominator: number;
  readonly rate: number | null;
}

export interface PerformanceSummary {
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number | null;
  /** Decision time for correct attempts only, avoiding fast-error inflation. */
  readonly correctDecisionTimeMs: DistributionSummary;
  readonly decisionQuality: DistributionSummary;
  readonly scanFrequency: RateSummary;
  readonly scanCoverage: RateSummary;
  readonly scanTimingQuality: DistributionSummary;
  readonly objectDetection: RateSummary;
  readonly anticipationAccuracy: RateSummary;
  readonly situationalRecall: RateSummary;
}

export type EvidenceLevel = "none" | "emerging" | "moderate" | "strong";

export interface ProfileMetric {
  /** A dimension-local score, never an overall cognitive score. */
  readonly score: number | null;
  readonly sampleSize: number;
  readonly evidence: EvidenceLevel;
}

export interface ScanningProfile {
  readonly score: ProfileMetric;
  readonly frequency: ProfileMetric;
  readonly timing: ProfileMetric;
  readonly coverage: ProfileMetric;
}

export interface PerceptionProfile {
  readonly generatedAtMs: number;
  readonly scanning: ScanningProfile;
  readonly perception: ProfileMetric;
  readonly anticipation: ProfileMetric;
  readonly situationMemory: ProfileMetric;
  readonly decisionSpeed: ProfileMetric;
  readonly decisionQuality: ProfileMetric;
  readonly pressureResilience: ProfileMetric;
  readonly fatigueResilience: ProfileMetric;
  readonly learningRetention: ProfileMetric;
  readonly transfer: ProfileMetric;
}

export interface RetentionProbe {
  /** Performance at acquisition or the immediate post-test, normalized to [0, 1]. */
  readonly acquired: number;
  /** Performance after a meaningful no-training interval, normalized to [0, 1]. */
  readonly retained: number;
}
