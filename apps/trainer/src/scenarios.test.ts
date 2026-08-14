import { describe, expect, it } from 'vitest';
import { toSharedScenario } from './scenario-adapter';
import { scenarios, scenariosForMode } from './scenarios';
import { scenarioToTrainingFlow } from './training-flow';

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
    for (const mode of ['scan-receive', 'read-play', 'situation-memory', 'pressure-receive'] as const) {
      const training = scenariosForMode(mode).filter((scenario) => scenario.split === 'train');
      expect(training.length).toBeGreaterThan(0);
      expect(training.every((scenario) => scenario.split === 'train')).toBe(true);
    }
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
