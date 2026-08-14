import { ArrowLeft, Camera, Check, ChevronRight, CirclePause, Eye, Keyboard, RotateCcw, ScanFace, Timer, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advanceTraining, applyTrainingCommand, createInitialTrainingState, type ActiveTrainingPhase, type TrainingMachineState } from '@perception/training-engine';
import { adaptDifficulty, createFootballDifficultyState, difficultyValue } from '@perception/adaptive-difficulty';
import { playCue } from '../audio';
import type { AppScenario, FootballAction, ModeId, Preferences, SessionRecord, TrialResult } from '../domain';
import { ACTION_LABELS, MODE_META } from '../domain';
import { scenariosForMode } from '../scenarios';
import { scenarioToTrainingFlow } from '../training-flow';
import { useHeadTracking } from '../useHeadTracking';
import { Scene3D } from './Scene3D';

type SessionScreen = 'setup' | 'countdown' | 'active' | 'debrief';
interface TrainingSessionProps {
  mode: ModeId;
  previousSessions: readonly SessionRecord[];
  preferences: Preferences;
  onPreferencesChange: (preferences: Preferences) => void;
  onComplete: (session: SessionRecord) => void;
  onExit: () => void;
}

function buildTrialQueue(mode: ModeId, previousSessions: readonly SessionRecord[]): AppScenario[] {
  const training = scenariosForMode(mode).filter((scenario) => scenario.split === 'train');
  if (!training.length) throw new Error(`No training scenarios available for ${mode}`);
  if (mode === 'pressure-receive') return training;
  let adaptive = createFootballDifficultyState({ decisionWindowMs: training[0]!.decisionWindowMs });
  for (const session of previousSessions.filter((item) => item.mode === mode && item.split === 'train')) {
    adaptive = adaptDifficulty(adaptive, {
      attempts: session.results.length,
      correct: session.results.filter((result) => result.correct).length,
      split: 'train',
    }).state;
  }
  const windowMs = difficultyValue(adaptive, 'decisionWindowMs');
  const windowDeltaMs = windowMs - training[0]!.decisionWindowMs;
  return training.map((scenario) => ({
    ...scenario,
    decisionWindowMs: Math.max(900, scenario.decisionWindowMs + windowDeltaMs),
  }));
}

function startScenarioMachine(scenario: AppScenario): TrainingMachineState {
  const initial = createInitialTrainingState(scenarioToTrainingFlow(scenario));
  const started = applyTrainingCommand(initial, { type: 'START', elapsedMs: 0 });
  if (!started.ok) throw new Error(started.error.message);
  const briefingCompleted = applyTrainingCommand(started.state, { type: 'COMPLETE_PHASE', elapsedMs: 0, expectedPhase: 'briefing' });
  if (!briefingCompleted.ok) throw new Error(briefingCompleted.error.message);
  return briefingCompleted.state;
}

export function TrainingSession({ mode, previousSessions, preferences, onPreferencesChange, onComplete, onExit }: TrainingSessionProps) {
  const queue = useMemo(() => buildTrialQueue(mode, previousSessions), [mode, previousSessions]);
  const [screen, setScreen] = useState<SessionScreen>('setup');
  const [countdown, setCountdown] = useState(3);
  const [trialIndex, setTrialIndex] = useState(0);
  const [phaseProgress, setPhaseProgress] = useState(0);
  const [yaw, setYaw] = useState(0);
  const [visited, setVisited] = useState({ left: false, right: false });
  const [action, setAction] = useState<FootballAction | 'timeout'>();
  const [results, setResults] = useState<TrialResult[]>([]);
  const [paused, setPaused] = useState(false);
  const [inputSource, setInputSource] = useState<TrialResult['inputSource']>('keyboard');
  const [showExit, setShowExit] = useState(false);
  const [cameraRequested, setCameraRequested] = useState(false);
  const sessionStartedAt = useRef(new Date().toISOString());
  const trialClockStartedAt = useRef(performance.now());
  const pauseStartedAt = useRef<number | null>(null);
  const lastRelevantScanAt = useRef<number | null>(null);
  const dragStart = useRef<number | null>(null);
  const resultsRef = useRef<TrialResult[]>([]);
  const [machine, setMachine] = useState<TrainingMachineState>(() => createInitialTrainingState(scenarioToTrainingFlow(queue[0]!)));
  const scenario = queue[trialIndex] ?? queue[0]!;
  const meta = MODE_META[mode];
  const phase: ActiveTrainingPhase = machine.phase === 'ready' || machine.phase === 'complete' ? 'briefing' : machine.phase;
  const scenePhase = phase === 'occlusion' ? 'memory' : phase;

  const changeYaw = useCallback((next: number, source: TrialResult['inputSource']) => {
    const clamped = Math.max(-72, Math.min(72, next));
    setYaw(clamped);
    setInputSource(source);
    if (clamped <= -28) setVisited((current) => ({ ...current, left: true }));
    if (clamped >= 28) setVisited((current) => ({ ...current, right: true }));
    if (Math.abs(clamped) >= 28) lastRelevantScanAt.current = performance.now();
  }, []);

  const headTracking = useHeadTracking(cameraRequested && screen !== 'debrief', preferences.cameraYawInverted, (nextYaw) => changeYaw(nextYaw, 'camera'));
  const cameraLive = cameraRequested && ['tracking', 'calibrating', 'no-face', 'initializing', 'requesting-permission'].includes(headTracking.status);
  const cameraLabel = headTracking.status === 'calibrating' ? 'Kalibriert …'
    : headTracking.status === 'tracking' ? 'Kopfpose aktiv'
      : headTracking.status === 'no-face' ? 'Gesicht nicht sichtbar'
        : headTracking.status === 'permission-denied' ? 'Zugriff abgelehnt'
          : headTracking.status === 'error' || headTracking.status === 'unavailable' ? 'Nicht verfügbar'
            : cameraRequested ? 'Wird gestartet …' : 'Tippen zum Aktivieren';

  const scanCoverage = useCallback(() => {
    if (scenario.scanSide === 'center') return 1;
    if (scenario.scanSide === 'left') return visited.left ? 1 : 0;
    if (scenario.scanSide === 'right') return visited.right ? 1 : 0;
    return (Number(visited.left) + Number(visited.right)) / 2;
  }, [scenario.scanSide, visited]);

  const submitAction = useCallback((selected: FootballAction | 'timeout', source: TrialResult['inputSource'] = inputSource) => {
    if (screen !== 'active' || machine.phase !== 'decision' || action) return;
    const now = performance.now();
    const elapsedMs = Math.max(machine.elapsedMs, now - trialClockStartedAt.current);
    const transition = selected === 'timeout'
      ? advanceTraining(machine, machine.phaseStartedAtMs + scenario.decisionWindowMs)
      : applyTrainingCommand(machine, { type: 'SUBMIT_DECISION', elapsedMs, actionId: selected });
    if (!transition.ok) return;
    const correct = selected === scenario.bestAction;
    const coverage = scanCoverage();
    const quality = selected === 'timeout' ? 0 : correct ? 1 : scenario.validActions.includes(selected) ? 0.35 : 0;
    const result: TrialResult = {
      id: crypto.randomUUID(), scenarioId: scenario.id, familyId: scenario.familyId, mode, split: scenario.split,
      action: selected, correct, actionQuality: quality,
      decisionTimeMs: selected === 'timeout' ? null : Math.round(transition.state.decision?.responseTimeMs ?? elapsedMs - machine.phaseStartedAtMs),
      scanCoverage: coverage,
      scanTimingMs: lastRelevantScanAt.current == null ? null : Math.max(0, Math.round(now - lastRelevantScanAt.current)),
      inputSource: source, createdAt: new Date().toISOString(),
    };
    const nextResults = [...resultsRef.current, result];
    resultsRef.current = nextResults;
    setResults(nextResults);
    setAction(selected);
    setMachine(transition.state);
    playCue(correct ? 'correct' : 'incorrect', preferences.sound);
  }, [action, inputSource, machine, mode, preferences.sound, scanCoverage, scenario, screen]);

  const completeSession = useCallback((finalResults: TrialResult[]) => {
    const session: SessionRecord = {
      id: crypto.randomUUID(), mode, split: 'train', startedAt: sessionStartedAt.current,
      completedAt: new Date().toISOString(), results: finalResults,
    };
    onComplete(session);
    setScreen('debrief');
  }, [mode, onComplete]);

  const pauseTraining = useCallback(() => {
    if (screen !== 'active' || paused) return;
    pauseStartedAt.current = performance.now();
    setPaused(true);
  }, [paused, screen]);

  const resumeTraining = useCallback(() => {
    if (!paused) return;
    const now = performance.now();
    if (pauseStartedAt.current != null) trialClockStartedAt.current += now - pauseStartedAt.current;
    pauseStartedAt.current = null;
    setPaused(false);
  }, [paused]);

  const repeatSession = useCallback(() => {
    setTrialIndex(0);
    setPhaseProgress(0);
    setYaw(0);
    setVisited({ left: false, right: false });
    setAction(undefined);
    setResults([]);
    setPaused(false);
    setInputSource('keyboard');
    setShowExit(false);
    setCountdown(3);
    resultsRef.current = [];
    pauseStartedAt.current = null;
    lastRelevantScanAt.current = null;
    sessionStartedAt.current = new Date().toISOString();
    trialClockStartedAt.current = performance.now();
    setMachine(createInitialTrainingState(scenarioToTrainingFlow(queue[0]!)));
    setScreen('setup');
  }, [queue]);

  useEffect(() => {
    if (screen !== 'countdown') return;
    const timeout = window.setTimeout(() => {
      if (countdown <= 1) {
        trialClockStartedAt.current = performance.now();
        setMachine(startScenarioMachine(queue[0]!));
        setScreen('active');
        playCue('ready', preferences.sound);
      } else setCountdown((value) => value - 1);
    }, 820);
    return () => window.clearTimeout(timeout);
  }, [countdown, preferences.sound, queue, screen]);

  useEffect(() => {
    if (screen !== 'active' || paused) return;
    let frame = 0;
    const tick = (now: number) => {
      const elapsedMs = Math.max(machine.elapsedMs, now - trialClockStartedAt.current);
      const transition = advanceTraining(machine, elapsedMs);
      if (!transition.ok) return;
      const definition = transition.state.phasePlan[transition.state.phaseIndex];
      if (definition?.durationMs && transition.state.phase !== 'complete' && transition.state.phase !== 'ready') {
        setPhaseProgress(Math.min(1, Math.max(0, (elapsedMs - transition.state.phaseStartedAtMs) / definition.durationMs)));
      } else setPhaseProgress(0);

      if (machine.phase === 'decision' && transition.state.phase === 'feedback' && transition.state.decision?.status === 'timed-out' && !action) {
        setMachine(transition.state);
        submitAction('timeout');
        return;
      }
      if (machine.phase !== 'decision' && transition.state.phase === 'decision') playCue('ready', preferences.sound);
      if (transition.state.phase === 'complete' && machine.phase !== 'complete') {
        const nextIndex = trialIndex + 1;
        if (nextIndex >= queue.length) {
          completeSession(resultsRef.current);
          return;
        }
        setTrialIndex(nextIndex);
        setMachine(startScenarioMachine(queue[nextIndex]!));
        setYaw(0); setVisited({ left: false, right: false }); setAction(undefined);
        lastRelevantScanAt.current = null;
        trialClockStartedAt.current = now;
        return;
      }
      if (transition.state !== machine) setMachine(transition.state);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [action, completeSession, machine, paused, preferences.sound, queue, screen, submitAction, trialIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key === 'Escape') {
        if (screen !== 'active') return;
        event.preventDefault();
        if (paused) resumeTraining(); else pauseTraining();
        return;
      }
      if (screen !== 'active' || paused) return;
      if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') { event.preventDefault(); changeYaw(-58, 'keyboard'); }
      if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') { event.preventDefault(); changeYaw(58, 'keyboard'); }
      if (event.key === 'ArrowUp' || event.key.toLowerCase() === 'w') { event.preventDefault(); changeYaw(0, 'keyboard'); }
      if (machine.phase === 'decision') {
        const index = Number.parseInt(event.key, 10) - 1;
        const selected = scenario.validActions[index];
        if (selected) submitAction(selected, 'keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [changeYaw, machine.phase, pauseTraining, paused, resumeTraining, scenario.validActions, screen, submitAction]);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) pauseTraining(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pauseTraining]);

  if (screen === 'setup') {
    return (
      <div className="session-setup">
        <header className="session-setup-header"><button className="icon-button" onClick={onExit} aria-label="Zurück"><ArrowLeft /></button><span className="brand-word">PERCEPTION</span><span className="setup-step">SETUP · 01</span></header>
        <main className="setup-content">
          <div className="setup-copy"><span className="eyebrow lime">{meta.eyebrow} · HEUTIGE EINHEIT</span><h1>{meta.title}</h1><p>{meta.description}</p></div>
          <section className="setup-card">
            <div className="setup-card-top"><div><span className="eyebrow">DEIN ZIEL</span><h2>{scenario.briefing}</h2></div><span className="time-badge"><Timer size={16} /> {meta.duration}</span></div>
            <div className="setup-steps">
              <div><span>01</span><div><strong>Information erarbeiten</strong><p>Nutze A / D, Pfeiltasten oder Wischen, um vor der Ballannahme zu scannen.</p></div></div>
              <div><span>02</span><div><strong>Fußballaktion ausführen</strong><p>Wähle Pass, Drehung, Carry oder Pressing direkt — kein Multiple Choice Quiz.</p></div></div>
              <div><span>03</span><div><strong>Konkretes Feedback</strong><p>Du siehst, was du erkannt hast und welche Handlung die Situation löst.</p></div></div>
            </div>
            <div className="device-row">
              <div className="device-status"><Keyboard size={20} /><div><strong>Tastatur / Touch</strong><span>Bereit</span></div><Check size={18} /></div>
              <button className={`device-status interactive ${cameraLive ? 'selected' : ''}`} onClick={() => { const next = !cameraRequested; setCameraRequested(next); onPreferencesChange({ ...preferences, cameraEnabled: next }); }}>
                <ScanFace size={20} /><div><strong>Kopfbewegung</strong><span>{cameraLabel}{preferences.cameraYawInverted ? ' · Richtung invertiert' : ''}</span></div><span className="toggle-dot" />
              </button>
            </div>
            {cameraRequested && <p className="privacy-note"><Camera size={16} /> Die Kamera erkennt ungefähre Kopfbewegungen lokal auf deinem Gerät. Sie misst keine Augenbewegungen und speichert keine Bilder. {headTracking.message}</p>}
            <button className="primary-button large full" onClick={() => { setCountdown(3); setScreen('countdown'); }}>Probe & Einheit starten <ChevronRight size={19} /></button>
            <p className="setup-note">{queue.length} Situationen · adaptives Entscheidungsfenster {scenario.decisionWindowMs} ms · als Training gewertet</p>
          </section>
        </main>
      </div>
    );
  }

  if (screen === 'countdown') {
    return <div className="session-countdown"><span className="eyebrow">FIND SPACE</span><strong key={countdown}>{countdown}</strong><p>Scanne, bevor der Ball kommt.</p></div>;
  }

  if (screen === 'debrief') {
    const correct = results.filter((result) => result.correct);
    const accuracy = Math.round((correct.length / Math.max(1, results.length)) * 100);
    const medianTimes = correct.flatMap((result) => result.decisionTimeMs == null ? [] : [result.decisionTimeMs]).sort((a, b) => a - b);
    const median = medianTimes[Math.floor(medianTimes.length / 2)] ?? null;
    const coverage = Math.round(results.reduce((sum, result) => sum + result.scanCoverage, 0) / Math.max(1, results.length) * 100);
    const insight = accuracy >= 75
      ? 'Du hast die freie Option zuverlässig erkannt. Dein nächster Hebel ist ein späterer, relevanter Scan.'
      : 'Deine Entscheidung war klarer, wenn du beide Seiten vor der Ballannahme erfasst hast.';
    return (
      <div className="debrief-page">
        <header className="debrief-header"><span className="brand-word">PERCEPTION</span><span className="eyebrow">EINHEIT ABGESCHLOSSEN</span></header>
        <main className="debrief-content">
          <span className="success-mark"><Check /></span><span className="eyebrow lime">DEINE ERKENNTNIS</span><h1>{insight}</h1>
          <div className="debrief-metrics">
            <article><span>ENTSCHEIDUNGSQUALITÄT</span><strong>{accuracy}%</strong><small>{correct.length} von {results.length} passend</small></article>
            <article><span>ENTSCHEIDUNGSZEIT</span><strong>{median ?? '—'}{median ? ' ms' : ''}</strong><small>Median passender Aktionen</small></article>
            <article><span>SCAN-ABDECKUNG</span><strong>{coverage}%</strong><small>Relevante Räume</small></article>
          </div>
          <section className="next-focus"><Eye size={22} /><div><span>NÄCHSTER FOKUS</span><strong>{coverage < 70 ? 'Prüfe beide Schultern, bevor der Ball rollt.' : 'Halte den letzten Scan näher an der Ballannahme.'}</strong></div></section>
          <div className="debrief-actions"><button className="secondary-button" onClick={repeatSession}><RotateCcw size={17} /> Einheit wiederholen</button><button className="primary-button" onClick={onExit}>Zur Übersicht <ChevronRight size={18} /></button></div>
          <p className="evidence-caption">Diese Werte beschreiben deine Leistung in der App. Ein Transfer auf das Spielfeld wird nicht automatisch behauptet.</p>
        </main>
      </div>
    );
  }

  const currentResult = results.at(-1);
  const shouldOcclude = phase === 'occlusion' && mode === 'read-play';
  const isDecision = machine.phase === 'decision';
  return (
    <div
      className={`training-session phase-${phase}`}
      onPointerDown={(event) => { dragStart.current = event.clientX; }}
      onPointerMove={(event) => {
        if (dragStart.current == null || event.buttons === 0) return;
        const delta = event.clientX - dragStart.current;
        changeYaw(yaw - delta * 0.24, event.pointerType === 'touch' ? 'touch' : 'pointer');
        dragStart.current = event.clientX;
      }}
      onPointerUp={() => { dragStart.current = null; }}
    >
      <Scene3D scenario={scenario} phase={scenePhase} yaw={yaw} progress={phaseProgress} action={action} reducedMotion={preferences.reducedMotion} />
      {shouldOcclude && <div className="occlusion-layer"><span className="eyebrow">BILD WEG</span><strong>Handle aus den frühen Informationen.</strong></div>}
      {phase === 'occlusion' && mode === 'situation-memory' && <div className="memory-mask"><span>Situationsbild behalten</span></div>}
      <header className="training-hud top">
        <button className="hud-button" onClick={pauseTraining} aria-label="Training pausieren"><CirclePause size={21} /><span>Pause</span></button>
        <div className="hud-center"><span>{meta.eyebrow}</span><strong>Situation {trialIndex + 1} / {queue.length}</strong></div>
        <div className="hud-status"><span className={`status-dot ${cameraLive ? 'on' : ''}`} /><span>{cameraLive ? cameraLabel : 'Manuell'}</span><button onClick={() => onPreferencesChange({ ...preferences, sound: !preferences.sound })} aria-label={preferences.sound ? 'Ton ausschalten' : 'Ton einschalten'}>{preferences.sound ? <Volume2 size={19} /> : <VolumeX size={19} />}</button></div>
      </header>
      <div className="phase-cue" aria-live="polite">
        <span className="eyebrow">{phase === 'decision' ? 'JETZT HANDELN' : scenario.coachingCue}</span>
        <strong>{phase === 'scan' ? 'Prüfe den Raum.' : phase === 'decision' ? 'Spiele die Situation.' : phase === 'occlusion' ? 'Information behalten.' : scenario.title}</strong>
      </div>
      {isDecision && (
        <div className="decision-panel">
          <div className="decision-timer"><i style={{ transform: `scaleX(${1 - phaseProgress})` }} /></div>
          <div className="action-grid">
            {scenario.validActions.map((item, index) => <button key={item} onClick={() => submitAction(item, 'pointer')}><span>{index + 1}</span>{ACTION_LABELS[item]}</button>)}
          </div>
        </div>
      )}
      {phase === 'feedback' && currentResult && (
        <div className={`trial-feedback ${currentResult.correct ? 'correct' : 'incorrect'}`} aria-live="assertive">
          <span className="feedback-mark">{currentResult.correct ? <Check /> : <X />}</span>
          <div><span className="eyebrow">{currentResult.correct ? 'FRÜH ERKANNT · PASSENDE AKTION' : currentResult.action === 'timeout' ? 'ZEITFENSTER VORBEI' : 'OPTION ÜBERSEHEN'}</span><strong>{scenario.explanation}</strong></div>
          <span>{currentResult.decisionTimeMs ? `${currentResult.decisionTimeMs} ms` : 'Timeout'}</span>
        </div>
      )}
      <div className="look-controls" aria-label="Blickrichtung steuern"><button onClick={() => changeYaw(-58, 'touch')}>Links</button><button onClick={() => changeYaw(0, 'touch')}>Ball</button><button onClick={() => changeYaw(58, 'touch')}>Rechts</button></div>
      {paused && (
        <div className="pause-overlay" role="dialog" aria-modal="true" aria-labelledby="pause-title">
          <div className="pause-card"><span className="eyebrow">TRAINING PAUSIERT</span><h2 id="pause-title">Kurz sammeln.</h2><p>Dein aktueller Versuch bleibt an derselben Stelle.</p><button className="primary-button full" onClick={resumeTraining}>Fortsetzen</button><button className="secondary-button full" onClick={() => setShowExit(true)}>Einheit beenden</button></div>
        </div>
      )}
      {showExit && (
        <div className="pause-overlay top-layer" role="alertdialog" aria-modal="true" aria-labelledby="exit-title"><div className="pause-card"><span className="eyebrow">EINHEIT BEENDEN</span><h2 id="exit-title">Fortschritt dieser Einheit verwerfen?</h2><p>Abgeschlossene Situationen werden erst am Ende der Einheit gespeichert.</p><button className="danger-button full" onClick={onExit}>Beenden</button><button className="secondary-button full" onClick={() => setShowExit(false)}>Zurück</button></div></div>
      )}
    </div>
  );
}
