import { Camera, CircleUserRound, Database, Gamepad2, ShieldCheck } from 'lucide-react';
import type { Preferences, SessionRecord } from '../domain';

export function ProfileView({ sessions, preferences, onSettings }: { sessions: readonly SessionRecord[]; preferences: Preferences; onSettings: () => void }) {
  const attempts = sessions.reduce((sum, session) => sum + session.results.length, 0);
  return (
    <div className="page">
      <header className="page-heading compact-heading"><div><span className="eyebrow">PROFIL & GERÄT</span><h1>Dein Setup.<br />Deine Daten.</h1><p>Alles bleibt lokal auf diesem Gerät. Kamera und Sound steuerst du jederzeit selbst.</p></div></header>
      <section className="profile-grid">
        <article className="player-profile-card">
          <div className="avatar"><CircleUserRound size={42} /></div><span className="eyebrow">SPIELERPROFIL</span><h2>Mati</h2><p>Zentrales Mittelfeld · 6 / 8 / 10</p>
          <div className="profile-stats"><div><strong>{sessions.length}</strong><span>Einheiten</span></div><div><strong>{attempts}</strong><span>Situationen</span></div><div><strong>0</strong><span>Wochenserie</span></div></div>
        </article>
        <div className="settings-list">
          <button onClick={onSettings}><Gamepad2 /><div><strong>Steuerung & Komfort</strong><span>Tastatur, Touch, reduzierte Bewegung</span></div><span>{preferences.reducedMotion ? 'Reduziert' : 'Standard'}</span></button>
          <button onClick={onSettings}><Camera /><div><strong>Kopfbewegung</strong><span>Optional, lokal verarbeitet, kein Eye Tracking</span></div><span>{preferences.cameraEnabled ? preferences.cameraYawInverted ? 'Invertiert' : 'Aktiv' : 'Aus'}</span></button>
          <button onClick={onSettings}><Database /><div><strong>Lokale Trainingsdaten</strong><span>IndexedDB auf diesem Gerät</span></div><span>{sessions.length} Einheiten</span></button>
          <button onClick={onSettings}><ShieldCheck /><div><strong>Datenschutz</strong><span>Keine Frames oder Rohbilder gespeichert</span></div><span>Lokal</span></button>
        </div>
      </section>
    </div>
  );
}
