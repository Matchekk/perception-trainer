import { parseScenario, type Scenario } from "@perception/scenario-schema";

import type { TrainingFlowDefinition } from "./state-machine";

export type ScenarioTimelineEventKind =
  | "information.available"
  | "information.unavailable"
  | "scan.opened"
  | "scan.closed"
  | "occlusion.started"
  | "occlusion.ended"
  | "decision.opened"
  | "decision.closed"
  | "scenario.completed";

export interface ScenarioTimelineEvent {
  readonly atMs: number;
  readonly kind: ScenarioTimelineEventKind;
  readonly sourceId: string;
}

export interface CompiledScenarioRuntime {
  readonly scenario: Scenario;
  /**
   * Starts at the moment briefing is manually completed. Phase deadlines are
   * therefore exact scenario-relative timestamps, independent of render FPS.
   */
  readonly flow: TrainingFlowDefinition;
  /** Exact cue windows for renderers and measurement collectors. */
  readonly timeline: readonly ScenarioTimelineEvent[];
}

const EVENT_PRIORITY: Readonly<Record<ScenarioTimelineEventKind, number>> = {
  "information.unavailable": 10,
  "scan.closed": 20,
  "occlusion.ended": 30,
  "decision.closed": 40,
  "information.available": 50,
  "scan.opened": 60,
  "occlusion.started": 70,
  "decision.opened": 80,
  "scenario.completed": 90,
};

export function compileScenarioTimeline(scenario: Scenario): readonly ScenarioTimelineEvent[] {
  const events: ScenarioTimelineEvent[] = [];
  for (const information of scenario.relevantInformation) {
    events.push(
      { atMs: information.available.startMs, kind: "information.available", sourceId: information.id },
      { atMs: information.available.endMs, kind: "information.unavailable", sourceId: information.id },
    );
  }
  for (const window of scenario.scanWindows) {
    events.push(
      { atMs: window.startMs, kind: "scan.opened", sourceId: window.id },
      { atMs: window.endMs, kind: "scan.closed", sourceId: window.id },
    );
  }
  scenario.occlusion.forEach((window, index) => events.push(
    { atMs: window.startMs, kind: "occlusion.started", sourceId: `occlusion:${index}` },
    { atMs: window.endMs, kind: "occlusion.ended", sourceId: `occlusion:${index}` },
  ));
  events.push(
    { atMs: scenario.decisionWindow.startMs, kind: "decision.opened", sourceId: scenario.id },
    { atMs: scenario.decisionWindow.endMs, kind: "decision.closed", sourceId: scenario.id },
    { atMs: scenario.durationMs, kind: "scenario.completed", sourceId: scenario.id },
  );

  return events.sort((left, right) =>
    left.atMs - right.atMs ||
    EVENT_PRIORITY[left.kind] - EVENT_PRIORITY[right.kind] ||
    left.sourceId.localeCompare(right.sourceId));
}

function earliestStart(windows: readonly { readonly startMs: number }[]): number | null {
  return windows.length === 0
    ? null
    : windows.reduce((earliest, window) => Math.min(earliest, window.startMs), Number.POSITIVE_INFINITY);
}

export function compileScenarioRuntime(input: unknown): CompiledScenarioRuntime {
  const scenario = parseScenario(input);
  const firstScanMs = earliestStart(scenario.scanWindows);
  const firstOcclusionMs = earliestStart(scenario.occlusion);
  const firstActiveMs = firstScanMs ?? firstOcclusionMs ?? scenario.decisionWindow.startMs;
  const phases: TrainingFlowDefinition["phases"][number][] = [
    { phase: "briefing", durationMs: null, manualCompletion: true },
    { phase: "observe", durationMs: firstActiveMs, manualCompletion: false },
  ];

  if (firstScanMs !== null) {
    phases.push({
      phase: "scan",
      durationMs: (firstOcclusionMs ?? scenario.decisionWindow.startMs) - firstScanMs,
      manualCompletion: false,
    });
  }
  if (firstOcclusionMs !== null) {
    phases.push({
      phase: "occlusion",
      durationMs: scenario.decisionWindow.startMs - firstOcclusionMs,
      manualCompletion: false,
    });
  }
  phases.push(
    {
      phase: "decision",
      durationMs: scenario.decisionWindow.endMs - scenario.decisionWindow.startMs,
      manualCompletion: false,
    },
    {
      phase: "feedback",
      durationMs: scenario.durationMs - scenario.decisionWindow.endMs,
      manualCompletion: false,
    },
  );

  return {
    scenario,
    flow: { scenarioId: scenario.id, phases },
    timeline: compileScenarioTimeline(scenario),
  };
}
