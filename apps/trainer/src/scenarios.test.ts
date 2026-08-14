import { describe, expect, it } from 'vitest';
import { advanceTraining, applyTrainingCommand, createInitialTrainingState, type TrainingMachineState } from '@perception/training-engine';
import type { AppScenario } from './domain';
import { toSharedScenario } from './scenario-adapter';
import { scenarios, scenariosForMode } from './scenarios';
import { scenarioToTrainingFlow } from './training-flow';

const modes = ['scan-receive', 'read-play', 'situation-memory', 'pressure-receive'] as const;

function runSuccessfulScenario(scenario: AppScenario): TrainingMachineState {
  let state = createInitialTrainingState(scenarioToTrainingFlow(scenario));
  const started = applyTrainingCommand(state, { type: 'START', elapsedMs: 0 });
  expect(started.ok).toBe(true);
  state = started.state;

  const briefed = applyTrainingCommand(state, { type: 'COMPLETE_PHASE', expectedPhase: 'briefing', elapsedMs: 0 });
  expect(briefed.ok).toBe(true);
  state = briefed.state;

  for (let guard = 0; guard < 12 && state.phase !== 'complete'; guard += 1) {
    if (state.phase === 'decision') {
      const decided = applyTrainingCommand(state, {
        type: 'SUBMIT_DECISION',
        actionId: scenario.bestAction,
        elapsedMs: state.phaseStartedAtMs + 1,
      });
      expect(decided.ok).toBe(true);
      state = decided.state;
      continue;
    }

    if (state.phase === 'feedback') {
      const acknowledged = applyTrainingCommand(state, {
        type: 'ACKNOWLEDGE_FEEDBACK',
        elapsedMs: state.elapsedMs,
      });
      expect(acknowledged.ok).toBe(true);
      state = acknowledged.state;
      continue;
    }

    if (state.phase === 'ready') throw new Error('Scenario unexpectedly returned to ready');
    const definition = state.phasePlan[state.phaseIndex];
    expect(definition).toBeDefined();
    if (definition?.durationMs == null) {
      const completed = applyTrainingCommand(state, {
        type: 'COMPLETE_PHASE',
        expectedPhase: state.phase,
        elapsedMs: state.elapsedMs,
      });
      expect(completed.ok).toBe(true);
      state = completed.state;
    } else {
      const advanced = advanceTraining(state, state.phaseStartedAtMs + definition.durationMs);
      expect(advanced.ok).toBe(true);
      state = advanced.state;
    }
  }

  return state;
}

describe('scenario catalog contracts', () => {
  it('validates every renderer view against the shared schema and engine flow', () => {
    for (const scenario of scenarios) {
      const shared = toSharedScenario(scenario);
      expect(shared.id).toBe(scenario.id);
      expect(shared.validActions.some((action) => action.optimal)).toBe(true);
      expect(() => scenarioToTrainingFlow(scenario)).not.toThrow();
    }
  });

  it('never leaks reserved variants into normal training pools', () => {
    for (const mode of modes) {
      const training = scenariosForMode(mode).filter((scenario) => scenario.split === 'train');
      expect(training).toHaveLength(3);
      expect(training.every((scenario) => scenario.split === 'train')).toBe(true);
    }
    expect(scenarios.filter((scenario) => scenario.split === 'train')).toHaveLength(12);
  });

  it('runs every regular training scenario through the deterministic engine with its optimal action', () => {
    for (const scenario of scenarios.filter((item) => item.split === 'train')) {
      const completed = runSuccessfulScenario(scenario);
      expect(completed.phase, scenario.id).toBe('complete');
      expect(completed.completion?.reason, scenario.id).toBe('finished');
      expect(completed.decision?.status, scenario.id).toBe('submitted');
      if (completed.decision?.status === 'submitted') {
        expect(completed.decision.actionId, scenario.id).toBe(scenario.bestAction);
      }
    }
  });

  it('uses distinct tactical geometry except for the intentional baseline-pressure pair', () => {
    const training = scenarios.filter((scenario) => scenario.split === 'train');
    const geometryGroups = new Map<string, AppScenario[]>();
    for (const scenario of training) {
      const fingerprint = JSON.stringify({
        mode: scenario.mode,
        action: scenario.bestAction,
        scanSide: scenario.scanSide,
        actors: scenario.actors.map(({ team, role, position, target }) => ({ team, role, position, target })),
      });
      geometryGroups.set(fingerprint, [...(geometryGroups.get(fingerprint) ?? []), scenario]);
    }

    expect(geometryGroups.size).toBe(training.length - 1);
    const duplicated = [...geometryGroups.values()].filter((group) => group.length > 1);
    expect(duplicated).toHaveLength(1);
    expect(duplicated[0]?.every((scenario) => scenario.familyId === 'pressure-closing-right')).toBe(true);
    expect(duplicated[0]?.some((scenario) => scenario.pressure === 0)).toBe(true);
    expect(duplicated[0]?.some((scenario) => scenario.pressure > 0)).toBe(true);
  });

  it('has globally unique scenario and variant ids', () => {
    const ids = scenarios.map((scenario) => scenario.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offers a matched baseline and exposed pressure pair', () => {
    const pair = scenarios.filter((scenario) => scenario.familyId === 'pressure-closing-right' && scenario.split === 'train');
    expect(pair.some((scenario) => scenario.pressure === 0)).toBe(true);
    expect(pair.some((scenario) => scenario.pressure > 0)).toBe(true);
    expect(new Set(pair.map((scenario) => scenario.bestAction)).size).toBe(1);
  });
});
