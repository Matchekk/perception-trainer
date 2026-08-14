import {
  CAMERA_HEAD_POSE_PRIVACY,
  HeadTrackingError,
  type HeadTrackingErrorCode,
  type HeadTrackingProvider,
  type HeadTrackingProviderContext,
} from "../types";

export interface MatrixLike {
  readonly data: readonly number[] | Float32Array;
  readonly rows?: number;
  readonly columns?: number;
}

export interface NormalizedLandmarkLike {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface FaceLandmarkerResultLike {
  readonly facialTransformationMatrixes?: readonly MatrixLike[];
  readonly faceLandmarks?: readonly (readonly NormalizedLandmarkLike[])[];
}

export interface FaceLandmarkerLike {
  detectForVideo(video: unknown, timestampMs: number): FaceLandmarkerResultLike;
  close?(): void;
}

export interface MediaPipeFaceLandmarkerRuntime {
  createFaceLandmarker(): Promise<FaceLandmarkerLike>;
}

export type MediaPipeRuntimeLoader = () => Promise<MediaPipeFaceLandmarkerRuntime>;

export interface TasksVisionModuleLike {
  readonly FilesetResolver: {
    forVisionTasks(wasmRoot: string): Promise<unknown>;
  };
  readonly FaceLandmarker: {
    createFromOptions(fileset: unknown, options: unknown): Promise<FaceLandmarkerLike>;
  };
}

export interface TasksVisionLoaderOptions {
  /** Usually `() => import("@mediapipe/tasks-vision")`; invoked only on start. */
  readonly importModule: () => Promise<unknown>;
  readonly wasmRoot: string;
  readonly modelAssetPath: string;
  readonly delegate?: "CPU" | "GPU";
  readonly minFaceDetectionConfidence?: number;
  readonly minFacePresenceConfidence?: number;
  readonly minTrackingConfidence?: number;
}

/**
 * Builds a lazy runtime without introducing a static @mediapipe dependency.
 * The application controls when and how the optional package is imported.
 */
export function createTasksVisionLoader(options: TasksVisionLoaderOptions): MediaPipeRuntimeLoader {
  return async () => {
    const imported = await options.importModule();
    if (!isTasksVisionModule(imported)) {
      throw new HeadTrackingError(
        "model-load-failed",
        "The loaded module does not expose MediaPipe FaceLandmarker APIs.",
      );
    }
    const module = imported;
    return {
      createFaceLandmarker: async () => {
        const fileset = await module.FilesetResolver.forVisionTasks(options.wasmRoot);
        return module.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: options.modelAssetPath,
            delegate: options.delegate ?? "GPU",
          },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFacialTransformationMatrixes: true,
          outputFaceBlendshapes: false,
          minFaceDetectionConfidence: options.minFaceDetectionConfidence ?? 0.55,
          minFacePresenceConfidence: options.minFacePresenceConfidence ?? 0.55,
          minTrackingConfidence: options.minTrackingConfidence ?? 0.55,
        });
      },
    };
  };
}

function isTasksVisionModule(value: unknown): value is TasksVisionModuleLike {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<TasksVisionModuleLike>;
  return typeof candidate.FilesetResolver?.forVisionTasks === "function" &&
    typeof candidate.FaceLandmarker?.createFromOptions === "function";
}

interface MediaStreamLike {
  getTracks(): readonly { stop(): void }[];
}

interface VideoLike {
  srcObject: unknown;
  muted: boolean;
  playsInline: boolean;
  readyState: number;
  videoWidth: number;
  play(): Promise<void>;
  pause(): void;
}

interface MediaDevicesLike {
  getUserMedia(constraints: unknown): Promise<MediaStreamLike>;
}

export interface MediaPipeHeadTrackingProviderOptions {
  readonly id?: string;
  readonly loadRuntime: MediaPipeRuntimeLoader;
  readonly video?: VideoLike;
  readonly createVideo?: () => VideoLike;
  readonly mediaDevices?: MediaDevicesLike;
  readonly mediaConstraints?: unknown;
  readonly mirrorYaw?: boolean;
  readonly matrixLayout?: "column-major" | "row-major";
  readonly extractYaw?: (result: FaceLandmarkerResultLike) => number | null;
  readonly now?: () => number;
  readonly requestFrame?: (callback: () => void) => number;
  readonly cancelFrame?: (handle: number) => void;
  /** Pause and surface a terminal runtime error after this many consecutive failures. */
  readonly maxConsecutiveErrors?: number;
}

/** MediaPipe webcam adapter. The model and camera are loaded only on start(). */
export class MediaPipeHeadTrackingProvider implements HeadTrackingProvider {
  readonly id: string;
  readonly privacy = CAMERA_HEAD_POSE_PRIVACY;
  readonly requiresPermission = true;

  private readonly options: MediaPipeHeadTrackingProviderOptions;
  private context: HeadTrackingProviderContext | null = null;
  private stream: MediaStreamLike | null = null;
  private video: VideoLike | null = null;
  private landmarker: FaceLandmarkerLike | null = null;
  private frameHandle: number | null = null;
  private paused = false;
  private processingFrame = false;
  private consecutiveErrors = 0;

  constructor(options: MediaPipeHeadTrackingProviderOptions) {
    this.id = options.id ?? "mediapipe-head-pose";
    this.options = options;
  }

  isSupported(): boolean {
    return Boolean(this.options.mediaDevices ?? defaultMediaDevices()) &&
      Boolean(this.options.video || this.options.createVideo || canCreateVideo());
  }

  async start(context: HeadTrackingProviderContext): Promise<void> {
    await this.stop();
    this.context = context;
    if (context.signal.aborted) throw abortedError();
    if (!this.isSupported()) {
      throw new HeadTrackingError(
        "provider-unavailable",
        "Camera head tracking is not supported in this environment.",
      );
    }

    try {
      context.onStatus({ status: "requesting-permission" });
      const mediaDevices = this.options.mediaDevices ?? defaultMediaDevices();
      if (!mediaDevices) throw new Error("navigator.mediaDevices is unavailable");
      this.stream = await mediaDevices.getUserMedia(
        this.options.mediaConstraints ?? {
          audio: false,
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        },
      );
      if (context.signal.aborted) throw abortedError();

      context.onStatus({ status: "initializing" });
      this.video = this.options.video ?? this.options.createVideo?.() ?? createDefaultVideo();
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.srcObject = this.stream;
      await this.video.play();
      try {
        const runtime = await this.options.loadRuntime();
        if (context.signal.aborted) throw abortedError();
        this.landmarker = await runtime.createFaceLandmarker();
      } catch (cause) {
        if (cause instanceof HeadTrackingError) throw cause;
        throw new HeadTrackingError(
          "model-load-failed",
          "The optional head-pose model could not be loaded.",
          { cause },
        );
      }
      if (context.signal.aborted) throw abortedError();
      this.paused = false;
      context.signal.addEventListener("abort", this.handleAbort, { once: true });
      context.onStatus({ status: "tracking" });
      this.scheduleFrame();
    } catch (cause) {
      const error = normalizeCameraError(cause);
      await this.stop();
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (this.frameHandle !== null) this.cancelFrame(this.frameHandle);
    this.frameHandle = null;
    this.context?.signal.removeEventListener("abort", this.handleAbort);
    this.landmarker?.close?.();
    this.landmarker = null;
    this.video?.pause();
    if (this.video) this.video.srcObject = null;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.video = null;
    this.context = null;
    this.paused = false;
    this.processingFrame = false;
    this.consecutiveErrors = 0;
  }

  pause(): void {
    if (!this.context || this.paused) return;
    this.paused = true;
    this.context.onStatus({ status: "paused" });
  }

  resume(): void {
    if (!this.context || !this.paused) return;
    this.paused = false;
    this.consecutiveErrors = 0;
    this.context.onStatus({ status: "tracking" });
  }

  private readonly handleAbort = (): void => {
    void this.stop();
  };

  private scheduleFrame(): void {
    if (!this.context || this.context.signal.aborted) return;
    this.frameHandle = this.requestFrame(this.processFrame);
  }

  private readonly processFrame = (): void => {
    this.frameHandle = null;
    const context = this.context;
    const video = this.video;
    const landmarker = this.landmarker;
    if (!context || !video || !landmarker || context.signal.aborted) return;
    if (!this.paused && !this.processingFrame && video.readyState >= 2 && video.videoWidth > 0) {
      this.processingFrame = true;
      const timestampMs = this.options.now?.() ?? defaultNow();
      try {
        const result = landmarker.detectForVideo(video, timestampMs);
        this.consecutiveErrors = 0;
        const extracted = this.options.extractYaw?.(result) ?? extractMediaPipeYaw(
          result,
          this.options.matrixLayout ?? "column-major",
        );
        const yawDeg = extracted === null ? null : extracted * (this.options.mirrorYaw ? -1 : 1);
        if (yawDeg === null || !Number.isFinite(yawDeg)) {
          context.onStatus({ status: "no-face", message: "No face is currently visible." });
          context.onObservation({ yawDeg: 0, timestampMs, confidence: 0, faceDetected: false });
        } else {
          context.onStatus({ status: "tracking" });
          context.onObservation({ yawDeg, timestampMs, confidence: 1, faceDetected: true });
        }
      } catch (cause) {
        this.consecutiveErrors += 1;
        if (this.consecutiveErrors >= Math.max(1, this.options.maxConsecutiveErrors ?? 3)) {
          this.paused = true;
          context.onError(
            new HeadTrackingError("runtime-error", "Head-pose inference repeatedly failed.", { cause }),
          );
          void this.stop();
          return;
        }
      } finally {
        this.processingFrame = false;
      }
    }
    this.scheduleFrame();
  };

  private requestFrame(callback: () => void): number {
    if (this.options.requestFrame) return this.options.requestFrame(callback);
    if (typeof requestAnimationFrame !== "undefined") return requestAnimationFrame(callback);
    return setTimeout(callback, 16) as unknown as number;
  }

  private cancelFrame(handle: number): void {
    if (this.options.cancelFrame) this.options.cancelFrame(handle);
    else if (typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(handle);
    else clearTimeout(handle);
  }
}

export function extractMediaPipeYaw(
  result: FaceLandmarkerResultLike,
  layout: "column-major" | "row-major" = "column-major",
): number | null {
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  if (matrix && matrix.length >= 11) {
    const sinComponent = layout === "column-major" ? matrix[8] : matrix[2];
    const cosComponent = matrix[0];
    if (Number.isFinite(sinComponent) && Number.isFinite(cosComponent)) {
      return (Math.atan2(sinComponent!, cosComponent!) * 180) / Math.PI;
    }
  }

  // Degraded fallback for runtimes without transformation matrices. It is only
  // an approximation and intentionally remains head pose, never gaze.
  const landmarks = result.faceLandmarks?.[0];
  const leftCheek = landmarks?.[234];
  const rightCheek = landmarks?.[454];
  const nose = landmarks?.[1];
  if (!leftCheek || !rightCheek || !nose) return null;
  const halfWidth = Math.abs(rightCheek.x - leftCheek.x) / 2;
  if (halfWidth < 0.001) return null;
  const midpoint = (leftCheek.x + rightCheek.x) / 2;
  const ratio = clamp((nose.x - midpoint) / halfWidth, -0.95, 0.95);
  return (Math.asin(ratio) * 180) / Math.PI;
}

function normalizeCameraError(cause: unknown): HeadTrackingError {
  if (cause instanceof HeadTrackingError) return cause;
  const name = typeof cause === "object" && cause && "name" in cause ? String(cause.name) : "";
  let code: HeadTrackingErrorCode = "camera-unavailable";
  let message = "The camera could not be started.";
  if (name === "NotAllowedError" || name === "SecurityError") {
    code = "permission-denied";
    message = "Camera permission was denied.";
  } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    code = "camera-not-found";
    message = "No suitable camera was found.";
  } else if (name === "NotReadableError" || name === "TrackStartError") {
    code = "camera-in-use";
    message = "The camera is unavailable or already in use.";
  }
  return new HeadTrackingError(code, message, { cause });
}

function defaultMediaDevices(): MediaDevicesLike | null {
  return typeof navigator === "undefined" ? null : (navigator.mediaDevices as MediaDevicesLike);
}

function canCreateVideo(): boolean {
  return typeof document !== "undefined" && typeof document.createElement === "function";
}

function createDefaultVideo(): VideoLike {
  if (!canCreateVideo()) throw new Error("A video element cannot be created.");
  return document.createElement("video") as VideoLike;
}

function defaultNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function abortedError(): HeadTrackingError {
  return new HeadTrackingError("aborted", "Head tracking was aborted.");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
