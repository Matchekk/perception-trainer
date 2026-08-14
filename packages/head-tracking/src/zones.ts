import type { HeadYawZone } from "./types";

export interface YawZoneOptions {
  /** Absolute yaw up to which the head is considered centered. */
  readonly centerMaxDeg?: number;
  /** Absolute yaw from which the outermost zone begins. */
  readonly farMinDeg?: number;
  /** Prevents zone flicker when values hover around a boundary. */
  readonly hysteresisDeg?: number;
}

export class YawZoneClassifier {
  readonly centerMaxDeg: number;
  readonly farMinDeg: number;
  readonly hysteresisDeg: number;
  private current: HeadYawZone = "center";

  constructor(options: YawZoneOptions = {}) {
    this.centerMaxDeg = Math.max(1, options.centerMaxDeg ?? 12);
    this.farMinDeg = Math.max(this.centerMaxDeg + 1, options.farMinDeg ?? 34);
    this.hysteresisDeg = Math.max(
      0,
      Math.min(options.hysteresisDeg ?? 2.5, (this.farMinDeg - this.centerMaxDeg) / 2),
    );
  }

  update(yawDeg: number): HeadYawZone {
    if (!Number.isFinite(yawDeg)) return this.current;
    const ordered: readonly HeadYawZone[] = ["far-left", "left", "center", "right", "far-right"];
    const boundaries = [
      -this.farMinDeg,
      -this.centerMaxDeg,
      this.centerMaxDeg,
      this.farMinDeg,
    ];
    let index = ordered.indexOf(this.current);
    while (index < ordered.length - 1 && yawDeg > boundaries[index]! + this.hysteresisDeg) {
      index += 1;
    }
    while (index > 0 && yawDeg < boundaries[index - 1]! - this.hysteresisDeg) {
      index -= 1;
    }
    this.current = ordered[index]!;
    return this.current;
  }

  reset(zone: HeadYawZone = "center"): void {
    this.current = zone;
  }
}
