import { describe, expect, it } from 'vitest';
import { applyCameraYawDirection } from './useHeadTracking';

describe('camera yaw direction', () => {
  it('keeps the calibrated yaw in the standard direction', () => {
    expect(applyCameraYawDirection(32, false)).toBe(32);
    expect(applyCameraYawDirection(-18, false)).toBe(-18);
  });

  it('swaps left and right when camera direction is inverted', () => {
    expect(applyCameraYawDirection(32, true)).toBe(-32);
    expect(applyCameraYawDirection(-18, true)).toBe(18);
  });
});
