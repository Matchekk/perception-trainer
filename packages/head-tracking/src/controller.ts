import {
  HeadPoseCalibrator,
  type CalibrationOptions,
  type CalibrationResult,
} from "./calibration";
import { YawSmoother, type YawSmootherOptions } from "./smoothing";
import {
  HeadTrackingError,
  type HeadPoseObservation,
  type HeadTrackingFallbackReason,
  type HeadTrackingListener,
  type HeadTrackingProvider,
  type HeadTrackingSnapshot,
  type ProviderStatusEvent,
} from "./types";
import { YawZoneClassifier, type YawZoneOptions } from "./zones";

export interface HeadTrackingControllerOptions {
  readonly provider: HeadTrackingProvider;
  readonly fallbackProvider?: HeadTrackingProvider;
  readonly autoFallback?: boolean;
  readonly calibrateOnStart?: boolean;
  readonly calibration?: CalibrationOptions;
  readonly smoothing?: YawSmootherOptions;
  readonly zones?: YawZoneOptions;
  /** Invert the normalized convention if a camera/provider reports the opposite sign. */
  readonly invertYaw?: boolean;
  readonly now?: () => number;
}

/**
 * Provider-independent state machine for optional head-pose input.
 * It owns permission/fallback state, calibration, smoothing and yaw zones.
 */
export class HeadTrackingController {
  private readonly primary: HeadTrackingProvider;
  private readonly fallback?: HeadTrackingProvider;
  private readonly autoFallback: boolean;
  private readonly calibrateOnStart: boolean;
  private readonly calibrationOptions: CalibrationOptions;
  private readonly calibrationTimeoutMs: number;
  private readonly smoother: YawSmoother;
  private readonly zones: YawZoneClassifier;
  private readonly invertYaw: boolean;
  private readonly now: () => number;
  private readonly listeners = new Set<HeadTrackingListener>();

  private active: HeadTrackingProvider | null = null;
  private abortController: AbortController | null = null;
  private run = 0;
  private calibrator: HeadPoseCalibrator | null = null;
  private calibrationTimer: ReturnType<typeof setTimeout> | null = null;
  private calibrationPromise:
    | {
        resolve: (result: CalibrationResult) => void;
        reject: (error: HeadTrackingError) => void;
      }
    | null = null;
  private switchingToFallback = false;
  private snapshotValue: HeadTrackingSnapshot;

  constructor(options: HeadTrackingControllerOptions) {
    this.primary = options.provider;
    this.fallback = options.fallbackProvider;
    this.autoFallback = options.autoFallback ?? true;
    this.calibrateOnStart = options.calibrateOnStart ?? options.provider.privacy.usesCamera;
    this.calibrationOptions = options.calibration ?? {};
    this.calibrationTimeoutMs = Math.max(
      500,
      options.calibration?.maxDurationMs ?? 4_000,
    );
    this.smoother = new YawSmoother(options.smoothing);
    this.zones = new YawZoneClassifier(options.zones);
    this.invertYaw = options.invertYaw ?? false;
    this.now = options.now ?? defaultNow;
    this.snapshotValue = Object.freeze({
      status: "idle",
      activeProviderId: null,
      sample: null,
      calibrated: false,
      neutralYawDeg: 0,
      fallback: null,
      error: null,
      privacy: this.primary.privacy,
    });
  }

  get snapshot(): HeadTrackingSnapshot {
    return this.snapshotValue;
  }

  subscribe(listener: HeadTrackingListener, emitCurrent = true): () => void {
    this.listeners.add(listener);
    if (emitCurrent) listener(this.snapshotValue);
    return () => this.listeners.delete(listener);
  }

  async start(): Promise<HeadTrackingSnapshot> {
    await this.stop(false);
    const run = ++this.run;
    this.patch({
      status: "starting",
      activeProviderId: this.primary.id,
      sample: null,
      fallback: null,
      error: null,
      privacy: this.primary.privacy,
      message: undefined,
    });
    const started = await this.startProvider(this.primary, run, false);
    if (!started && run === this.run) return this.snapshotValue;
    if (this.calibrateOnStart && run === this.run && this.active === this.primary) {
      void this.calibrate().catch(() => {
        // The status/error channel carries the failure; callers may also invoke
        // calibrate() explicitly when they need to await it.
      });
    }
    return this.snapshotValue;
  }

  async stop(publish = true): Promise<void> {
    ++this.run;
    this.abortController?.abort();
    this.abortController = null;
    this.rejectCalibration(new HeadTrackingError("aborted", "Calibration was cancelled."));
    const active = this.active;
    this.active = null;
    this.switchingToFallback = false;
    if (active) await active.stop();
    this.smoother.reset();
    this.zones.reset();
    if (publish) {
      this.patch({
        status: "stopped",
        activeProviderId: null,
        sample: null,
        message: undefined,
      });
    }
  }

  async pause(): Promise<void> {
    if (!this.active || this.snapshotValue.status === "paused") return;
    await this.active.pause?.();
    this.patch({ status: "paused", message: "Head tracking is paused." });
  }

  async resume(): Promise<void> {
    if (!this.active || this.snapshotValue.status !== "paused") return;
    await this.active.resume?.();
    this.patch({
      status: this.snapshotValue.fallback?.active ? "fallback" : "tracking",
      message: this.snapshotValue.fallback?.active
        ? "Using keyboard/pointer head-pose fallback."
        : undefined,
    });
  }

  calibrate(): Promise<CalibrationResult> {
    if (!this.active) {
      return Promise.reject(
        new HeadTrackingError("provider-unavailable", "Start head tracking before calibration."),
      );
    }
    this.rejectCalibration(new HeadTrackingError("aborted", "Calibration was restarted."));
    this.calibrator = new HeadPoseCalibrator(this.calibrationOptions);
    this.calibrator.begin(this.now());
    this.patch({ status: "calibrating", error: null, message: "Face forward and hold still." });
    return new Promise<CalibrationResult>((resolve, reject) => {
      this.calibrationPromise = { resolve, reject };
      this.calibrationTimer = setTimeout(() => {
        const error = new HeadTrackingError(
          "calibration-failed",
          "Calibration failed: keep your face visible and hold a stable neutral pose.",
        );
        this.rejectCalibration(error);
        this.patch({
          status: this.snapshotValue.fallback?.active ? "fallback" : "tracking",
          error,
          message: error.message,
        });
      }, this.calibrationTimeoutMs);
    });
  }

  setNeutralYaw(neutralYawDeg: number): void {
    if (!Number.isFinite(neutralYawDeg)) {
      throw new HeadTrackingError("invalid-observation", "Neutral yaw must be finite.");
    }
    this.smoother.reset();
    this.zones.reset();
    this.patch({ calibrated: true, neutralYawDeg });
  }

  clearCalibration(): void {
    this.rejectCalibration(new HeadTrackingError("aborted", "Calibration was cleared."));
    this.smoother.reset();
    this.zones.reset();
    this.patch({ calibrated: false, neutralYawDeg: 0 });
  }

  private async startProvider(
    provider: HeadTrackingProvider,
    run: number,
    isFallback: boolean,
  ): Promise<boolean> {
    try {
      if (!(await provider.isSupported())) {
        throw new HeadTrackingError(
          "provider-unavailable",
          `${provider.id} is not supported in this environment.`,
        );
      }
      if (run !== this.run) return false;
      const abortController = new AbortController();
      this.abortController = abortController;
      this.active = provider;
      this.patch({
        status: "starting",
        activeProviderId: provider.id,
        privacy: provider.privacy,
        error: null,
      });
      await provider.start({
        signal: abortController.signal,
        onObservation: (observation) => {
          if (run === this.run && provider === this.active) this.handleObservation(observation);
        },
        onStatus: (event) => {
          if (run === this.run && provider === this.active) this.handleProviderStatus(event, isFallback);
        },
        onError: (error) => {
          if (run === this.run && provider === this.active) {
            void this.handleProviderRuntimeError(error, provider, run);
          }
        },
      });
      if (run !== this.run) {
        await provider.stop();
        return false;
      }
      this.patch({
        status: isFallback ? "fallback" : "tracking",
        message: isFallback ? "Using keyboard/pointer head-pose fallback." : undefined,
      });
      return true;
    } catch (cause) {
      const error = normalizeProviderError(cause);
      if (run !== this.run) return false;
      if (!isFallback) {
        const fallbackResult = await this.tryFallback(provider, error, run);
        if (fallbackResult === "started") return true;
        if (fallbackResult === "failed") return false;
      }
      const status = error.code === "permission-denied"
        ? "permission-denied"
        : error.code === "provider-unavailable"
          ? "unavailable"
          : "error";
      this.patch({ status, error, message: error.message });
      return false;
    }
  }

  private handleObservation(observation: HeadPoseObservation): void {
    if (
      !Number.isFinite(observation.timestampMs) ||
      !Number.isFinite(observation.yawDeg) ||
      !Number.isFinite(observation.confidence) ||
      typeof observation.faceDetected !== "boolean" ||
      observation.confidence < 0 ||
      observation.confidence > 1
    ) {
      this.patch({
        sample: null,
        error: new HeadTrackingError("invalid-observation", "Provider returned invalid head-pose data."),
      });
      return;
    }
    if (!observation.faceDetected) {
      // Never expose a stale pose as current input: downstream scoring must not
      // count scan coverage while the face is absent.
      if (this.snapshotValue.status === "no-face" && this.snapshotValue.sample === null) return;
      this.patch({ status: "no-face", sample: null, message: "No face is currently visible." });
      return;
    }

    if (this.calibrator) {
      const result = this.calibrator.add(observation);
      if (result) this.completeCalibration(result);
    }

    const rawYawDeg = observation.yawDeg * (this.invertYaw ? -1 : 1);
    const neutralYawDeg = this.snapshotValue.neutralYawDeg;
    const calibratedYawDeg = rawYawDeg - neutralYawDeg;
    const smoothedYawDeg = this.smoother.update(calibratedYawDeg, observation.timestampMs);
    const zone = this.zones.update(smoothedYawDeg);
    this.patch({
      status: this.calibrator
        ? "calibrating"
        : this.snapshotValue.fallback?.active
          ? "fallback"
          : "tracking",
      sample: {
        ...observation,
        yawDeg: smoothedYawDeg,
        providerId: this.active?.id ?? "unknown",
        rawYawDeg,
        neutralYawDeg,
        calibratedYawDeg,
        smoothedYawDeg,
        zone,
        calibrated: this.snapshotValue.calibrated,
      },
      error: null,
      message: this.calibrator
        ? "Face forward and hold still."
        : this.snapshotValue.fallback?.active
          ? "Using keyboard/pointer head-pose fallback."
          : undefined,
    });
  }

  private handleProviderStatus(event: ProviderStatusEvent, isFallback: boolean): void {
    if (this.calibrator && event.status !== "no-face") return;
    const nextStatus = isFallback && event.status === "tracking" ? "fallback" : event.status;
    if (this.snapshotValue.status === nextStatus && this.snapshotValue.message === event.message) return;
    this.patch({
      status: nextStatus,
      message: event.message,
    });
  }

  private async handleProviderRuntimeError(
    error: HeadTrackingError,
    provider: HeadTrackingProvider,
    run: number,
  ): Promise<void> {
    // A provider may report the same terminal failure from several in-flight
    // callbacks. The first callback owns the atomic fallback transition.
    if (this.switchingToFallback) return;
    const fallbackResult = await this.tryFallback(provider, error, run);
    if (fallbackResult !== "not-attempted") return;
    this.patch({ status: "error", error, message: error.message });
  }

  private async tryFallback(
    failedProvider: HeadTrackingProvider,
    error: HeadTrackingError,
    run: number,
  ): Promise<"started" | "failed" | "not-attempted"> {
    if (
      !this.autoFallback ||
      !this.fallback ||
      failedProvider === this.fallback ||
      this.switchingToFallback ||
      run !== this.run
    ) {
      return "not-attempted";
    }
    this.switchingToFallback = true;
    const reason = fallbackReason(error);
    this.abortController?.abort();
    await failedProvider.stop();
    if (run !== this.run) return "failed";
    this.patch({
      status: "fallback",
      fallback: {
        active: true,
        reason,
        fromProviderId: failedProvider.id,
        toProviderId: this.fallback.id,
      },
      error,
      message: "Camera tracking is unavailable; using keyboard/pointer controls.",
    });
    const started = await this.startProvider(this.fallback, run, true);
    this.switchingToFallback = false;
    if (!started && this.snapshotValue.fallback) {
      this.patch({ fallback: { ...this.snapshotValue.fallback, active: false } });
    }
    return started ? "started" : "failed";
  }

  private completeCalibration(result: CalibrationResult): void {
    const neutralYawDeg = result.neutralYawDeg * (this.invertYaw ? -1 : 1);
    this.calibrator = null;
    if (this.calibrationTimer !== null) clearTimeout(this.calibrationTimer);
    this.calibrationTimer = null;
    const pending = this.calibrationPromise;
    this.calibrationPromise = null;
    this.smoother.reset();
    this.zones.reset();
    this.patch({
      calibrated: true,
      neutralYawDeg,
      status: this.snapshotValue.fallback?.active ? "fallback" : "tracking",
      error: null,
      message: this.snapshotValue.fallback?.active
        ? "Using keyboard/pointer head-pose fallback."
        : undefined,
    });
    pending?.resolve({ ...result, neutralYawDeg });
  }

  private rejectCalibration(error: HeadTrackingError): void {
    this.calibrator = null;
    if (this.calibrationTimer !== null) clearTimeout(this.calibrationTimer);
    this.calibrationTimer = null;
    const pending = this.calibrationPromise;
    this.calibrationPromise = null;
    pending?.reject(error);
  }

  private patch(patch: Partial<HeadTrackingSnapshot>): void {
    this.snapshotValue = Object.freeze({ ...this.snapshotValue, ...patch });
    for (const listener of this.listeners) listener(this.snapshotValue);
  }
}

function normalizeProviderError(cause: unknown): HeadTrackingError {
  if (cause instanceof HeadTrackingError) return cause;
  return new HeadTrackingError("runtime-error", "Head tracking failed to start.", { cause });
}

function fallbackReason(error: HeadTrackingError): HeadTrackingFallbackReason {
  if (error.code === "permission-denied") return "permission-denied";
  if (error.code === "provider-unavailable") return "provider-unavailable";
  if (
    error.code === "camera-in-use" ||
    error.code === "camera-not-found" ||
    error.code === "camera-unavailable"
  ) {
    return "camera-unavailable";
  }
  if (error.code === "runtime-error") return "runtime-error";
  return "initialization-failed";
}

function defaultNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}
