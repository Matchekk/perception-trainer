// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPreferences } from '../storage';
import { TrainingSession } from './TrainingSession';

vi.mock('./Scene3D', () => ({ Scene3D: () => <div data-testid="scene" /> }));
afterEach(cleanup);

describe('TrainingSession setup', () => {
  it('does not request a camera before an explicit session action', () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    render(<TrainingSession mode="scan-receive" previousSessions={[]} preferences={{ ...defaultPreferences, cameraEnabled: true }} onPreferencesChange={vi.fn()} onComplete={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Scan & Receive' })).toBeInTheDocument();
    expect(screen.getByText('Tippen zum Aktivieren')).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('offers an equal no-camera path into the playable session', () => {
    render(<TrainingSession mode="read-play" previousSessions={[]} preferences={defaultPreferences} onPreferencesChange={vi.fn()} onComplete={vi.fn()} onExit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Probe & Einheit starten/i }));
    expect(screen.getByText('FIND SPACE')).toBeInTheDocument();
  });
});
