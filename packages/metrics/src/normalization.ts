import { assertFinite, round } from "./statistics";

/**
 * Converts an ordinal scenario setting into normalized telemetry exposure.
 * Values outside the declared scale are rejected rather than silently clamped.
 */
export function normalizeExposureLevel(
  value: number,
  minimum: number,
  maximum: number,
): number {
  assertFinite(value, "exposure value");
  assertFinite(minimum, "exposure minimum");
  assertFinite(maximum, "exposure maximum");
  if (minimum >= maximum) throw new RangeError("exposure minimum must be below maximum");
  if (value < minimum || value > maximum) {
    throw new RangeError("exposure value must be within the declared scale");
  }
  return round((value - minimum) / (maximum - minimum));
}

/** Maps the app's canonical 1–5 pressure scale to metrics' [0, 1] exposure. */
export function normalizePressureLevel(level: number): number {
  return normalizeExposureLevel(level, 1, 5);
}

