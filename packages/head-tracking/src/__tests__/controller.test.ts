import { afterEach, describe, expect, it, vi } from "vitest";
import { HeadTrackingController } from "../controller";
import {
  CAMERA_HEAD_POSE_PRIVACY,
  HeadTrackingError,
  SYNTHETIC_HEAD_POSE_PRIVACY,
  type HeadPoseObservation,
  type HeadTrackingProvider,
  type HeadTrackingProviderContext,
} from "../types";

class TestProvider implements HeadTrackingProvider {
  readonly id: string;
  readonly requiresPermission: boolean;
  readonly privacy;
  context: HeadTrackingProviderContext | null = null;
  startError: HeadTrackingError | null = null;

  constructor(id: string, camera = false) {
    this.id = id;
    this.requiresPermission = camera;
    this.privacy = camera ? CAMERA_HEAD_POSE_PRIVACY : SYNTHETIC_HEAD_POSE_PRIVACY;
  }

  isSupported(): boolean {
    return true;
  }

  async start(context: HeadTrackingProviderContext): Promise<void> {
    if (this.startError) throw this.startError;
    this.context = context;
    context.onStatus({ status: "tracking" });
  }

  stop(): void {
    this.context = null;
  }

  emit(observation: HeadPoseObservation): void {
    this.context?.onObservation(observation);
  }
}

class DeferredProvider extends TestProvider {
  release: (() => void) | null = null;

  override async start(context: HeadTrackingProviderContext): Promise<void> {
    this.context = context;
    await new Promise<void>((resolve) => {
      this.release = resolve;
    });
    context.onStatus({ status: "tracking" });
  }
}

describe("HeadTrackingController", () => {
  afterEach(() => vi.useRealTimers());

  it("calibrates, normalizes, smooths and classifies observations", async () => {
    const provider = new TestProvider("test");
    const controller = new HeadTrackingController({
      provider,
      calibrateOnStart: false,
      now: () => 0,
      calibration: { durationMs: 100, minSamples: 3 },
      smoothing: { alpha: 1 },
      zones: { centerMaxDeg: 10, farMinDeg: 30, hysteresisDeg: 0 },
    });
    await controller.start();
    const calibration = controller.calibrate();
    provider.emit({ yawDeg: 5, timestampMs: 0, confidence: 1, faceDetected: true });
    provider.emit({ yawDeg: 5.2, timestampMs: 50, confidence: 1, faceDetected: true });
    provider.emit({ yawDeg: 4.8, timestampMs: 100, confidence: 1, faceDetected: true });
    await expect(calibration).resolves.toMatchObject({ neutralYawDeg: 5 });
    provider.emit({ yawDeg: 25, timestampMs: 150, confidence: 1, faceDetected: true });

    expect(controller.snapshot.calibrated).toBe(true);
    expect(controller.snapshot.sample?.calibratedYawDeg).toBeCloseTo(20);
    expect(controller.snapshot.sample?.zone).toBe("right");
  });

  it("falls back after camera permission is denied", async () => {
    const camera = new TestProvider("camera", true);
    camera.startError = new HeadTrackingError("permission-denied", "Denied");
    const fallback = new TestProvider("fallback");
    const controller = new HeadTrackingController({ provider: camera, fallbackProvider: fallback });

    await controller.start();

    expect(controller.snapshot.status).toBe("fallback");
    expect(controller.snapshot.activeProviderId).toBe("fallback");
    expect(controller.snapshot.fallback).toMatchObject({
      active: true,
      reason: "permission-denied",
      fromProviderId: "camera",
      toProviderId: "fallback",
    });
    expect(controller.snapshot.privacy.usesCamera).toBe(false);
    expect(controller.snapshot.privacy.isEyeTracking).toBe(false);
  });

  it("clears stale pose when the face disappears and recovers", async () => {
    const provider = new TestProvider("test");
    const controller = new HeadTrackingController({ provider, calibrateOnStart: false });
    await controller.start();
    provider.emit({ yawDeg: 20, timestampMs: 1, confidence: 1, faceDetected: true });
    expect(controller.snapshot.sample).not.toBeNull();

    provider.emit({ yawDeg: 0, timestampMs: 2, confidence: 0, faceDetected: false });
    expect(controller.snapshot.status).toBe("no-face");
    expect(controller.snapshot.sample).toBeNull();

    provider.emit({ yawDeg: -20, timestampMs: 3, confidence: 0.8, faceDetected: true });
    expect(controller.snapshot.status).toBe("tracking");
    expect(controller.snapshot.sample?.faceDetected).toBe(true);
  });

  it("rejects confidence outside the normalized range", async () => {
    const provider = new TestProvider("test");
    const controller = new HeadTrackingController({ provider, calibrateOnStart: false });
    await controller.start();
    provider.emit({ yawDeg: 5, timestampMs: 1, confidence: 1.1, faceDetected: true });
    expect(controller.snapshot.sample).toBeNull();
    expect(controller.snapshot.error?.code).toBe("invalid-observation");
  });

  it("keeps the fallback transition atomic across duplicate runtime errors", async () => {
    const camera = new TestProvider("camera", true);
    const fallback = new DeferredProvider("fallback");
    const controller = new HeadTrackingController({
      provider: camera,
      fallbackProvider: fallback,
      calibrateOnStart: false,
    });
    await controller.start();
    const error = new HeadTrackingError("runtime-error", "inference failed");
    camera.context?.onError(error);
    camera.context?.onError(error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.snapshot.status).not.toBe("error");
    fallback.release?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.snapshot.status).toBe("fallback");
  });

  it("times out unstable calibration with an explicit status", async () => {
    vi.useFakeTimers();
    const provider = new TestProvider("test");
    const controller = new HeadTrackingController({
      provider,
      calibrateOnStart: false,
      now: () => 0,
      calibration: { maxDurationMs: 500, minSamples: 3 },
    });
    await controller.start();
    const expectation = expect(controller.calibrate()).rejects.toMatchObject({
      code: "calibration-failed",
    });
    await vi.advanceTimersByTimeAsync(500);
    await expectation;
    expect(controller.snapshot.status).toBe("tracking");
    expect(controller.snapshot.error?.code).toBe("calibration-failed");
  });
});
