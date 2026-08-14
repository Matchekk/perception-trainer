// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';

afterEach(cleanup);

describe('camera settings', () => {
  it('lets the user persistently invert horizontal head movement', async () => {
    const user = userEvent.setup();
    render(<App />);

    const settingsButtons = await screen.findAllByRole('button', { name: 'Einstellungen' });
    await user.click(settingsButtons[0]!);

    const inversion = screen.getByRole('button', { name: /Kamerarichtung umkehren/ });
    expect(inversion).toHaveAttribute('aria-pressed', 'false');
    await user.click(inversion);
    expect(inversion).toHaveAttribute('aria-pressed', 'true');
  });
});
