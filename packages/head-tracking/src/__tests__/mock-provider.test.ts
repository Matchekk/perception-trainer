import { describe, expect, it } from "vitest";
import { MockHeadTrackingProvider } from "../providers/mock-provider";
import type { HeadPoseObservation } from "../types";

class FakeTarget {
  private readonly listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  getBoundingClientRect(): { left: number; width: number } {
    return { left: 0, width: 100 };
  }

  dispatch(type: string, event: object): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event as Event);
  }
}

describe("MockHeadTrackingProvider", () => {
  it("supports keyboard and pointer input and detaches listeners on stop", async () => {
    const target = new FakeTarget();
    const observations: HeadPoseObservation[] = [];
    const provider = new MockHeadTrackingProvider({
      keyboardTarget: target,
      pointerTarget: target,
      keyboardStepDeg: 8,
      pointerRangeDeg: 50,
      now: () => observations.length,
    });
    const abort = new AbortController();
    await provider.start({
      signal: abort.signal,
      onObservation: (sample) => observations.push(sample),
      onStatus: () => undefined,
      onError: () => undefined,
    });
    target.dispatch("keydown", { key: "ArrowLeft", preventDefault: () => undefined });
    expect(observations.at(-1)?.yawDeg).toBe(-8);
    target.dispatch("pointermove", { clientX: 100 });
    expect(observations.at(-1)?.yawDeg).toBe(50);
    expect(provider.privacy.usesCamera).toBe(false);

    const countBeforeStop = observations.length;
    await provider.stop();
    target.dispatch("keydown", { key: "ArrowRight", preventDefault: () => undefined });
    expect(observations).toHaveLength(countBeforeStop);
  });
});

