import { describe, expect, it } from "vitest";
import { YawSmoother } from "../smoothing";

describe("YawSmoother", () => {
  it("smooths normal motion and resets after a long frame gap", () => {
    const smoother = new YawSmoother({ alpha: 0.2, responsiveness: 0, resetAfterMs: 100 });
    expect(smoother.update(0, 0)).toBe(0);
    const smoothed = smoother.update(10, 20);
    expect(smoothed).toBeGreaterThan(0);
    expect(smoothed).toBeLessThan(10);
    expect(smoother.update(99, 10)).toBe(smoothed);
    expect(smoother.update(-15, 500)).toBe(-15);
  });
});
