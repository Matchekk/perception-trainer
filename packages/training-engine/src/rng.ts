/**
 * A serializable state for xoshiro128**.
 *
 * Keeping the algorithm name in the snapshot makes persisted sessions
 * forwards-compatible: a future implementation can add another generator
 * without silently changing an existing replay.
 */
export interface RandomState {
  readonly algorithm: "xoshiro128**";
  readonly words: readonly [number, number, number, number];
  readonly calls: number;
}

export type RandomSeed = string | number | bigint;

export interface RandomSample<T> {
  readonly value: T;
  readonly state: RandomState;
}

const UINT32_RANGE = 0x1_0000_0000;

function rotateLeft(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function canonicalizeSeed(seed: RandomSeed): string {
  switch (typeof seed) {
    case "string":
      return `string:${seed}`;
    case "bigint":
      return `bigint:${seed.toString(10)}`;
    case "number":
      if (!Number.isFinite(seed)) {
        throw new TypeError("A numeric random seed must be finite.");
      }
      return `number:${Object.is(seed, -0) ? "-0" : String(seed)}`;
  }
}

/** cyrb128 produces four stable 32-bit words from a UTF-16 string. */
function hashSeed(seed: string): [number, number, number, number] {
  let h1 = 1_779_033_703;
  let h2 = 3_144_134_277;
  let h3 = 1_013_904_242;
  let h4 = 2_773_480_762;

  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597_399_067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2_869_860_233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951_274_213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2_716_044_179);
  }

  h1 = Math.imul(h3 ^ (h1 >>> 18), 597_399_067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2_869_860_233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951_274_213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2_716_044_179);

  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;

  const words: [number, number, number, number] = [
    h1 >>> 0,
    h2 >>> 0,
    h3 >>> 0,
    h4 >>> 0,
  ];

  // xoshiro generators must never receive the all-zero state.
  if (words.every((word) => word === 0)) {
    words[0] = 0x9e37_79b9;
  }

  return words;
}

export function createRandomState(seed: RandomSeed): RandomState {
  return {
    algorithm: "xoshiro128**",
    words: hashSeed(canonicalizeSeed(seed)),
    calls: 0,
  };
}

function isUint32(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < UINT32_RANGE
  );
}

/**
 * Validates an untrusted persisted snapshot and returns a defensive copy.
 */
export function restoreRandomState(snapshot: unknown): RandomState {
  if (!snapshot || typeof snapshot !== "object") {
    throw new TypeError("Random state must be an object.");
  }

  const candidate = snapshot as Partial<RandomState>;
  const words = candidate.words;
  if (
    candidate.algorithm !== "xoshiro128**" ||
    !Array.isArray(words) ||
    words.length !== 4 ||
    !words.every(isUint32) ||
    words.every((word) => word === 0) ||
    !Number.isSafeInteger(candidate.calls) ||
    (candidate.calls ?? -1) < 0
  ) {
    throw new TypeError("Invalid xoshiro128** random state snapshot.");
  }

  return {
    algorithm: "xoshiro128**",
    words: [words[0], words[1], words[2], words[3]],
    calls: candidate.calls as number,
  };
}

export function nextUint32(state: RandomState): RandomSample<number> {
  const current = restoreRandomState(state);
  const [word0, word1, word2, word3] = current.words;
  const value = Math.imul(rotateLeft(Math.imul(word1, 5), 7), 9) >>> 0;
  const shifted = word1 << 9;

  let next2 = (word2 ^ word0) >>> 0;
  let next3 = (word3 ^ word1) >>> 0;
  const next1 = (word1 ^ next2) >>> 0;
  const next0 = (word0 ^ next3) >>> 0;
  next2 = (next2 ^ shifted) >>> 0;
  next3 = rotateLeft(next3, 11);

  return {
    value,
    state: {
      algorithm: "xoshiro128**",
      words: [next0, next1, next2, next3],
      calls: current.calls + 1,
    },
  };
}

/** Returns a value in the half-open interval [0, 1). */
export function nextFloat(state: RandomState): RandomSample<number> {
  const sample = nextUint32(state);
  return { value: sample.value / UINT32_RANGE, state: sample.state };
}

/**
 * Samples an integer without modulo bias.
 * `maxExclusive - minInclusive` may be at most 2^32.
 */
export function nextInt(
  state: RandomState,
  minInclusive: number,
  maxExclusive: number,
): RandomSample<number> {
  if (!Number.isSafeInteger(minInclusive) || !Number.isSafeInteger(maxExclusive)) {
    throw new TypeError("Integer bounds must be safe integers.");
  }

  const range = maxExclusive - minInclusive;
  if (range <= 0 || range > UINT32_RANGE) {
    throw new RangeError(
      "The integer range must be positive and no greater than 2^32.",
    );
  }

  const acceptanceLimit = Math.floor(UINT32_RANGE / range) * range;
  let cursor = state;
  while (true) {
    const sample = nextUint32(cursor);
    cursor = sample.state;
    if (sample.value < acceptanceLimit) {
      return {
        value: minInclusive + (sample.value % range),
        state: cursor,
      };
    }
  }
}

export function nextBoolean(
  state: RandomState,
  probability = 0.5,
): RandomSample<boolean> {
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new RangeError("Probability must be between 0 and 1 inclusive.");
  }

  if (probability === 0) return { value: false, state: restoreRandomState(state) };
  if (probability === 1) return { value: true, state: restoreRandomState(state) };

  const sample = nextFloat(state);
  return { value: sample.value < probability, state: sample.state };
}

export function pickOne<T>(
  state: RandomState,
  values: readonly T[],
): RandomSample<T> {
  if (values.length === 0) {
    throw new RangeError("Cannot pick a value from an empty collection.");
  }

  const index = nextInt(state, 0, values.length);
  return { value: values[index.value] as T, state: index.state };
}

export function shuffle<T>(
  state: RandomState,
  values: readonly T[],
): RandomSample<readonly T[]> {
  const shuffled = [...values];
  let cursor = restoreRandomState(state);

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const selected = nextInt(cursor, 0, index + 1);
    cursor = selected.state;
    [shuffled[index], shuffled[selected.value]] = [
      shuffled[selected.value] as T,
      shuffled[index] as T,
    ];
  }

  return { value: shuffled, state: cursor };
}
