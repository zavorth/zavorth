// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { ThemePicker } from '../src/themes/ThemePicker';
import { ThemeProvider } from '../src/themes/provider';
import { ZAVORTH_THEME_SKIN_KEY } from '../src/themes/storage';
import { hover, render } from './harness';

/**
 * The picker shows two different things at once: what the operator chose and
 * what they are looking at right now. These suites prove the two markers do
 * not blur into each other — a preview moves the palette, not the selection.
 */

function tileFor(container: HTMLElement, name: string): HTMLElement {
  const tile = [...container.querySelectorAll('.zv-theme-picker__skin')].find((candidate) =>
    candidate.textContent?.includes(name),
  );

  if (!(tile instanceof HTMLElement)) {
    throw new Error(`The picker has no tile for ${name}.`);
  }

  return tile;
}

describe('the theme picker', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(ZAVORTH_THEME_SKIN_KEY, 'nord');
  });

  it('marks the committed skin as the selection', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    const nord = tileFor(view.container, 'Nord');
    const dracula = tileFor(view.container, 'Dracula');

    expect(nord.className).toContain('is-active');
    expect(nord.getAttribute('aria-pressed')).toBe('true');
    expect(dracula.getAttribute('aria-pressed')).toBe('false');

    view.unmount();
  });

  it('keeps the selection on the committed skin while another is previewed', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    const nord = tileFor(view.container, 'Nord');
    const dracula = tileFor(view.container, 'Dracula');

    await hover(dracula);

    expect(nord.className).toContain('is-active');
    expect(dracula.className).toContain('is-previewing');
    expect(dracula.className).not.toContain('is-active');

    view.unmount();
  });

  it('previews the palette of the skin under the pointer', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    await hover(tileFor(view.container, 'Dracula'));

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('dracula');
    expect(window.localStorage.getItem(ZAVORTH_THEME_SKIN_KEY)).toBe('nord');

    view.unmount();
  });
});
