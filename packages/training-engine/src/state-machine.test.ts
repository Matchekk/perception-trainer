import { describe, expect, it } from "vitest";

import {
  advanceTraining,
  applyTrainingCommand,
  createInitialTrainingState,
  restoreTrainingMachineState,
  type TrainingFlowDefinition,
  type TrainingMachineState,
} from "./state-machine";

const FLOW: TrainingFlowDefinition = {
  scenarioId: "scan-receive/right-pressure/v1",
  phases: [
    { phase: "briefing", durationMs: 100, manualCompletion: false },
    { phase: "observe", durationMs: 200, manualCompletion: true },
    // scan and occlusion are intentionally omitted for this scenario.
    { phase: "decision", durationMs: null, manualCompletion: false },
    { phase: "feedback", durationMs: 100, manualCompletion: false },
  ],
};

function expectState(result: ReturnType<typeof applyTrainingCommand>): TrainingMachineState {
  expect(result.ok).toBe(true);
  return result.state;
}

describe("training state machine", () => {
  it("starts ready and follows a scenario-specific phase plan", () => {
    const initial = createInitialTrainingState(FLOW);
    expect(initial).toMatchObject({
      phase: "ready",
      phaseIndex: -1,
      elapsedMs: 0,
      transitionCount: 0,
      completion: null,
    });

    const started = applyTrainingCommand(initial, { type: "START", elapsedMs: 20 });
    expect(started.ok).toBe(true);
    expect(started.state).toMatchObject({
      phase: "briefing",
      phaseStartedAtMs: 20,
      elapsedMs: 20,
    });
    expect(started.events).toEqual([
      {
        type: "phase.changed",
        from: "ready",
        to: "briefing",
        cause: "start",
        atElapsedMs: 20,
      },
    ]);
  });

  it("crosses multiple timed phases at exact deadlines on a coarse tick", () => {
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(FLOW), {
        type: "START",
        elapsedMs: 20,
      }),
    );

    const advanced = advanceTraining(started, 350);
    expect(advanced.ok).toBe(true);
    expect(advanced.state).toMatchObject({
      phase: "decision",
      phaseIndex: 2,
      phaseStartedAtMs: 320,
      elapsedMs: 350,
    });
    expect(advanced.events).toEqual([
      {
        type: "phase.changed",
        from: "briefing",
        to: "observe",
        cause: "timeout",
        atElapsedMs: 120,
      },
      {
        type: "phase.changed",
        from: "observe",
        to: "decision",
        cause: "timeout",
        atElapsedMs: 320,
      },
    ]);
  });

  it("records decision time and finishes through feedback", () => {
    let state = expectState(
      applyTrainingCommand(createInitialTrainingState(FLOW), {
        type: "START",
        elapsedMs: 20,
      }),
    );
    const advanced = advanceTraining(state, 350);
    expect(advanced.ok).toBe(true);
    state = advanced.state;

    const submitted = applyTrainingCommand(state, {
      type: "SUBMIT_DECISION",
      actionId: " pass-right ",
      elapsedMs: 420,
    });
    expect(submitted.ok).toBe(true);
    expect(submitted.state).toMatchObject({
      phase: "feedback",
      decision: {
        status: "submitted",
        actionId: "pass-right",
        submittedAtMs: 420,
        responseTimeMs: 100,
      },
    });
    expect(submitted.events.map((event) => event.type)).toEqual([
      "decision.submitted",
      "phase.changed",
    ]);

    const completed = advanceTraining(submitted.state, 520);
    expect(completed.ok).toBe(true);
    expect(completed.state).toMatchObject({
      phase: "complete",
      completion: { reason: "finished", completedAtMs: 520 },
    });
    expect(completed.events.at(-1)).toEqual({
      type: "machine.completed",
      reason: "finished",
      atElapsedMs: 520,
    });
  });

  it("returns explicit invalid-transition results", () => {
    const initial = createInitialTrainingState(FLOW);
    const earlyDecision = applyTrainingCommand(initial, {
      type: "SUBMIT_DECISION",
      actionId: "turn",
      elapsedMs: 10,
    });
    expect(earlyDecision.ok).toBe(false);
    if (!earlyDecision.ok) {
      expect(earlyDecision.error).toMatchObject({
        code: "COMMAND_NOT_ALLOWED",
        phase: "ready",
        command: "SUBMIT_DECISION",
      });
      // A rejected command still advances the authoritative session clock to
      // the command timestamp before validation.
      expect(earlyDecision.state).toMatchObject({ phase: "ready", elapsedMs: 10 });
      expect(earlyDecision.events.at(-1)).toMatchObject({ type: "command.rejected" });
    }

    const started = expectState(
      applyTrainingCommand(initial, { type: "START", elapsedMs: 20 }),
    );
    const manual = applyTrainingCommand(started, {
      type: "COMPLETE_PHASE",
      expectedPhase: "briefing",
      elapsedMs: 30,
    });
    expect(manual.ok).toBe(false);
    if (!manual.ok) expect(manual.error.code).toBe("MANUAL_COMPLETION_DISABLED");

    const regression = advanceTraining(started, 19);
    expect(regression.ok).toBe(false);
    if (!regression.ok) expect(regression.error.code).toBe("TIME_REGRESSION");
  });

  it("advances time before validating a command at that timestamp", () => {
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(FLOW), {
        type: "START",
        elapsedMs: 20,
      }),
    );
    const stalePhaseCommand = applyTrainingCommand(started, {
      type: "COMPLETE_PHASE",
      expectedPhase: "briefing",
      elapsedMs: 350,
    });

    expect(stalePhaseCommand.ok).toBe(false);
    expect(stalePhaseCommand.state).toMatchObject({
      phase: "decision",
      elapsedMs: 350,
    });
    if (!stalePhaseCommand.ok) {
      expect(stalePhaseCommand.error.code).toBe("EXPECTED_PHASE_MISMATCH");
    }
    expect(stalePhaseCommand.events.slice(0, 2).map((event) => event.type)).toEqual([
      "phase.changed",
      "phase.changed",
    ]);
  });

  it("can be serialized and resumed without changing the replay", () => {
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(FLOW), {
        type: "START",
        elapsedMs: 20,
      }),
    );
    const snapshot = restoreTrainingMachineState(JSON.parse(JSON.stringify(started)));

    expect(advanceTraining(snapshot, 350)).toEqual(advanceTraining(started, 350));
    expect(snapshot).not.toBe(started);
    expect(snapshot.phasePlan).not.toBe(started.phasePlan);
  });

  it("rejects internally inconsistent machine snapshots", () => {
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(FLOW), {
        type: "START",
        elapsedMs: 20,
      }),
    );

    expect(() => restoreTrainingMachineState({ ...started, phaseIndex: 99 })).toThrow(
      /phaseIndex/,
    );
    expect(() => restoreTrainingMachineState({
      ...started,
      phaseStartedAtMs: started.elapsedMs + 1,
    })).toThrow(/timing/);
    expect(() => restoreTrainingMachineState({
      ...started,
      completion: { reason: "finished", completedAtMs: 20 },
    })).toThrow(/Only a complete/);
  });

  it("rejects manipulated decision and transition history snapshots", () => {
    let state = expectState(applyTrainingCommand(createInitialTrainingState(FLOW), {
      type: "START",
      elapsedMs: 20,
    }));
    const advanced = advanceTraining(state, 350);
    expect(advanced.ok).toBe(true);
    state = advanced.state;
    const submitted = applyTrainingCommand(state, {
      type: "SUBMIT_DECISION",
      actionId: "pass-right",
      elapsedMs: 420,
    });
    expect(submitted.ok).toBe(true);
    expect(() => restoreTrainingMachineState({ ...submitted.state, decision: null })).toThrow(/requires a decision/);
    expect(() => restoreTrainingMachineState({
      ...submitted.state,
      decision: { ...submitted.state.decision, responseTimeMs: 99 },
    })).toThrow(/decision/);
    expect(() => restoreTrainingMachineState({
      ...submitted.state,
      transitionCount: submitted.state.transitionCount + 2,
    })).toThrow(/transitionCount/);

    const timeoutFlow: TrainingFlowDefinition = {
      scenarioId: "timeout-restore",
      phases: [
        { phase: "decision", durationMs: 100, manualCompletion: false },
        { phase: "feedback", durationMs: null, manualCompletion: false },
      ],
    };
    const timeoutStarted = expectState(applyTrainingCommand(createInitialTrainingState(timeoutFlow), {
      type: "START",
      elapsedMs: 0,
    }));
    const timedOut = advanceTraining(timeoutStarted, 100);
    expect(timedOut.ok).toBe(true);
    expect(() => restoreTrainingMachineState({
      ...timedOut.state,
      decision: { ...timedOut.state.decision, responseTimeMs: 99 },
    })).toThrow(/decision|deadline/);
  });

  it("supports explicit abort and an empty flow", () => {
    const aborted = applyTrainingCommand(createInitialTrainingState(FLOW), {
      type: "ABORT",
      elapsedMs: 5,
    });
    expect(aborted.ok).toBe(true);
    expect(aborted.state.completion).toEqual({ reason: "aborted", completedAtMs: 5 });

    const empty = createInitialTrainingState({ scenarioId: "empty", phases: [] });
    const completed = applyTrainingCommand(empty, { type: "START", elapsedMs: 0 });
    expect(completed.ok).toBe(true);
    expect(completed.state.phase).toBe("complete");
  });

  it("settles zero-duration phases in the same command", () => {
    const zeroDurationFlow: TrainingFlowDefinition = {
      scenarioId: "instant-briefing",
      phases: [
        { phase: "briefing", durationMs: 0, manualCompletion: false },
        { phase: "decision", durationMs: null, manualCompletion: false },
        { phase: "feedback", durationMs: 0, manualCompletion: false },
      ],
    };

    const started = applyTrainingCommand(createInitialTrainingState(zeroDurationFlow), {
      type: "START",
      elapsedMs: 25,
    });
    expect(started.ok).toBe(true);
    expect(started.state).toMatchObject({ phase: "decision", phaseStartedAtMs: 25 });
    expect(started.events.map((event) => event.type)).toEqual([
      "phase.changed",
      "phase.changed",
    ]);

    const decided = applyTrainingCommand(started.state, {
      type: "SUBMIT_DECISION",
      actionId: "bounce-pass",
      elapsedMs: 40,
    });
    expect(decided.ok).toBe(true);
    expect(decided.state.phase).toBe("complete");
    expect(decided.state.completion).toEqual({ reason: "finished", completedAtMs: 40 });
  });

  it("records one timeout result even when a coarse tick crosses feedback", () => {
    const timedDecisionFlow: TrainingFlowDefinition = {
      scenarioId: "timed-decision",
      phases: [
        { phase: "decision", durationMs: 100, manualCompletion: false },
        { phase: "feedback", durationMs: 50, manualCompletion: false },
      ],
    };
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(timedDecisionFlow), {
        type: "START",
        elapsedMs: 0,
      }),
    );

    const coarse = advanceTraining(started, 1_000);
    expect(coarse.ok).toBe(true);
    expect(coarse.state).toMatchObject({
      phase: "complete",
      decision: {
        status: "timed-out",
        timedOutAtMs: 100,
        responseTimeMs: 100,
      },
    });
    expect(coarse.events.filter((event) => event.type === "decision.timed-out")).toEqual([
      { type: "decision.timed-out", responseTimeMs: 100, atElapsedMs: 100 },
    ]);

    const afterCompletion = advanceTraining(coarse.state, 2_000);
    expect(afterCompletion.events).toEqual([]);
    expect(afterCompletion.state.decision).toEqual(coarse.state.decision);
  });

  it("uses timeout-wins semantics exactly at the decision deadline", () => {
    const timedDecisionFlow: TrainingFlowDefinition = {
      scenarioId: "deadline-race",
      phases: [
        { phase: "decision", durationMs: 100, manualCompletion: false },
        { phase: "feedback", durationMs: null, manualCompletion: false },
      ],
    };
    const started = expectState(
      applyTrainingCommand(createInitialTrainingState(timedDecisionFlow), {
        type: "START",
        elapsedMs: 0,
      }),
    );

    const atDeadline = applyTrainingCommand(started, {
      type: "SUBMIT_DECISION",
      actionId: "turn-left",
      elapsedMs: 100,
    });
    expect(atDeadline.ok).toBe(false);
    expect(atDeadline.state).toMatchObject({
      phase: "feedback",
      decision: { status: "timed-out", timedOutAtMs: 100 },
    });
    expect(atDeadline.events.map((event) => event.type)).toEqual([
      "decision.timed-out",
      "phase.changed",
      "command.rejected",
    ]);
  });

  it("replays identical deadlines and events at 30, 60, 144 Hz and coarse ticks", () => {
    const replayFlow: TrainingFlowDefinition = {
      scenarioId: "cross-rate-replay",
      phases: [
        { phase: "briefing", durationMs: 120, manualCompletion: false },
        { phase: "observe", durationMs: 230, manualCompletion: false },
        { phase: "scan", durationMs: 70, manualCompletion: false },
        { phase: "occlusion", durationMs: 45, manualCompletion: false },
        { phase: "decision", durationMs: 160, manualCompletion: false },
        { phase: "feedback", durationMs: 95, manualCompletion: false },
      ],
    };

    const replayAtRate = (rate: number | "coarse") => {
      const started = applyTrainingCommand(createInitialTrainingState(replayFlow), {
        type: "START",
        elapsedMs: 13,
      });
      expect(started.ok).toBe(true);
      let state = started.state;
      const events = [...started.events];

      if (rate === "coarse") {
        const result = advanceTraining(state, 900);
        expect(result.ok).toBe(true);
        state = result.state;
        events.push(...result.events);
      } else {
        let frame = 0;
        while (state.elapsedMs < 900) {
          frame += 1;
          const result = advanceTraining(
            state,
            Math.min(900, 13 + (frame * 1_000) / rate),
          );
          expect(result.ok).toBe(true);
          state = result.state;
          events.push(...result.events);
        }
      }
      return { state, events };
    };

    const reference = replayAtRate("coarse");
    for (const rate of [30, 60, 144] as const) {
      expect(replayAtRate(rate)).toEqual(reference);
    }
    expect(reference.events.map((event) => event.atElapsedMs)).toEqual([
      13,
      133,
      363,
      433,
      478,
      638,
      638,
      733,
      733,
    ]);
  });

  it("rejects malformed phase plans at the boundary", () => {
    expect(() => createInitialTrainingState({
      scenarioId: "wrong-order",
      phases: [
        { phase: "decision", durationMs: null, manualCompletion: false },
        { phase: "observe", durationMs: 10, manualCompletion: true },
      ],
    })).toThrow(/canonical/);

    expect(() => createInitialTrainingState({
      scenarioId: "negative-duration",
      phases: [{ phase: "observe", durationMs: -1, manualCompletion: true }],
    })).toThrow(/durations/);
  });
});
