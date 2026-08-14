// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
afterEach(cleanup);

describe('AppShell', () => {
  it('exposes the four primary destinations and current weekly progress', () => {
    const navigate = vi.fn();
    render(<AppShell activeView="today" weeklySessions={2} onNavigate={navigate} onSettings={vi.fn()}><p>Inhalt</p></AppShell>);
    expect(screen.getAllByRole('navigation')).toHaveLength(2);
    expect(screen.getByLabelText('Wochenziel: 2 von 3 Einheiten')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Training' })[0]!);
    expect(navigate).toHaveBeenCalledWith('training');
  });
});
