import { ArrowLeftRight, Camera, Check, Moon, RotateCcw, Sun, Volume2, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import type { ModeId, Preferences, SessionRecord, ViewId } from './domain';
import { clearLocalData, defaultPreferences, loadPreferences, loadSessions, savePreferences, saveSession } from './storage';
import { DevelopmentView } from './views/DevelopmentView';
import { ProfileView } from './views/ProfileView';
import { TodayView } from './views/TodayView';
import { TrainingView } from './views/TrainingView';

const TrainingSession = lazy(() => import('./components/TrainingSession').then((module) => ({ default: module.TrainingSession })));

export function App() {
  const [view, setView] = useState<ViewId>('today');
  const [activeMode, setActiveMode] = useState<ModeId>();
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    Promise.all([loadSessions(), loadPreferences()])
      .then(([storedSessions, storedPreferences]) => {
        setSessions(storedSessions);
        setPreferences(storedPreferences);
      })
      .catch((error: unknown) => console.error('Lokale Daten konnten nicht geladen werden.', error))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
    document.documentElement.classList.toggle('reduced-motion', preferences.reducedMotion);
    document.documentElement.classList.toggle('high-contrast', preferences.highContrast);
    if (loaded) void savePreferences(preferences);
  }, [loaded, preferences]);

  const updatePreferences = (next: Preferences) => setPreferences(next);

  const handleComplete = (session: SessionRecord) => {
    setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)]);
    void saveSession(session).catch((error: unknown) => console.error('Einheit konnte nicht gespeichert werden.', error));
  };

  const handleReset = async () => {
    await clearLocalData();
    setSessions([]);
    setPreferences(defaultPreferences);
    setConfirmReset(false);
    setSettingsOpen(false);
  };

  if (!loaded) return <div className="app-loading"><span className="brand-symbol">P</span><span>Perception wird vorbereitet</span></div>;

  if (activeMode) {
    return (
      <Suspense fallback={<div className="app-loading"><span className="brand-symbol">P</span><span>3D-Szene wird vorbereitet</span></div>}>
        <TrainingSession
          mode={activeMode}
          previousSessions={sessions}
          preferences={preferences}
          onPreferencesChange={updatePreferences}
          onComplete={handleComplete}
          onExit={() => setActiveMode(undefined)}
        />
      </Suspense>
    );
  }

  const startOfWeek = new Date();
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7));
  const weeklySessions = sessions.filter((session) => Date.parse(session.completedAt) >= startOfWeek.getTime()).length;

  return (
    <>
      <AppShell activeView={view} weeklySessions={weeklySessions} onNavigate={setView} onSettings={() => setSettingsOpen(true)}>
        {view === 'today' && <TodayView sessions={sessions} onStart={setActiveMode} onOpenTraining={() => setView('training')} />}
        {view === 'training' && <TrainingView onStart={setActiveMode} />}
        {view === 'development' && <DevelopmentView sessions={sessions} />}
        {view === 'profile' && <ProfileView sessions={sessions} preferences={preferences} onSettings={() => setSettingsOpen(true)} />}
      </AppShell>
      {settingsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setSettingsOpen(false); }}>
          <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <header><div><span className="eyebrow">DEIN SETUP</span><h2 id="settings-title">Einstellungen</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Einstellungen schließen"><X /></button></header>
            <div className="settings-section">
              <span className="settings-label">DARSTELLUNG</span>
              <button className="setting-row" onClick={() => updatePreferences({ ...preferences, theme: preferences.theme === 'dark' ? 'light' : 'dark' })}>
                {preferences.theme === 'dark' ? <Moon /> : <Sun />}<div><strong>Farbschema</strong><span>Ruhige Darstellung für jede Umgebung</span></div><span className="setting-value">{preferences.theme === 'dark' ? 'Dunkel' : 'Hell'}</span>
              </button>
              <button className="setting-row" onClick={() => updatePreferences({ ...preferences, reducedMotion: !preferences.reducedMotion })}>
                <RotateCcw /><div><strong>Reduzierte Bewegung</strong><span>Weniger Kamerafahrten und Übergänge</span></div><span className={`switch ${preferences.reducedMotion ? 'on' : ''}`}><i /></span>
              </button>
              <button className="setting-row" onClick={() => updatePreferences({ ...preferences, highContrast: !preferences.highContrast })}>
                <Check /><div><strong>Hoher Kontrast</strong><span>Konturen und Fokus deutlicher darstellen</span></div><span className={`switch ${preferences.highContrast ? 'on' : ''}`}><i /></span>
              </button>
            </div>
            <div className="settings-section">
              <span className="settings-label">TRAINING</span>
              <button className="setting-row" onClick={() => updatePreferences({ ...preferences, sound: !preferences.sound })}>
                <Volume2 /><div><strong>Audiohinweise</strong><span>Signalton und Feedbackereignisse</span></div><span className={`switch ${preferences.sound ? 'on' : ''}`}><i /></span>
              </button>
              <button className="setting-row" onClick={() => updatePreferences({ ...preferences, cameraEnabled: !preferences.cameraEnabled })}>
                <Camera /><div><strong>Kopfbewegung erkennen</strong><span>Optional, lokal verarbeitet, kein Eye Tracking</span></div><span className={`switch ${preferences.cameraEnabled ? 'on' : ''}`}><i /></span>
              </button>
              <button
                className="setting-row"
                aria-pressed={preferences.cameraYawInverted}
                onClick={() => updatePreferences({ ...preferences, cameraYawInverted: !preferences.cameraYawInverted })}
              >
                <ArrowLeftRight /><div><strong>Kamerarichtung umkehren</strong><span>Aktivieren, wenn links und rechts vertauscht reagieren</span></div><span className={`switch ${preferences.cameraYawInverted ? 'on' : ''}`}><i /></span>
              </button>
            </div>
            <div className="settings-section danger-zone">
              <span className="settings-label">LOKALE DATEN</span>
              {!confirmReset ? <button className="text-danger" onClick={() => setConfirmReset(true)}>Trainingsdaten dieses Geräts löschen</button> : <div className="reset-confirm"><p><strong>Lokale Trainingsdaten löschen?</strong><br />Sessions, persönliche Baselines und Einstellungen werden dauerhaft von diesem Gerät entfernt.</p><div><button className="danger-button" onClick={() => void handleReset()}>Endgültig löschen</button><button className="secondary-button" onClick={() => setConfirmReset(false)}>Abbrechen</button></div></div>}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
