import { describe, expect, it } from "vitest";
import {
  MediaPipeHeadTrackingProvider,
  extractMediaPipeYaw,
} from "../providers/mediapipe-provider";

describe("extractMediaPipeYaw", () => {
  it("extracts yaw from a column-major transformation matrix", () => {
    const yaw = 30 * (Math.PI / 180);
    const data = [
      Math.cos(yaw), 0, -Math.sin(yaw), 0,
      0, 1, 0, 0,
      Math.sin(yaw), 0, Math.cos(yaw), 0,
      0, 0, 0, 1,
    ];
    expect(
      extractMediaPipeYaw({ facialTransformationMatrixes: [{ data }] }),
    ).toBeCloseTo(30, 5);
  });

  it("returns null when no face data exists", () => {
    expect(extractMediaPipeYaw({})).toBeNull();
  });

  it.each([
    ["NotAllowedError", "permission-denied"],
    ["NotFoundError", "camera-not-found"],
    ["NotReadableError", "camera-in-use"],
  ])("normalizes %s camera failures", async (name, expectedCode) => {
    const provider = new MediaPipeHeadTrackingProvider({
      loadRuntime: async () => ({ createFaceLandmarker: async () => ({ detectForVideo: () => ({}) }) }),
      createVideo: () => fakeVideo(),
      mediaDevices: {
        getUserMedia: async () => {
          throw Object.assign(new Error("camera failure"), { name });
        },
      },
    });
    const abort = new AbortController();
    await expect(
      provider.start({
        signal: abort.signal,
        onObservation: () => undefined,
        onStatus: () => undefined,
        onError: () => undefined,
      }),
    ).rejects.toMatchObject({ code: expectedCode });
  });

  it("acquires nothing before start and releases all camera resources on stop", async () => {
    let acquisitions = 0;
    let trackStops = 0;
    let landmarkCloses = 0;
    let cancelledHandle: number | null = null;
    const provider = new MediaPipeHeadTrackingProvider({
      loadRuntime: async () => ({
        createFaceLandmarker: async () => ({
          detectForVideo: () => ({}),
          close: () => { landmarkCloses += 1; },
        }),
      }),
      createVideo: () => fakeVideo(),
      mediaDevices: {
        getUserMedia: async () => {
          acquisitions += 1;
          return { getTracks: () => [{ stop: () => { trackStops += 1; } }] };
        },
      },
      requestFrame: () => 42,
      cancelFrame: (handle) => { cancelledHandle = handle; },
    });
    expect(acquisitions).toBe(0);
    const abort = new AbortController();
    await provider.start({
      signal: abort.signal,
      onObservation: () => undefined,
      onStatus: () => undefined,
      onError: () => undefined,
    });
    expect(acquisitions).toBe(1);
    await provider.stop();
    await provider.stop();
    expect(trackStops).toBe(1);
    expect(landmarkCloses).toBe(1);
    expect(cancelledHandle).toBe(42);
  });
});

function fakeVideo() {
  return {
    srcObject: null,
    muted: false,
    playsInline: false,
    readyState: 4,
    videoWidth: 640,
    play: async () => undefined,
    pause: () => undefined,
  };
}
