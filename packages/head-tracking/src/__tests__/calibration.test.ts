import { describe, expect, it } from "vitest";
import { HeadPoseCalibrator, type CalibrationResult } from "../calibration";

describe("HeadPoseCalibrator", () => {
  it("uses a robust neutral median and ignores an outlier", () => {
    const calibrator = new HeadPoseCalibrator({
      durationMs: 100,
      minSamples: 5,
      maxSpreadDeg: 4,
    });
    calibrator.begin(0);
    const values = [4, 4.2, 3.9, 45, 4.1, 4];
    let result: CalibrationResult | null = null;
    values.forEach((yawDeg, index) => {
      result = calibrator.add({
        yawDeg,
        timestampMs: index * 25,
        confidence: 0.9,
        faceDetected: true,
      });
    });

    expect(result).not.toBeNull();
    expect(result!.neutralYawDeg).toBeCloseTo(4, 1);
    expect(result!.sampleCount).toBe(5);
  });

  it("rejects low-confidence and missing-face observations", () => {
    const calibrator = new HeadPoseCalibrator({ durationMs: 100, minSamples: 3 });
    calibrator.begin(0);
    expect(
      calibrator.add({ yawDeg: 2, timestampMs: 200, confidence: 0.1, faceDetected: true }),
    ).toBeNull();
    expect(
      calibrator.add({ yawDeg: 2, timestampMs: 250, confidence: 1, faceDetected: false }),
    ).toBeNull();
  });
});
