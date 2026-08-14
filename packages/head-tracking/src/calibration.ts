import type { HeadPoseObservation } from "./types";

export interface CalibrationOptions {
  readonly durationMs?: number;
  readonly minSamples?: number;
  readonly maxDurationMs?: number;
  readonly minConfidence?: number;
  readonly maxSpreadDeg?: number;
}

export interface CalibrationResult {
  readonly neutralYawDeg: number;
  readonly sampleCount: number;
  readonly spreadDeg: number;
  readonly startedAtMs: number;
  readonly completedAtMs: number;
}

/** Collects a robust median neutral pose while rejecting low-confidence frames. */
export class HeadPoseCalibrator {
  private readonly durationMs: number;
  private readonly minSamples: number;
  private readonly maxDurationMs: number;
  private readonly minConfidence: number;
  private readonly maxSpreadDeg: number;
  private samples: number[] = [];
  private startedAtMs: number | null = null;

  constructor(options: CalibrationOptions = {}) {
    this.durationMs = Math.max(100, options.durationMs ?? 900);
    this.minSamples = Math.max(3, Math.floor(options.minSamples ?? 12));
    this.maxDurationMs = Math.max(this.durationMs, options.maxDurationMs ?? 4_000);
    this.minConfidence = clamp(options.minConfidence ?? 0.5, 0, 1);
    this.maxSpreadDeg = Math.max(0.5, options.maxSpreadDeg ?? 8);
  }

  begin(timestampMs: number): void {
    this.samples = [];
    this.startedAtMs = timestampMs;
  }

  add(observation: HeadPoseObservation): CalibrationResult | null {
    if (this.startedAtMs === null) this.begin(observation.timestampMs);
    if (
      observation.faceDetected &&
      observation.confidence >= this.minConfidence &&
      Number.isFinite(observation.yawDeg)
    ) {
      this.samples.push(observation.yawDeg);
    }

    const elapsed = observation.timestampMs - (this.startedAtMs ?? observation.timestampMs);
    if (elapsed < this.durationMs || this.samples.length < this.minSamples) return null;
    return this.finish(observation.timestampMs);
  }

  hasTimedOut(timestampMs: number): boolean {
    return this.startedAtMs !== null && timestampMs - this.startedAtMs >= this.maxDurationMs;
  }

  finish(timestampMs: number): CalibrationResult | null {
    if (this.startedAtMs === null || this.samples.length < this.minSamples) return null;
    const center = median(this.samples);
    const deviations = this.samples.map((value) => Math.abs(value - center));
    const mad = median(deviations);
    const cutoff = Math.max(1.5, mad * 3);
    const inliers = this.samples.filter((value) => Math.abs(value - center) <= cutoff);
    if (inliers.length < this.minSamples) return null;
    const neutralYawDeg = median(inliers);
    const spreadDeg = percentile(inliers, 0.9) - percentile(inliers, 0.1);
    if (spreadDeg > this.maxSpreadDeg) return null;
    return {
      neutralYawDeg,
      sampleCount: inliers.length,
      spreadDeg,
      startedAtMs: this.startedAtMs,
      completedAtMs: timestampMs,
    };
  }
}

function median(values: readonly number[]): number {
  return percentile(values, 0.5);
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const fraction = index - lower;
  return sorted[lower]! + ((sorted[lower + 1] ?? sorted[lower]!) - sorted[lower]!) * fraction;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
