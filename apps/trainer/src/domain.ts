export type ViewId = 'today' | 'training' | 'development' | 'profile';

export type ModeId = 'scan-receive' | 'read-play' | 'situation-memory' | 'pressure-receive';
export type ScenarioSplit = 'train' | 'validation' | 'test' | 'retention';
export type FootballAction = 'pass-left' | 'pass-right' | 'bounce' | 'turn-left' | 'turn-right' | 'carry' | 'press' | 'hold';
export type Team = 'home' | 'away';

export interface SceneActor {
  id: string;
  team: Team;
  role: string;
  shirt: number;
  position: readonly [number, number];
  target?: readonly [number, number];
  relevant?: boolean;
}

export interface AppScenario {
  id: string;
  familyId: string;
  split: ScenarioSplit;
  mode: ModeId;
  title: string;
  briefing: string;
  coachingCue: string;
  actors: readonly SceneActor[];
  scanSide: 'left' | 'right' | 'both' | 'center';
  validActions: readonly FootballAction[];
  bestAction: FootballAction;
  decisionWindowMs: number;
  revealMs?: number;
  memoryDelayMs?: number;
  occlusionLeadMs?: number;
  pressure: number;
  seed: number;
  explanation: string;
}

export interface TrialResult {
  id: string;
  scenarioId: string;
  familyId: string;
  mode: ModeId;
  split: ScenarioSplit;
  action: FootballAction | 'timeout';
  correct: boolean;
  actionQuality: number;
  decisionTimeMs: number | null;
  scanCoverage: number;
  scanTimingMs: number | null;
  inputSource: 'keyboard' | 'pointer' | 'touch' | 'camera';
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  mode: ModeId;
  split: ScenarioSplit;
  startedAt: string;
  completedAt: string;
  results: TrialResult[];
}

export interface Preferences {
  sound: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  cameraEnabled: boolean;
  cameraYawInverted: boolean;
  theme: 'dark' | 'light';
}

export const ACTION_LABELS: Record<FootballAction, string> = {
  'pass-left': 'Pass links',
  'pass-right': 'Pass rechts',
  bounce: 'Klatschpass',
  'turn-left': 'Aufdrehen links',
  'turn-right': 'Aufdrehen rechts',
  carry: 'Andribbeln',
  press: 'Anlaufen',
  hold: 'Linie halten',
};

export const MODE_META: Record<ModeId, { eyebrow: string; title: string; description: string; duration: string }> = {
  'scan-receive': {
    eyebrow: 'SCAN',
    title: 'Scan & Receive',
    description: 'Erfasse Druck und freie Räume, bevor der Ball dich erreicht.',
    duration: '6 Min.',
  },
  'read-play': {
    eyebrow: 'READ',
    title: 'Read the Play',
    description: 'Lies Körperstellung und Laufwege, bevor die Aktion sichtbar wird.',
    duration: '5 Min.',
  },
  'situation-memory': {
    eyebrow: 'REMEMBER',
    title: 'Situation Memory',
    description: 'Behalte relevante Positionen über den Blickwechsel zum Ball hinweg.',
    duration: '5 Min.',
  },
  'pressure-receive': {
    eyebrow: 'PRESSURE',
    title: 'Pressure Receive',
    description: 'Rufe dieselben Entscheidungen unter Zeit- und Gegnerdruck ab.',
    duration: '7 Min.',
  },
};
