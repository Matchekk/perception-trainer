import type { AppScenario, ModeId } from './domain';

export const scenarios: readonly AppScenario[] = [
  {
    id: 'sr-halfspace-right-01', familyId: 'receive-halfspace', split: 'train', mode: 'scan-receive',
    title: 'Druck über die rechte Schulter', briefing: 'Finde mindestens zwei Optionen, bevor der Ball ankommt.',
    coachingCue: 'Check shoulder', scanSide: 'right', validActions: ['pass-left', 'pass-right', 'bounce', 'turn-left'],
    bestAction: 'turn-left', decisionWindowMs: 2400, pressure: 1, seed: 1201,
    explanation: 'Der Gegner schließt von rechts. Der linke Halbraum öffnet sich für die Drehung.',
    actors: [
      { id: 'cb', team: 'home', role: 'IV', shirt: 4, position: [0, -12] },
      { id: 'eight-left', team: 'home', role: '8', shirt: 8, position: [-7, 1], relevant: true },
      { id: 'wing-right', team: 'home', role: 'RA', shirt: 7, position: [9, -1], relevant: true },
      { id: 'press-right', team: 'away', role: '6', shirt: 6, position: [5, 4], target: [1, 1], relevant: true },
      { id: 'screen', team: 'away', role: '8', shirt: 18, position: [-2, -3] },
    ],
  },
  {
    id: 'sr-bounce-left-02', familyId: 'receive-halfspace', split: 'train', mode: 'scan-receive',
    title: 'Zentrum geschlossen', briefing: 'Scanne links und rechts. Spiele aus dem Druck, nicht in ihn hinein.',
    coachingCue: 'See two options', scanSide: 'both', validActions: ['pass-left', 'pass-right', 'bounce', 'carry'],
    bestAction: 'bounce', decisionWindowMs: 2200, pressure: 2, seed: 1202,
    explanation: 'Beide Drehwege sind zugestellt. Der Klatschpass hält Ballbesitz und löst den Druck.',
    actors: [
      { id: 'cb', team: 'home', role: 'IV', shirt: 5, position: [0, -12] },
      { id: 'left', team: 'home', role: 'AV', shirt: 3, position: [-10, -2], relevant: true },
      { id: 'right', team: 'home', role: '8', shirt: 14, position: [7, 0], relevant: true },
      { id: 'press-left', team: 'away', role: '10', shirt: 10, position: [-3, 3], target: [0, 1], relevant: true },
      { id: 'press-right', team: 'away', role: '8', shirt: 8, position: [3, 3], target: [0, 1], relevant: true },
    ],
  },
  {
    id: 'rp-body-open-01', familyId: 'body-cue', split: 'train', mode: 'read-play',
    title: 'Körperstellung lesen', briefing: 'Die Szene wird vor dem entscheidenden Pass ausgeblendet.',
    coachingCue: 'Read the hips', scanSide: 'center', validActions: ['press', 'hold', 'pass-left', 'pass-right'],
    bestAction: 'hold', decisionWindowMs: 2000, occlusionLeadMs: 420, pressure: 1, seed: 2101,
    explanation: 'Die offene Hüfte täuscht den vertikalen Pass an; der Laufweg außen ist die eigentliche Gefahr. Linie halten.',
    actors: [
      { id: 'opp-cb', team: 'away', role: 'IV', shirt: 4, position: [0, -10], target: [1, -9], relevant: true },
      { id: 'opp-wing', team: 'away', role: 'RA', shirt: 7, position: [9, -2], target: [7, 4], relevant: true },
      { id: 'home-six', team: 'home', role: '6', shirt: 6, position: [-3, 0] },
      { id: 'home-eight', team: 'home', role: '8', shirt: 8, position: [4, 1] },
    ],
  },
  {
    id: 'rp-press-trigger-02', familyId: 'body-cue', split: 'validation', mode: 'read-play',
    title: 'Pressingtrigger Rückpass', briefing: 'Erkenne, ob du anlaufen oder die Linie halten musst.',
    coachingCue: 'First touch decides', scanSide: 'center', validActions: ['press', 'hold'],
    bestAction: 'press', decisionWindowMs: 1800, occlusionLeadMs: 360, pressure: 2, seed: 2102,
    explanation: 'Der erste Kontakt geht rückwärts und der Empfänger ist geschlossen: jetzt gemeinsam anlaufen.',
    actors: [
      { id: 'opp-six', team: 'away', role: '6', shirt: 6, position: [1, -7], target: [-1, -8], relevant: true },
      { id: 'opp-cb', team: 'away', role: 'IV', shirt: 5, position: [-7, -12] },
      { id: 'home-ten', team: 'home', role: '10', shirt: 10, position: [0, 0] },
      { id: 'home-nine', team: 'home', role: 'ST', shirt: 9, position: [-4, -2] },
    ],
  },
  {
    id: 'sm-free-player-01', familyId: 'spatial-map', split: 'train', mode: 'situation-memory',
    title: 'Freien Spieler behalten', briefing: 'Präge dir Gegner, Mitspieler und den offenen Raum ein.',
    coachingCue: 'Map the space', scanSide: 'both', validActions: ['pass-left', 'pass-right', 'bounce', 'carry'],
    bestAction: 'pass-right', decisionWindowMs: 2400, revealMs: 900, memoryDelayMs: 900, pressure: 1, seed: 3101,
    explanation: 'Nach dem Blickwechsel öffnet der rechte Achter den diagonalen Passweg.',
    actors: [
      { id: 'ball', team: 'home', role: 'IV', shirt: 4, position: [0, -11] },
      { id: 'left', team: 'home', role: '8', shirt: 8, position: [-7, 1], relevant: true },
      { id: 'right', team: 'home', role: '8', shirt: 14, position: [7, 2], target: [9, 1], relevant: true },
      { id: 'opp-left', team: 'away', role: '6', shirt: 6, position: [-4, 0], target: [-6, 1], relevant: true },
      { id: 'opp-center', team: 'away', role: '10', shirt: 10, position: [1, -1] },
    ],
  },
  {
    id: 'sm-lane-mutation-02', familyId: 'spatial-map', split: 'test', mode: 'situation-memory',
    title: 'Passfenster nach Bewegung', briefing: 'Merke dir die Ausgangslage und erkenne, welcher Weg offen bleibt.',
    coachingCue: 'Remember pressure', scanSide: 'left', validActions: ['pass-left', 'pass-right', 'carry'],
    bestAction: 'pass-left', decisionWindowMs: 2100, revealMs: 720, memoryDelayMs: 1200, pressure: 2, seed: 3102,
    explanation: 'Der Gegner rückt ins Zentrum. Der Pass in den linken Halbraum bleibt offen.',
    actors: [
      { id: 'ball', team: 'home', role: 'IV', shirt: 5, position: [0, -12] },
      { id: 'left', team: 'home', role: 'AV', shirt: 3, position: [-9, 0], relevant: true },
      { id: 'right', team: 'home', role: '8', shirt: 8, position: [6, 0] },
      { id: 'opp', team: 'away', role: '8', shirt: 18, position: [-2, 2], target: [1, 0], relevant: true },
    ],
  },
  {
    id: 'pr-closing-right-baseline', familyId: 'pressure-closing-right', split: 'train', mode: 'pressure-receive',
    title: 'Baseline · Druck von rechts', briefing: 'Löse dieselbe Situation zunächst ohne Matchdruck.',
    coachingCue: 'Scan — Space — Play', scanSide: 'right', validActions: ['pass-left', 'pass-right', 'bounce', 'turn-left'],
    bestAction: 'turn-left', decisionWindowMs: 2200, pressure: 0, seed: 4001,
    explanation: 'Der Schulterblick zeigt den Druck. Aufdrehen links löst die Situation.',
    actors: [
      { id: 'cb', team: 'home', role: 'IV', shirt: 4, position: [0, -12] },
      { id: 'left', team: 'home', role: '8', shirt: 8, position: [-7, 1], relevant: true },
      { id: 'right', team: 'home', role: 'RA', shirt: 7, position: [8, -1] },
      { id: 'press', team: 'away', role: '6', shirt: 6, position: [6, 4], target: [0, 1], relevant: true },
    ],
  },
  {
    id: 'pr-closing-right-01', familyId: 'pressure-closing-right', split: 'train', mode: 'pressure-receive',
    title: '89:42 · Nächste Aktion entscheidet', briefing: 'Drei Leben. Der Gegner schließt schnell von rechts.',
    coachingCue: 'Scan — Space — Play', scanSide: 'right', validActions: ['pass-left', 'pass-right', 'bounce', 'turn-left'],
    bestAction: 'turn-left', decisionWindowMs: 1300, pressure: 4, seed: 4101,
    explanation: 'Der frühe Schulterblick zeigt den Druck. Aufdrehen links löst die Situation.',
    actors: [
      { id: 'cb', team: 'home', role: 'IV', shirt: 4, position: [0, -12] },
      { id: 'left', team: 'home', role: '8', shirt: 8, position: [-7, 1], relevant: true },
      { id: 'right', team: 'home', role: 'RA', shirt: 7, position: [8, -1] },
      { id: 'press', team: 'away', role: '6', shirt: 6, position: [6, 4], target: [0, 1], relevant: true },
    ],
  },
  {
    id: 'pr-bounce-clutch-02', familyId: 'pressure-bounce', split: 'retention', mode: 'pressure-receive',
    title: '90+3 · Ballbesitz sichern', briefing: 'Letzter Angriff. Löse den Doppeldruck mit einer klaren Aktion.',
    coachingCue: 'Breathe — see two', scanSide: 'both', validActions: ['bounce', 'pass-left', 'pass-right', 'carry'],
    bestAction: 'bounce', decisionWindowMs: 1150, pressure: 5, seed: 4102,
    explanation: 'Beide Seiten schließen. Der direkte Klatschpass hält den letzten Angriff am Leben.',
    actors: [
      { id: 'cb', team: 'home', role: 'IV', shirt: 5, position: [0, -11] },
      { id: 'support', team: 'home', role: '8', shirt: 14, position: [1, -4], relevant: true },
      { id: 'left-press', team: 'away', role: '8', shirt: 8, position: [-4, 3], target: [0, 1], relevant: true },
      { id: 'right-press', team: 'away', role: '10', shirt: 10, position: [4, 3], target: [0, 1], relevant: true },
    ],
  },
] as const;

export function scenariosForMode(mode: ModeId): AppScenario[] {
  return scenarios.filter((scenario) => scenario.mode === mode);
}
