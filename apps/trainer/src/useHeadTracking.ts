import {
  createTasksVisionLoader,
  HeadTrackingController,
  MediaPipeHeadTrackingProvider,
  type HeadTrackingSnapshot,
} from '@perception/head-tracking';
import { useEffect, useRef, useState } from 'react';

const idleSnapshot: Pick<HeadTrackingSnapshot, 'status' | 'sample' | 'calibrated' | 'message'> = {
  status: 'idle', sample: null, calibrated: false, message: undefined,
};

/** Starts the camera only after the user explicitly enables it for this session. */
export function applyCameraYawDirection(yaw: number, inverted: boolean): number {
  return inverted ? -yaw : yaw;
}

export function useHeadTracking(enabled: boolean, invertYaw: boolean, onYaw: (yaw: number) => void) {
  const [snapshot, setSnapshot] = useState(idleSnapshot);
  const onYawRef = useRef(onYaw);
  const invertYawRef = useRef(invertYaw);
  onYawRef.current = onYaw;
  invertYawRef.current = invertYaw;

  useEffect(() => {
    if (!enabled) {
      setSnapshot(idleSnapshot);
      return;
    }

    const provider = new MediaPipeHeadTrackingProvider({
      loadRuntime: createTasksVisionLoader({
        importModule: () => import('@mediapipe/tasks-vision'),
        wasmRoot: `${import.meta.env.BASE_URL}mediapipe/wasm`,
        modelAssetPath: `${import.meta.env.BASE_URL}models/face_landmarker.task`,
        delegate: 'GPU',
      }),
      mirrorYaw: true,
      maxConsecutiveErrors: 3,
    });
    const controller = new HeadTrackingController({
      provider,
      autoFallback: false,
      calibrateOnStart: true,
      calibration: { minSamples: 12, maxDurationMs: 5_000, maxSpreadDeg: 7 },
      smoothing: { alpha: .22, responsiveness: .62, resetAfterMs: 450, maxVelocityDegPerSecond: 420 },
      zones: { centerMaxDeg: 12, farMinDeg: 36, hysteresisDeg: 4 },
    });
    const unsubscribe = controller.subscribe((next) => {
      setSnapshot({ status: next.status, sample: next.sample, calibrated: next.calibrated, message: next.message });
      if (next.sample && next.sample.confidence >= .55) {
        onYawRef.current(applyCameraYawDirection(next.sample.smoothedYawDeg, invertYawRef.current));
      }
    });
    void controller.start();

    return () => {
      unsubscribe();
      void controller.stop();
    };
  }, [enabled]);

  return snapshot;
}
