import { describe, expect, it } from "vitest";
import { YawZoneClassifier } from "../zones";

describe("YawZoneClassifier", () => {
  it("classifies five zones", () => {
    const zones = new YawZoneClassifier({ centerMaxDeg: 10, farMinDeg: 30, hysteresisDeg: 0 });
    expect(zones.update(-40)).toBe("far-left");
    expect(zones.update(-20)).toBe("left");
    expect(zones.update(0)).toBe("center");
    expect(zones.update(20)).toBe("right");
    expect(zones.update(40)).toBe("far-right");
  });

  it("uses hysteresis to avoid boundary flicker", () => {
    const zones = new YawZoneClassifier({ centerMaxDeg: 10, farMinDeg: 30, hysteresisDeg: 2 });
    expect(zones.update(11)).toBe("center");
    expect(zones.update(13)).toBe("right");
    expect(zones.update(9)).toBe("right");
    expect(zones.update(7)).toBe("center");
  });
});
