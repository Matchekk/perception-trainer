import { Activity, BarChart3, CircleUserRound, Dumbbell, Settings, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ViewId } from '../domain';

const navItems: { id: ViewId; label: string; icon: typeof Activity }[] = [
  { id: 'today', label: 'Heute', icon: Sparkles },
  { id: 'training', label: 'Training', icon: Dumbbell },
  { id: 'development', label: 'Entwicklung', icon: BarChart3 },
  { id: 'profile', label: 'Profil', icon: CircleUserRound },
];

interface AppShellProps {
  activeView: ViewId;
  weeklySessions: number;
  onNavigate: (view: ViewId) => void;
  onSettings: () => void;
  children: ReactNode;
}

export function AppShell({ activeView, weeklySessions, onNavigate, onSettings, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Zum Inhalt springen</a>
      <aside className="side-nav" aria-label="Hauptnavigation">
        <button className="brand-mark" onClick={() => onNavigate('today')} aria-label="Perception Startseite">
          <span className="brand-symbol" aria-hidden="true">P</span>
          <span className="brand-word">PERCEPTION</span>
        </button>
        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-link ${activeView === item.id ? 'active' : ''}`}
                onClick={() => onNavigate(item.id)}
                aria-current={activeView === item.id ? 'page' : undefined}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="nav-foot">
          <div className="week-chip" aria-label={`Wochenziel: ${weeklySessions} von 3 Einheiten`}>
            <span className="week-chip-label">WOCHENZIEL</span>
            <span><strong>{weeklySessions}</strong> / 3 Einheiten</span>
            <span className="week-track"><i style={{ width: `${Math.min(100, weeklySessions / 3 * 100)}%` }} /></span>
          </div>
          <button className="nav-link" onClick={onSettings}>
            <Settings size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>Einstellungen</span>
          </button>
        </div>
      </aside>

      <header className="mobile-header">
        <button className="brand-mark compact" onClick={() => onNavigate('today')} aria-label="Perception Startseite">
          <span className="brand-symbol" aria-hidden="true">P</span>
          <span className="brand-word">PERCEPTION</span>
        </button>
        <button className="icon-button" onClick={onSettings} aria-label="Einstellungen öffnen"><Settings size={20} /></button>
      </header>

      <main id="main-content" className="app-main" tabIndex={-1}>{children}</main>

      <nav className="bottom-nav" aria-label="Mobile Hauptnavigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} className={activeView === item.id ? 'active' : ''} onClick={() => onNavigate(item.id)} aria-current={activeView === item.id ? 'page' : undefined}>
              <Icon size={21} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
