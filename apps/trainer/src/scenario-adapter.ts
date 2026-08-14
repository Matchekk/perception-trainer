import { parseScenario, type FootballActionKind, type FootballPosition, type Scenario } from '@perception/scenario-schema';
import type { AppScenario, FootballAction } from './domain';

const roleMap: Record<string, FootballPosition> = {
  TW: 'GK', IV: 'CB', AV: 'FB', RV: 'FB', LV: 'FB', '6': 'DM', '8': 'CM', '10': 'AM',
  ZM: 'CM', RA: 'W', LA: 'W', ST: 'ST', LM: 'WM', RM: 'WM',
};

function actionKind(action: FootballAction): FootballActionKind {
  if (action.startsWith('pass') || action === 'bounce') return 'pass';
  if (action.startsWith('turn')) return 'turn';
  if (action === 'carry') return 'carry';
  if (action === 'press') return 'press';
  return 'hold';
}

export function toSharedScenario(source: AppScenario): Scenario {
  const observeMs = source.mode === 'situation-memory' ? source.revealMs ?? 800 : source.mode === 'pressure-receive' ? 900 : 1800;
  const inspectMs = source.mode === 'read-play' || source.mode === 'situation-memory'
    ? source.memoryDelayMs ?? source.occlusionLeadMs ?? 650
    : source.mode === 'pressure-receive' ? 1050 : 1800;
  const decisionStart = 1400 + observeMs + inspectMs;
  const durationMs = decisionStart + source.decisionWindowMs + 1700;
  const relevant = source.actors.filter((actor) => actor.relevant);
  const infoIds = relevant.map((actor) => `info-${actor.id}`);
  const module = source.mode === 'scan-receive' ? 'scan' : source.mode === 'read-play' ? 'read' : source.mode === 'situation-memory' ? 'remember' : 'pressure';

  return parseScenario({
    schemaVersion: 1,
    id: source.id,
    familyId: source.familyId,
    variantId: source.id,
    title: source.title,
    description: source.briefing,
    module,
    split: source.split,
    tags: [source.mode, source.scanSide, `pressure-${source.pressure}`],
    targetPositions: ['DM', 'CM', 'AM'],
    durationMs,
    environment: { pitch: { lengthM: 105, widthM: 68, surface: 'grass' }, timeOfDay: 'night', crowd: source.pressure >= 3 ? 'pressure' : 'ambient' },
    actors: [
      { id: 'user', team: 'user', role: 'DM', shirtNumber: 6, startPosition: { x: 0, y: 0, z: 6 }, trajectory: [{ atMs: 0, position: { x: 0, y: 0, z: 6 } }] },
      ...source.actors.map((actor) => ({
        id: actor.id,
        team: actor.team === 'home' ? 'teammate' : 'opponent',
        role: roleMap[actor.role] ?? 'CM',
        shirtNumber: actor.shirt,
        startPosition: { x: actor.position[0], y: 0, z: actor.position[1] },
        trajectory: [
          { atMs: 0, position: { x: actor.position[0], y: 0, z: actor.position[1] } },
          ...(actor.target ? [{ atMs: Math.max(1, decisionStart), position: { x: actor.target[0], y: 0, z: actor.target[1] } }] : []),
        ],
      })),
    ],
    ball: {
      startPosition: { x: 0, y: 0.22, z: -12 },
      trajectory: [{ atMs: 0, position: { x: 0, y: 0.22, z: -12 } }, { atMs: decisionStart, position: { x: 0, y: 0.22, z: 5.1 } }],
    },
    relevantInformation: relevant.map((actor) => ({
      id: `info-${actor.id}`, kind: actor.team === 'away' ? 'pressure' : 'player', label: `${actor.role} ${actor.shirt}`,
      actorId: actor.id, available: { startMs: 1400, endMs: decisionStart }, priority: 'primary',
    })),
    scanWindows: source.scanSide === 'center' || source.mode === 'situation-memory' || source.mode === 'read-play' ? [] : [{
      id: `scan-${source.id}`, startMs: 1400, endMs: decisionStart, direction: source.scanSide === 'both' ? 'any' : source.scanSide,
      informationIds: infoIds, minYawDeg: 28,
    }],
    decisionWindow: { startMs: decisionStart, endMs: decisionStart + source.decisionWindowMs, actionIds: source.validActions },
    validActions: source.validActions.map((action) => ({
      id: action, kind: actionKind(action), label: action, optimal: action === source.bestAction, outcomeId: action === source.bestAction ? 'optimal' : 'suboptimal',
    })),
    outcomeWeights: module === 'read'
      ? { decisionQuality: .35, decisionSpeed: .15, scanCoverage: 0, scanTiming: 0, anticipation: .5 }
      : { decisionQuality: .4, decisionSpeed: .15, scanCoverage: .25, scanTiming: .15, anticipation: .05 },
    pressure: { level: Math.max(0, Math.min(1, source.pressure / 5)), lives: source.pressure >= 3 ? 3 : undefined, scoreVisible: source.pressure >= 3, crowdAudio: source.pressure >= 3 },
    occlusion: source.mode === 'read-play' || source.mode === 'situation-memory' ? [{ startMs: 1400 + observeMs, endMs: decisionStart, mode: 'actors' }] : [],
    difficulty: {
      band: source.pressure >= 4 ? 'F' : source.pressure >= 2 ? 'C' : 'B',
      opponentSpeed: 1 + source.pressure * .15, ballSpeed: 1 + source.pressure * .08, playerMovementSpeed: 1,
      relevantPlayers: relevant.length, distractors: Math.max(0, source.actors.length - relevant.length),
      viewingAngleDeg: source.scanSide === 'both' ? 140 : source.scanSide === 'center' ? 60 : 90,
      memoryDelayMs: source.memoryDelayMs ?? 0, sceneComplexity: Math.min(1, .25 + source.actors.length * .1),
    },
  });
}
