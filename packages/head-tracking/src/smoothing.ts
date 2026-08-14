export interface YawSmootherOptions {
  /** Base smoothing factor in [0, 1]. Lower values suppress more jitter. */
  readonly alpha?: number;
  /** Extra responsiveness for larger movements in [0, 1]. */
  readonly responsiveness?: number;
  /** Reset after a long interruption rather than interpolating stale input. */
  readonly resetAfterMs?: number;
  /** Implausible single-frame jumps are clamped to this angular velocity. */
  readonly maxVelocityDegPerSecond?: number;
}

/** Adaptive EMA tuned for webcam head pose: stable near neutral, responsive on turns. */
export class YawSmoother {
  private readonly alpha: number;
  private readonly responsiveness: number;
  private readonly resetAfterMs: number;
  private readonly maxVelocity: number;
  private value: number | null = null;
  private timestampMs: number | null = null;

  constructor(options: YawSmootherOptions = {}) {
    this.alpha = clamp(options.alpha ?? 0.22, 0.01, 1);
    this.responsiveness = clamp(options.responsiveness ?? 0.35, 0, 1);
    this.resetAfterMs = Math.max(0, options.resetAfterMs ?? 400);
    this.maxVelocity = Math.max(1, options.maxVelocityDegPerSecond ?? 540);
  }

  update(next: number, timestampMs: number): number {
    if (!Number.isFinite(next) || !Number.isFinite(timestampMs)) {
      return this.value ?? 0;
    }
    if (this.value === null || this.timestampMs === null) {
      this.value = next;
      this.timestampMs = timestampMs;
      return next;
    }
    // Late/duplicate frames must not bypass smoothing or move time backwards.
    if (timestampMs <= this.timestampMs) return this.value;
    if (timestampMs - this.timestampMs > this.resetAfterMs) {
      this.value = next;
      this.timestampMs = timestampMs;
      return next;
    }

    const elapsedSeconds = (timestampMs - this.timestampMs) / 1_000;
    const maxDelta = this.maxVelocity * elapsedSeconds;
    const bounded = this.value + clamp(next - this.value, -maxDelta, maxDelta);
    const movement = Math.abs(bounded - this.value);
    const adaptiveAlpha = this.alpha + (1 - this.alpha) * this.responsiveness * Math.min(1, movement / 25);
    this.value += adaptiveAlpha * (bounded - this.value);
    this.timestampMs = timestampMs;
    return this.value;
  }

  reset(value?: number, timestampMs?: number): void {
    this.value = value ?? null;
    this.timestampMs = value === undefined ? null : (timestampMs ?? null);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
