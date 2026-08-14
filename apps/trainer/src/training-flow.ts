import { compileScenarioRuntime, type TrainingFlowDefinition } from '@perception/training-engine';
import type { AppScenario } from './domain';
import { toSharedScenario } from './scenario-adapter';

/**
 * The single renderer-independent adapter from authored scenario content to the
 * deterministic engine timeline. UI components consume the engine state only.
 */
export function scenarioToTrainingFlow(source: AppScenario): TrainingFlowDefinition {
  return compileScenarioRuntime(toSharedScenario(source)).flow;
}
