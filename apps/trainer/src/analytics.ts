import { aggregateAttempts, buildPerceptionProfile, type AttemptMetrics } from '@perception/metrics';
import type { SessionRecord, TrialResult } from './domain';
import { scenarios } from './scenarios';

const scenarioById = new Map(scenarios.map((scenario) => [scenario.id, scenario]));

function toAttemptMetric(result: TrialResult, sessionId: string, occurredAtMs: number): AttemptMetrics {
  const scenario = scenarioById.get(result.scenarioId);
  const targets = scenario?.scanSide === 'both' ? 2 : scenario?.scanSide === 'center' ? 0 : 1;
  const observed = Math.round(result.scanCoverage * targets);
  const pressure = Math.max(0, Math.min(1, (scenario?.pressure ?? 0) / 5));
  return {
    attemptId: result.id,
    sessionId,
    scenarioId: result.scenarioId,
    scenarioFamilyId: result.familyId,
    split: result.split,
    occurredAtMs,
    correct: result.correct,
    decisionTimeMs: result.correct && result.decisionTimeMs != null ? result.decisionTimeMs : undefined,
    decisionQuality: result.actionQuality,
    scan: targets > 0 ? {
      opportunities: 1,
      completed: result.scanCoverage > 0 ? 1 : 0,
      relevantTargets: targets,
      observedTargets: observed,
      timingQuality: result.scanTimingMs == null ? undefined : Math.max(0, Math.min(1, 1 - result.scanTimingMs / 2200)),
    } : undefined,
    perception: targets > 0 ? { relevantObjects: targets, detectedObjects: observed } : undefined,
    anticipationCorrect: result.mode === 'read-play' ? result.correct : undefined,
    recall: result.mode === 'situation-memory' ? { relevantItems: Math.max(1, targets), recalledItems: result.correct ? Math.max(1, observed) : observed } : undefined,
    condition: { pressure },
    difficultyFingerprint: `${result.familyId}:B`,
  };
}

export function attemptsFromSessions(sessions: readonly SessionRecord[]): AttemptMetrics[] {
  return sessions.flatMap((session) => session.results.map((result, index) => toAttemptMetric(result, session.id, Date.parse(result.createdAt) || Date.parse(session.completedAt) + index)));
}

export function buildAnalytics(sessions: readonly SessionRecord[]) {
  const attempts = attemptsFromSessions(sessions);
  return {
    attempts,
    summary: aggregateAttempts(attempts),
    profile: buildPerceptionProfile(attempts),
  };
}
