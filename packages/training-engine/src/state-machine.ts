export const TRAINING_PHASE_ORDER = [
  "briefing",
  "observe",
  "scan",
  "occlusion",
  "decision",
  "feedback",
] as const;

export type ActiveTrainingPhase = (typeof TRAINING_PHASE_ORDER)[number];
export type TrainingPhase = "ready" | ActiveTrainingPhase | "complete";

export interface TrainingPhaseDefinition {
  readonly phase: ActiveTrainingPhase;
  /** `null` means that the phase has no automatic deadline. */
  readonly durationMs: number | null;
  /** Whether COMPLETE_PHASE is accepted for this phase. */
  readonly manualCompletion: boolean;
}

/**
 * Deliberately local, small interface. The scenario-schema package can adapt to
 * it without coupling the deterministic engine to a renderer or schema version.
 */
export interface TrainingFlowDefinition {
  readonly scenarioId: string;
  /** Omit a phase to skip it for this scenario. Order must remain canonical. */
  readonly phases: readonly TrainingPhaseDefinition[];
}

export interface SubmittedDecision {
  readonly status: "submitted";
  readonly actionId: string;
  readonly decisionStartedAtMs: number;
  readonly submittedAtMs: number;
  readonly responseTimeMs: number;
}

export interface TimedOutDecision {
  readonly status: "timed-out";
  readonly decisionStartedAtMs: number;
  readonly timedOutAtMs: number;
  readonly responseTimeMs: number;
}

export type DecisionResolution = SubmittedDecision | TimedOutDecision;

export interface TrainingCompletion {
  readonly reason: "finished" | "aborted";
  readonly completedAtMs: number;
}

export interface TrainingMachineState {
  readonly version: 1;
  readonly scenarioId: string;
  readonly phasePlan: readonly TrainingPhaseDefinition[];
  readonly phase: TrainingPhase;
  /** -1 in ready, phasePlan.length in complete. */
  readonly phaseIndex: number;
  /** Absolute session time supplied by the caller. */
  readonly elapsedMs: number;
  readonly phaseStartedAtMs: number;
  readonly transitionCount: number;
  readonly decision: DecisionResolution | null;
  readonly completion: TrainingCompletion | null;
}

export type TransitionCause =
  | "start"
  | "timeout"
  | "manual"
  | "decision"
  | "feedback-acknowledged"
  | "abort";

export type TrainingMachineEvent =
  | {
      readonly type: "phase.changed";
      readonly from: TrainingPhase;
      readonly to: TrainingPhase;
      readonly cause: TransitionCause;
      readonly atElapsedMs: number;
    }
  | {
      readonly type: "decision.submitted";
      readonly actionId: string;
      readonly responseTimeMs: number;
      readonly atElapsedMs: number;
    }
  | {
      readonly type: "decision.timed-out";
      readonly responseTimeMs: number;
      readonly atElapsedMs: number;
    }
  | {
      readonly type: "machine.completed";
      readonly reason: TrainingCompletion["reason"];
      readonly atElapsedMs: number;
    }
  | {
      readonly type: "command.rejected";
      readonly command: TrainingCommand["type"] | "ADVANCE_TIME";
      readonly code: TrainingTransitionErrorCode;
      readonly phase: TrainingPhase;
      readonly atElapsedMs: number;
    };

export type TrainingCommand =
  | { readonly type: "START"; readonly elapsedMs: number }
  | {
      readonly type: "COMPLETE_PHASE";
      readonly elapsedMs: number;
      readonly expectedPhase?: ActiveTrainingPhase;
    }
  | {
      readonly type: "SUBMIT_DECISION";
      readonly elapsedMs: number;
      readonly actionId: string;
    }
  | { readonly type: "ACKNOWLEDGE_FEEDBACK"; readonly elapsedMs: number }
  | { readonly type: "ABORT"; readonly elapsedMs: number };

export type TrainingTransitionErrorCode =
  | "INVALID_ELAPSED_TIME"
  | "TIME_REGRESSION"
  | "COMMAND_NOT_ALLOWED"
  | "EXPECTED_PHASE_MISMATCH"
  | "MANUAL_COMPLETION_DISABLED"
  | "EMPTY_ACTION_ID";

export interface TrainingTransitionError {
  readonly code: TrainingTransitionErrorCode;
  readonly message: string;
  readonly phase: TrainingPhase;
  readonly command: TrainingCommand["type"] | "ADVANCE_TIME";
}

export interface SuccessfulTrainingTransition {
  readonly ok: true;
  readonly state: TrainingMachineState;
  readonly events: readonly TrainingMachineEvent[];
}

export interface RejectedTrainingTransition {
  readonly ok: false;
  readonly state: TrainingMachineState;
  readonly events: readonly TrainingMachineEvent[];
  readonly error: TrainingTransitionError;
}

export type TrainingTransitionResult =
  | SuccessfulTrainingTransition
  | RejectedTrainingTransition;

const PHASE_RANK = new Map<ActiveTrainingPhase, number>(
  TRAINING_PHASE_ORDER.map((phase, index) => [phase, index]),
);

function copyAndValidateFlow(
  flow: TrainingFlowDefinition,
): readonly TrainingPhaseDefinition[] {
  if (typeof flow.scenarioId !== "string" || flow.scenarioId.trim() === "") {
    throw new TypeError("scenarioId must be a non-empty string.");
  }

  let previousRank = -1;
  return flow.phases.map((definition) => {
    const rank = PHASE_RANK.get(definition.phase);
    if (rank === undefined || rank <= previousRank) {
      throw new TypeError(
        "Phases must be unique and follow the canonical training phase order.",
      );
    }
    previousRank = rank;

    const duration = definition.durationMs;
    if (
      duration !== null &&
      (!Number.isFinite(duration) || duration < 0)
    ) {
      throw new TypeError("Phase durations must be null or finite non-negative numbers.");
    }
    if (typeof definition.manualCompletion !== "boolean") {
      throw new TypeError("manualCompletion must be a boolean.");
    }

    return {
      phase: definition.phase,
      durationMs: duration,
      manualCompletion: definition.manualCompletion,
    };
  });
}

export function createInitialTrainingState(
  flow: TrainingFlowDefinition,
): TrainingMachineState {
  return {
    version: 1,
    scenarioId: flow.scenarioId,
    phasePlan: copyAndValidateFlow(flow),
    phase: "ready",
    phaseIndex: -1,
    elapsedMs: 0,
    phaseStartedAtMs: 0,
    transitionCount: 0,
    decision: null,
    completion: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function restoreDecision(value: unknown, elapsedMs: number): DecisionResolution | null {
  if (value === null) return null;
  if (!isRecord(value) || !isNonNegativeFinite(value.responseTimeMs)) {
    throw new TypeError("Invalid decision resolution in training state snapshot.");
  }

  if (value.status === "submitted") {
    if (
      typeof value.actionId !== "string" ||
      value.actionId.trim() === "" ||
      value.actionId !== value.actionId.trim() ||
      !isNonNegativeFinite(value.decisionStartedAtMs) ||
      !isNonNegativeFinite(value.submittedAtMs) ||
      value.decisionStartedAtMs > value.submittedAtMs ||
      value.submittedAtMs > elapsedMs ||
      value.responseTimeMs !== value.submittedAtMs - value.decisionStartedAtMs
    ) {
      throw new TypeError("Invalid submitted decision in training state snapshot.");
    }
    return {
      status: "submitted",
      actionId: value.actionId,
      decisionStartedAtMs: value.decisionStartedAtMs,
      submittedAtMs: value.submittedAtMs,
      responseTimeMs: value.responseTimeMs,
    };
  }

  if (value.status === "timed-out") {
    if (
      !isNonNegativeFinite(value.decisionStartedAtMs) ||
      !isNonNegativeFinite(value.timedOutAtMs) ||
      value.decisionStartedAtMs > value.timedOutAtMs ||
      value.timedOutAtMs > elapsedMs ||
      value.responseTimeMs !== value.timedOutAtMs - value.decisionStartedAtMs
    ) {
      throw new TypeError("Invalid timed-out decision in training state snapshot.");
    }
    return {
      status: "timed-out",
      decisionStartedAtMs: value.decisionStartedAtMs,
      timedOutAtMs: value.timedOutAtMs,
      responseTimeMs: value.responseTimeMs,
    };
  }

  throw new TypeError("Unknown decision resolution in training state snapshot.");
}

/** Validates an untrusted persisted machine snapshot and returns a defensive copy. */
export function restoreTrainingMachineState(snapshot: unknown): TrainingMachineState {
  if (!isRecord(snapshot) || snapshot.version !== 1) {
    throw new TypeError("Training state snapshot must be a version 1 object.");
  }
  if (!Array.isArray(snapshot.phasePlan)) {
    throw new TypeError("Training state snapshot needs a phasePlan array.");
  }

  const phasePlan = copyAndValidateFlow({
    scenarioId: snapshot.scenarioId as string,
    phases: snapshot.phasePlan as unknown as readonly TrainingPhaseDefinition[],
  });
  const phase = snapshot.phase;
  if (
    phase !== "ready" &&
    phase !== "complete" &&
    !PHASE_RANK.has(phase as ActiveTrainingPhase)
  ) {
    throw new TypeError("Invalid phase in training state snapshot.");
  }
  if (
    !Number.isInteger(snapshot.phaseIndex) ||
    !isNonNegativeFinite(snapshot.elapsedMs) ||
    !isNonNegativeFinite(snapshot.phaseStartedAtMs) ||
    snapshot.phaseStartedAtMs > snapshot.elapsedMs ||
    !Number.isSafeInteger(snapshot.transitionCount) ||
    (snapshot.transitionCount as number) < 0
  ) {
    throw new TypeError("Invalid timing or counters in training state snapshot.");
  }

  const phaseIndex = snapshot.phaseIndex as number;
  if (
    (phase === "ready" && phaseIndex !== -1) ||
    (phase === "complete" && phaseIndex !== phasePlan.length) ||
    (phase !== "ready" &&
      phase !== "complete" &&
      (phaseIndex < 0 || phasePlan[phaseIndex]?.phase !== phase))
  ) {
    throw new TypeError("Phase and phaseIndex disagree in training state snapshot.");
  }

  const decision = restoreDecision(snapshot.decision, snapshot.elapsedMs);
  const decisionIndex = phasePlan.findIndex((definition) => definition.phase === "decision");
  if (
    (decisionIndex === -1 && decision !== null) ||
    (decision !== null && phase !== "complete" && phaseIndex <= decisionIndex)
  ) {
    throw new TypeError("Decision resolution is inconsistent with the current phase.");
  }
  if (decision?.status === "timed-out") {
    const decisionDuration = phasePlan[decisionIndex]?.durationMs;
    if (decisionDuration === null || decisionDuration === undefined || decision.responseTimeMs !== decisionDuration) {
      throw new TypeError("Timed-out decision does not match the configured decision deadline.");
    }
  }
  if (decision?.status === "submitted") {
    const decisionDuration = phasePlan[decisionIndex]?.durationMs;
    if (decisionDuration !== null && decisionDuration !== undefined && decision.responseTimeMs >= decisionDuration) {
      throw new TypeError("Submitted decision exceeds the configured decision deadline.");
    }
  }
  const finishedPastDecision =
    decisionIndex >= 0 &&
    (phase === "feedback" ||
      (phase === "complete" && isRecord(snapshot.completion) && snapshot.completion.reason === "finished"));
  if (finishedPastDecision && decision === null) {
    throw new TypeError("A completed decision phase requires a decision resolution.");
  }
  if (phase === "feedback" && decision !== null) {
    const resolvedAtMs = decision.status === "submitted" ? decision.submittedAtMs : decision.timedOutAtMs;
    if (resolvedAtMs !== snapshot.phaseStartedAtMs) {
      throw new TypeError("Feedback must start at the decision resolution timestamp.");
    }
  }

  let completion: TrainingCompletion | null = null;
  if (phase === "complete") {
    if (
      !isRecord(snapshot.completion) ||
      (snapshot.completion.reason !== "finished" &&
        snapshot.completion.reason !== "aborted") ||
      !isNonNegativeFinite(snapshot.completion.completedAtMs) ||
      snapshot.completion.completedAtMs !== snapshot.phaseStartedAtMs ||
      snapshot.completion.completedAtMs > snapshot.elapsedMs
    ) {
      throw new TypeError("Invalid completion in training state snapshot.");
    }
    completion = {
      reason: snapshot.completion.reason,
      completedAtMs: snapshot.completion.completedAtMs,
    };
  } else if (snapshot.completion !== null) {
    throw new TypeError("Only a complete training state may contain completion data.");
  }

  const transitionCount = snapshot.transitionCount as number;
  const transitionCountValid =
    (phase === "ready" && transitionCount === 0) ||
    (phase !== "ready" && phase !== "complete" && transitionCount === phaseIndex + 1) ||
    (phase === "complete" && completion?.reason === "finished" && transitionCount === phasePlan.length + 1) ||
    (phase === "complete" && completion?.reason === "aborted" && transitionCount >= 1 && transitionCount <= phasePlan.length + 1);
  if (!transitionCountValid) {
    throw new TypeError("transitionCount is inconsistent with the reachable phase history.");
  }

  return {
    version: 1,
    scenarioId: snapshot.scenarioId as string,
    phasePlan,
    phase: phase as TrainingPhase,
    phaseIndex,
    elapsedMs: snapshot.elapsedMs,
    phaseStartedAtMs: snapshot.phaseStartedAtMs,
    transitionCount,
    decision,
    completion,
  };
}

function rejection(
  state: TrainingMachineState,
  command: TrainingTransitionError["command"],
  code: TrainingTransitionErrorCode,
  message: string,
  priorEvents: readonly TrainingMachineEvent[] = [],
): RejectedTrainingTransition {
  const error: TrainingTransitionError = {
    code,
    message,
    phase: state.phase,
    command,
  };
  const event: TrainingMachineEvent = {
    type: "command.rejected",
    command,
    code,
    phase: state.phase,
    atElapsedMs: state.elapsedMs,
  };
  return { ok: false, state, error, events: [...priorEvents, event] };
}

function validateElapsedTime(
  state: TrainingMachineState,
  elapsedMs: number,
  command: TrainingTransitionError["command"],
): RejectedTrainingTransition | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return rejection(
      state,
      command,
      "INVALID_ELAPSED_TIME",
      "elapsedMs must be a finite non-negative number.",
    );
  }
  if (elapsedMs < state.elapsedMs) {
    return rejection(
      state,
      command,
      "TIME_REGRESSION",
      `elapsedMs cannot move backwards from ${state.elapsedMs} to ${elapsedMs}.`,
    );
  }
  return null;
}

function enterNextPhase(
  state: TrainingMachineState,
  atElapsedMs: number,
  cause: TransitionCause,
): SuccessfulTrainingTransition {
  const nextIndex = state.phaseIndex + 1;
  const nextDefinition = state.phasePlan[nextIndex];
  const nextPhase: TrainingPhase = nextDefinition?.phase ?? "complete";
  const completed = nextPhase === "complete";
  const nextState: TrainingMachineState = {
    ...state,
    phase: nextPhase,
    phaseIndex: completed ? state.phasePlan.length : nextIndex,
    phaseStartedAtMs: atElapsedMs,
    transitionCount: state.transitionCount + 1,
    completion: completed
      ? { reason: cause === "abort" ? "aborted" : "finished", completedAtMs: atElapsedMs }
      : null,
  };

  const events: TrainingMachineEvent[] = [
    {
      type: "phase.changed",
      from: state.phase,
      to: nextPhase,
      cause,
      atElapsedMs,
    },
  ];
  if (completed) {
    events.push({
      type: "machine.completed",
      reason: nextState.completion?.reason ?? "finished",
      atElapsedMs,
    });
  }

  return { ok: true, state: nextState, events };
}

function abortMachine(
  state: TrainingMachineState,
  atElapsedMs: number,
): SuccessfulTrainingTransition {
  const nextState: TrainingMachineState = {
    ...state,
    phase: "complete",
    phaseIndex: state.phasePlan.length,
    phaseStartedAtMs: atElapsedMs,
    transitionCount: state.transitionCount + 1,
    completion: { reason: "aborted", completedAtMs: atElapsedMs },
  };
  return {
    ok: true,
    state: nextState,
    events: [
      {
        type: "phase.changed",
        from: state.phase,
        to: "complete",
        cause: "abort",
        atElapsedMs,
      },
      { type: "machine.completed", reason: "aborted", atElapsedMs },
    ],
  };
}

/**
 * Advances the machine to an absolute session time. Timed phases are crossed at
 * their exact deadlines, so frame rate and tick granularity cannot change the
 * resulting transition timestamps.
 */
export function advanceTraining(
  state: TrainingMachineState,
  elapsedMs: number,
): TrainingTransitionResult {
  const invalidTime = validateElapsedTime(state, elapsedMs, "ADVANCE_TIME");
  if (invalidTime) return invalidTime;

  let cursor: TrainingMachineState = { ...state, elapsedMs };
  const events: TrainingMachineEvent[] = [];

  while (cursor.phase !== "ready" && cursor.phase !== "complete") {
    const definition = cursor.phasePlan[cursor.phaseIndex];
    if (!definition || definition.durationMs === null) break;

    const deadline = cursor.phaseStartedAtMs + definition.durationMs;
    if (deadline > elapsedMs) break;

    if (cursor.phase === "decision" && cursor.decision === null) {
      const timedOut: TimedOutDecision = {
        status: "timed-out",
        decisionStartedAtMs: cursor.phaseStartedAtMs,
        timedOutAtMs: deadline,
        responseTimeMs: deadline - cursor.phaseStartedAtMs,
      };
      cursor = { ...cursor, decision: timedOut };
      events.push({
        type: "decision.timed-out",
        responseTimeMs: timedOut.responseTimeMs,
        atElapsedMs: deadline,
      });
    }

    const transition = enterNextPhase(cursor, deadline, "timeout");
    cursor = { ...transition.state, elapsedMs };
    events.push(...transition.events);
  }

  return { ok: true, state: cursor, events };
}

function settleTransition(
  result: SuccessfulTrainingTransition,
  priorEvents: readonly TrainingMachineEvent[],
  elapsedMs: number,
): SuccessfulTrainingTransition {
  const settled = advanceTraining(result.state, elapsedMs);
  if (!settled.ok) {
    // The timestamp has already been validated and equals the state's clock.
    // This branch protects the invariant if advanceTraining changes later.
    throw new Error("Internal error while settling a training transition.");
  }
  return {
    ok: true,
    state: settled.state,
    events: [...priorEvents, ...result.events, ...settled.events],
  };
}

/** Applies a timestamped command after first advancing time to its timestamp. */
export function applyTrainingCommand(
  state: TrainingMachineState,
  command: TrainingCommand,
): TrainingTransitionResult {
  const invalidTime = validateElapsedTime(state, command.elapsedMs, command.type);
  if (invalidTime) return invalidTime;

  const advanced = advanceTraining(state, command.elapsedMs);
  if (!advanced.ok) return advanced;
  const current = advanced.state;

  switch (command.type) {
    case "START": {
      if (current.phase !== "ready") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          "START is only valid in the ready phase.",
          advanced.events,
        );
      }
      return settleTransition(
        enterNextPhase(current, command.elapsedMs, "start"),
        advanced.events,
        command.elapsedMs,
      );
    }

    case "COMPLETE_PHASE": {
      if (current.phase === "ready" || current.phase === "complete") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          "Only an active training phase can be completed.",
          advanced.events,
        );
      }
      if (command.expectedPhase && command.expectedPhase !== current.phase) {
        return rejection(
          current,
          command.type,
          "EXPECTED_PHASE_MISMATCH",
          `Expected ${command.expectedPhase}, but the machine is in ${current.phase}.`,
          advanced.events,
        );
      }
      if (current.phase === "decision" || current.phase === "feedback") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          current.phase === "decision"
            ? "Use SUBMIT_DECISION in the decision phase."
            : "Use ACKNOWLEDGE_FEEDBACK in the feedback phase.",
          advanced.events,
        );
      }
      const definition = current.phasePlan[current.phaseIndex];
      if (!definition?.manualCompletion) {
        return rejection(
          current,
          command.type,
          "MANUAL_COMPLETION_DISABLED",
          `Manual completion is disabled for ${current.phase}.`,
          advanced.events,
        );
      }
      return settleTransition(
        enterNextPhase(current, command.elapsedMs, "manual"),
        advanced.events,
        command.elapsedMs,
      );
    }

    case "SUBMIT_DECISION": {
      if (current.phase !== "decision") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          "SUBMIT_DECISION is only valid in the decision phase.",
          advanced.events,
        );
      }
      const actionId = command.actionId.trim();
      if (actionId === "") {
        return rejection(
          current,
          command.type,
          "EMPTY_ACTION_ID",
          "A submitted decision needs a non-empty actionId.",
          advanced.events,
        );
      }
      const decision: SubmittedDecision = {
        status: "submitted",
        actionId,
        decisionStartedAtMs: current.phaseStartedAtMs,
        submittedAtMs: command.elapsedMs,
        responseTimeMs: command.elapsedMs - current.phaseStartedAtMs,
      };
      const decidedState: TrainingMachineState = { ...current, decision };
      const transition = enterNextPhase(decidedState, command.elapsedMs, "decision");
      return settleTransition(
        transition,
        [
          ...advanced.events,
          {
            type: "decision.submitted",
            actionId,
            responseTimeMs: decision.responseTimeMs,
            atElapsedMs: command.elapsedMs,
          },
        ],
        command.elapsedMs,
      );
    }

    case "ACKNOWLEDGE_FEEDBACK": {
      if (current.phase !== "feedback") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          "ACKNOWLEDGE_FEEDBACK is only valid in the feedback phase.",
          advanced.events,
        );
      }
      return settleTransition(
        enterNextPhase(current, command.elapsedMs, "feedback-acknowledged"),
        advanced.events,
        command.elapsedMs,
      );
    }

    case "ABORT": {
      if (current.phase === "complete") {
        return rejection(
          current,
          command.type,
          "COMMAND_NOT_ALLOWED",
          "A completed machine cannot be aborted.",
          advanced.events,
        );
      }
      return settleTransition(
        abortMachine(current, command.elapsedMs),
        advanced.events,
        command.elapsedMs,
      );
    }
  }
}
