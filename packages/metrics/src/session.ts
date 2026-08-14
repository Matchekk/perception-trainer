import { aggregateSession, type SessionAggregate } from "./aggregate";
import {
  calculateFatigueCost,
  calculatePressureCost,
  type ConditionCost,
  type ConditionCostOptions,
} from "./costs";
import type { AttemptMetrics } from "./types";

export interface SessionAnalysis {
  readonly performance: SessionAggregate;
  readonly pressureCost: ConditionCost;
  readonly fatigueCost: ConditionCost;
}

/** Complete per-session analysis without collapsing dimensions into one score. */
export function analyzeSession(
  attempts: readonly AttemptMetrics[],
  costOptions?: ConditionCostOptions,
): SessionAnalysis {
  return {
    performance: aggregateSession(attempts),
    pressureCost: calculatePressureCost(attempts, costOptions),
    fatigueCost: calculateFatigueCost(attempts, costOptions),
  };
}

