import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clearLocalData } from '../storage';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  failed: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Die Anwendung konnte nicht dargestellt werden.', error, info);
  }

  private resetLocalData = async () => {
    const confirmed = window.confirm(
      'Lokale Trainingsdaten und Einstellungen auf diesem Gerät löschen? Diese Aktion kann nicht rückgängig gemacht werden.',
    );
    if (!confirmed) return;

    await clearLocalData();
    window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="app-fatal-error" role="alert">
        <span className="brand-symbol" aria-hidden="true">P</span>
        <h1>Perception konnte nicht gestartet werden</h1>
        <p>Deine Seite ist erreichbar, aber lokale Daten oder ein Browserfehler haben den Start unterbrochen.</p>
        <div>
          <button className="primary-button" onClick={() => window.location.reload()}>Neu laden</button>
          <button className="secondary-button" onClick={() => void this.resetLocalData()}>Lokale Daten zurücksetzen</button>
        </div>
      </main>
    );
  }
}
