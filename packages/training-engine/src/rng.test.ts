import { describe, expect, it } from "vitest";

import {
  createRandomState,
  nextBoolean,
  nextFloat,
  nextInt,
  nextUint32,
  restoreRandomState,
  shuffle,
} from "./rng";

function takeUint32(seed: string, count: number): readonly number[] {
  const values: number[] = [];
  let state = createRandomState(seed);
  for (let index = 0; index < count; index += 1) {
    const sample = nextUint32(state);
    values.push(sample.value);
    state = sample.state;
  }
  return values;
}

describe("seeded random generator", () => {
  it("replays the same sequence for the same seed", () => {
    expect(takeUint32("session:42", 20)).toEqual(takeUint32("session:42", 20));
    expect(takeUint32("session:42", 5)).not.toEqual(takeUint32("session:43", 5));
  });

  it("matches the committed cross-runtime replay vector", () => {
    expect(takeUint32("session:42", 6)).toEqual([
      3_810_895_705,
      1_363_783_203,
      4_123_319_641,
      65_179_684,
      2_550_723_291,
      1_657_027_397,
    ]);
  });

  it("keeps seed types distinct", () => {
    expect(takeUint32("7", 4)).not.toEqual(takeUint32("number:7", 4));
    expect(createRandomState(7)).not.toEqual(createRandomState("7"));
    expect(createRandomState(7n)).not.toEqual(createRandomState(7));
  });

  it("continues exactly after a JSON snapshot round-trip", () => {
    let state = createRandomState("persisted-attempt");
    for (let index = 0; index < 13; index += 1) {
      state = nextUint32(state).state;
    }

    const restored = restoreRandomState(JSON.parse(JSON.stringify(state)));
    expect(nextUint32(restored)).toEqual(nextUint32(state));
    expect(restored).not.toBe(state);
    expect(restored.words).not.toBe(state.words);
  });

  it("samples floats, integers and booleans within their contracts", () => {
    let state = createRandomState("bounds");
    for (let index = 0; index < 2_000; index += 1) {
      const float = nextFloat(state);
      expect(float.value).toBeGreaterThanOrEqual(0);
      expect(float.value).toBeLessThan(1);

      const integer = nextInt(float.state, -11, 17);
      expect(Number.isInteger(integer.value)).toBe(true);
      expect(integer.value).toBeGreaterThanOrEqual(-11);
      expect(integer.value).toBeLessThan(17);
      state = integer.state;
    }

    expect(nextBoolean(state, 0)).toMatchObject({ value: false });
    expect(nextBoolean(state, 1)).toMatchObject({ value: true });
  });

  it("shuffles without mutating the input and remains replayable", () => {
    const input = Object.freeze(["a", "b", "c", "d", "e"] as const);
    const first = shuffle(createRandomState("formation"), input);
    const replay = shuffle(createRandomState("formation"), input);

    expect(first).toEqual(replay);
    expect(first.value).not.toBe(input);
    expect([...first.value].sort()).toEqual([...input].sort());
    expect(input).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("rejects invalid seeds, snapshots and ranges", () => {
    expect(() => createRandomState(Number.NaN)).toThrow(TypeError);
    expect(() => restoreRandomState({
      algorithm: "xoshiro128**",
      words: [0, 0, 0, 0],
      calls: 0,
    })).toThrow(TypeError);
    expect(() => nextInt(createRandomState("x"), 3, 3)).toThrow(RangeError);
    expect(() => nextBoolean(createRandomState("x"), 1.1)).toThrow(RangeError);
  });
});
