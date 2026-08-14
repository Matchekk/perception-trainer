import {
  HeadTrackingError,
  SYNTHETIC_HEAD_POSE_PRIVACY,
  type HeadTrackingProvider,
  type HeadTrackingProviderContext,
} from "../types";

interface EventTargetLike {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}

interface PointerTargetLike extends EventTargetLike {
  getBoundingClientRect?: () => { left: number; width: number };
}

export interface MockHeadTrackingProviderOptions {
  readonly id?: string;
  readonly keyboardTarget?: EventTargetLike | null;
  readonly pointerTarget?: PointerTargetLike | null;
  readonly keyboardEnabled?: boolean;
  readonly pointerEnabled?: boolean;
  readonly keyboardStepDeg?: number;
  readonly maxYawDeg?: number;
  readonly pointerRangeDeg?: number;
  readonly centerOnKeyRelease?: boolean;
  readonly preventDefault?: boolean;
  readonly now?: () => number;
}

/**
 * Accessible synthetic provider used both as a no-camera fallback and for tests.
 * Arrow/A/D keys nudge the pose; pointer position maps across the configured range.
 */
export class MockHeadTrackingProvider implements HeadTrackingProvider {
  readonly id: string;
  readonly privacy = SYNTHETIC_HEAD_POSE_PRIVACY;
  readonly requiresPermission = false;

  private readonly options: Required<
    Pick<
      MockHeadTrackingProviderOptions,
      | "keyboardEnabled"
      | "pointerEnabled"
      | "keyboardStepDeg"
      | "maxYawDeg"
      | "pointerRangeDeg"
      | "centerOnKeyRelease"
      | "preventDefault"
    >
  > &
    MockHeadTrackingProviderOptions;
  private context: HeadTrackingProviderContext | null = null;
  private yawDeg = 0;
  private paused = false;

  constructor(options: MockHeadTrackingProviderOptions = {}) {
    this.id = options.id ?? "mock-head-pose";
    this.options = {
      ...options,
      keyboardEnabled: options.keyboardEnabled ?? true,
      pointerEnabled: options.pointerEnabled ?? true,
      keyboardStepDeg: Math.max(1, options.keyboardStepDeg ?? 8),
      maxYawDeg: Math.max(5, options.maxYawDeg ?? 55),
      pointerRangeDeg: Math.max(5, options.pointerRangeDeg ?? 50),
      centerOnKeyRelease: options.centerOnKeyRelease ?? false,
      preventDefault: options.preventDefault ?? true,
    };
  }

  isSupported(): boolean {
    return true;
  }

  async start(context: HeadTrackingProviderContext): Promise<void> {
    await this.stop();
    if (context.signal.aborted) {
      throw new HeadTrackingError("aborted", "Mock head tracking was aborted.");
    }
    this.context = context;
    this.paused = false;
    this.keyboardTarget?.addEventListener("keydown", this.handleKeyDown);
    this.keyboardTarget?.addEventListener("keyup", this.handleKeyUp);
    this.pointerTarget?.addEventListener("pointermove", this.handlePointerMove);
    context.signal.addEventListener("abort", this.handleAbort, { once: true });
    context.onStatus({ status: "tracking" });
    this.emit();
  }

  async stop(): Promise<void> {
    this.keyboardTarget?.removeEventListener("keydown", this.handleKeyDown);
    this.keyboardTarget?.removeEventListener("keyup", this.handleKeyUp);
    this.pointerTarget?.removeEventListener("pointermove", this.handlePointerMove);
    this.context?.signal.removeEventListener("abort", this.handleAbort);
    this.context = null;
    this.paused = false;
  }

  pause(): void {
    if (!this.context || this.paused) return;
    this.paused = true;
    this.context.onStatus({ status: "paused" });
  }

  resume(): void {
    if (!this.context || !this.paused) return;
    this.paused = false;
    this.context.onStatus({ status: "tracking" });
    this.emit();
  }

  setYaw(yawDeg: number): void {
    if (!Number.isFinite(yawDeg)) return;
    this.yawDeg = clamp(yawDeg, -this.options.maxYawDeg, this.options.maxYawDeg);
    this.emit();
  }

  nudge(deltaDeg: number): void {
    this.setYaw(this.yawDeg + deltaDeg);
  }

  center(): void {
    this.setYaw(0);
  }

  private get keyboardTarget(): EventTargetLike | null {
    if (this.options.keyboardTarget !== undefined) return this.options.keyboardTarget;
    return typeof window === "undefined" ? null : window;
  }

  private get pointerTarget(): PointerTargetLike | null {
    if (this.options.pointerTarget !== undefined) return this.options.pointerTarget;
    return typeof window === "undefined" ? null : window;
  }

  private readonly handleAbort = (): void => {
    void this.stop();
  };

  private readonly handleKeyDown = (event: Event): void => {
    const keyboardEvent = event as KeyboardEvent;
    const direction = keyDirection(keyboardEvent.key);
    if (!direction || !this.options.keyboardEnabled) return;
    if (this.options.preventDefault) keyboardEvent.preventDefault();
    this.nudge(direction * this.options.keyboardStepDeg);
  };

  private readonly handleKeyUp = (event: Event): void => {
    const keyboardEvent = event as KeyboardEvent;
    if (!keyDirection(keyboardEvent.key) || !this.options.centerOnKeyRelease) return;
    this.center();
  };

  private readonly handlePointerMove = (event: Event): void => {
    if (!this.options.pointerEnabled) return;
    const pointerEvent = event as PointerEvent;
    const rect = this.pointerTarget?.getBoundingClientRect?.();
    const left = rect?.left ?? 0;
    const width = rect?.width ?? (typeof window === "undefined" ? 1 : window.innerWidth);
    if (!Number.isFinite(pointerEvent.clientX) || width <= 0) return;
    const normalized = clamp(((pointerEvent.clientX - left) / width) * 2 - 1, -1, 1);
    this.setYaw(normalized * this.options.pointerRangeDeg);
  };

  private emit(): void {
    if (!this.context || this.paused || this.context.signal.aborted) return;
    this.context.onObservation({
      yawDeg: this.yawDeg,
      timestampMs: this.options.now?.() ?? defaultNow(),
      confidence: 1,
      faceDetected: true,
    });
  }
}

function keyDirection(key: string): -1 | 0 | 1 {
  const normalized = key.toLowerCase();
  if (normalized === "arrowleft" || normalized === "a") return -1;
  if (normalized === "arrowright" || normalized === "d") return 1;
  return 0;
}

function defaultNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

