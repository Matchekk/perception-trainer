/**
 * Head pose is deliberately not gaze data. A camera can only provide an
 * approximate orientation of the user's head; it cannot tell what they see.
 */
export type HeadYawZone =
  | "far-left"
  | "left"
  | "center"
  | "right"
  | "far-right";

export type HeadTrackingStatus =
  | "idle"
  | "starting"
  | "requesting-permission"
  | "initializing"
  | "calibrating"
  | "tracking"
  | "no-face"
  | "paused"
  | "fallback"
  | "permission-denied"
  | "unavailable"
  | "error"
  | "stopped";

export type HeadTrackingErrorCode =
  | "permission-denied"
  | "camera-in-use"
  | "camera-not-found"
  | "camera-unavailable"
  | "model-load-failed"
  | "calibration-failed"
  | "provider-unavailable"
  | "invalid-observation"
  | "runtime-error"
  | "aborted";

export type HeadTrackingFallbackReason =
  | "permission-denied"
  | "camera-unavailable"
  | "provider-unavailable"
  | "initialization-failed"
  | "runtime-error";

export interface HeadTrackingPrivacy {
  /** Always false. Head pose must never be labelled or treated as eye tracking. */
  readonly isEyeTracking: false;
  /** Whether this provider reads camera frames. */
  readonly usesCamera: boolean;
  /** Whether processing happens on the user's device. */
  readonly processing: "on-device" | "synthetic";
  /** Providers in this package never persist or upload images. */
  readonly storesFrames: false;
  readonly transmitsFrames: false;
  readonly statement: string;
}

export const CAMERA_HEAD_POSE_PRIVACY: HeadTrackingPrivacy = Object.freeze({
  isEyeTracking: false,
  usesCamera: true,
  processing: "on-device",
  storesFrames: false,
  transmitsFrames: false,
  statement:
    "Approximate head orientation only — not eye tracking or gaze estimation. Camera frames are processed on-device and are neither stored nor transmitted.",
});

export const SYNTHETIC_HEAD_POSE_PRIVACY: HeadTrackingPrivacy = Object.freeze({
  isEyeTracking: false,
  usesCamera: false,
  processing: "synthetic",
  storesFrames: false,
  transmitsFrames: false,
  statement:
    "Synthetic head-orientation input for keyboard and pointer fallback. No camera or gaze data is used.",
});

export interface HeadPoseObservation {
  /** Approximate horizontal head rotation. Negative is left, positive is right. */
  readonly yawDeg: number;
  readonly timestampMs: number;
  readonly confidence: number;
  readonly faceDetected: boolean;
}

export interface HeadTrackingSample extends HeadPoseObservation {
  readonly providerId: string;
  readonly rawYawDeg: number;
  readonly neutralYawDeg: number;
  readonly calibratedYawDeg: number;
  readonly smoothedYawDeg: number;
  readonly zone: HeadYawZone;
  readonly calibrated: boolean;
}

export interface ProviderStatusEvent {
  readonly status: Extract<
    HeadTrackingStatus,
    | "requesting-permission"
    | "initializing"
    | "tracking"
    | "no-face"
    | "paused"
  >;
  readonly message?: string;
}

export interface HeadTrackingProviderContext {
  readonly signal: AbortSignal;
  readonly onObservation: (observation: HeadPoseObservation) => void;
  readonly onStatus: (event: ProviderStatusEvent) => void;
  readonly onError: (error: HeadTrackingError) => void;
}

export interface HeadTrackingProvider {
  readonly id: string;
  readonly privacy: HeadTrackingPrivacy;
  readonly requiresPermission: boolean;
  isSupported(): boolean | Promise<boolean>;
  start(context: HeadTrackingProviderContext): Promise<void>;
  stop(): void | Promise<void>;
  pause?(): void | Promise<void>;
  resume?(): void | Promise<void>;
}

export class HeadTrackingError extends Error {
  readonly code: HeadTrackingErrorCode;
  readonly recoverable: boolean;
  override readonly cause?: unknown;

  constructor(
    code: HeadTrackingErrorCode,
    message: string,
    options: { recoverable?: boolean; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "HeadTrackingError";
    this.code = code;
    this.recoverable = options.recoverable ?? true;
    this.cause = options.cause;
  }
}

export interface HeadTrackingFallbackState {
  readonly active: boolean;
  readonly reason: HeadTrackingFallbackReason;
  readonly fromProviderId: string;
  readonly toProviderId: string;
}

export interface HeadTrackingSnapshot {
  readonly status: HeadTrackingStatus;
  readonly activeProviderId: string | null;
  readonly sample: HeadTrackingSample | null;
  readonly calibrated: boolean;
  readonly neutralYawDeg: number;
  readonly fallback: HeadTrackingFallbackState | null;
  readonly error: HeadTrackingError | null;
  readonly privacy: HeadTrackingPrivacy;
  readonly message?: string;
}

export type HeadTrackingListener = (snapshot: HeadTrackingSnapshot) => void;
