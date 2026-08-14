import { describe, expect, it } from 'vitest';
import type { SessionRecord } from './domain';
import { buildAnalytics } from './analytics';

function session(results: SessionRecord['results'], id = 'session-1'): SessionRecord {
  return { id, mode: 'pressure-receive', split: 'train', startedAt: '2026-08-14T10:00:00Z', completedAt: '2026-08-14T10:05:00Z', results };
}

describe('app analytics adapter', () => {
  it('never turns missing decision time into zero milliseconds', () => {
    const analytics = buildAnalytics([session([{
      id: 'a', scenarioId: 'pr-closing-right-01', familyId: 'pressure-closing-right', mode: 'pressure-receive', split: 'train',
      action: 'timeout', correct: false, actionQuality: 0, decisionTimeMs: null, scanCoverage: 0, scanTimingMs: null,
      inputSource: 'keyboard', createdAt: '2026-08-14T10:01:00Z',
    }])]);
    expect(analytics.summary.correctDecisionTimeMs.count).toBe(0);
    expect(analytics.summary.correctDecisionTimeMs.median).toBeNull();
  });

  it('only derives pressure resilience from a matched baseline/exposed family', () => {
    const baseline = Array.from({ length: 3 }, (_, index) => ({
      id: `base-${index}`, scenarioId: 'pr-closing-right-baseline', familyId: 'pressure-closing-right', mode: 'pressure-receive' as const, split: 'train' as const,
      action: 'turn-left' as const, correct: true, actionQuality: 1, decisionTimeMs: 800 + index * 10, scanCoverage: 1, scanTimingMs: 500,
      inputSource: 'keyboard' as const, createdAt: `2026-08-14T10:01:0${index}Z`,
    }));
    const exposed = Array.from({ length: 3 }, (_, index) => ({
      id: `pressure-${index}`, scenarioId: 'pr-closing-right-01', familyId: 'pressure-closing-right', mode: 'pressure-receive' as const, split: 'train' as const,
      action: index === 0 ? 'turn-left' as const : 'pass-right' as const, correct: index === 0, actionQuality: index === 0 ? 1 : .35,
      decisionTimeMs: 1_100 + index * 20, scanCoverage: 1, scanTimingMs: 600,
      inputSource: 'keyboard' as const, createdAt: `2026-08-14T10:02:0${index}Z`,
    }));
    const analytics = buildAnalytics([session([...baseline, ...exposed])]);
    expect(analytics.profile.pressureResilience.sampleSize).toBe(3);
    expect(analytics.profile.pressureResilience.score).not.toBeNull();
  });

  it('keeps legacy result IDs unique across sessions and ignores an idempotent duplicate', () => {
    const result: SessionRecord['results'][number] = {
      id: 'legacy-result', scenarioId: 'pr-closing-right-01', familyId: 'pressure-closing-right', mode: 'pressure-receive', split: 'train',
      action: 'turn-left', correct: true, actionQuality: 1, decisionTimeMs: 850, scanCoverage: 1, scanTimingMs: 500,
      inputSource: 'keyboard', createdAt: '2026-08-14T10:01:00Z',
    };

    const analytics = buildAnalytics([
      session([result, result], 'legacy-session-a'),
      session([result], 'legacy-session-b'),
    ]);

    expect(analytics.attempts.map(({ attemptId }) => attemptId)).toEqual([
      'legacy-session-a:legacy-result',
      'legacy-session-b:legacy-result',
    ]);
    expect(analytics.summary.attempts).toBe(2);
  });
});
