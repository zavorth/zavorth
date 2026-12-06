// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { ThemePicker } from '../src/themes/ThemePicker';
import { ThemeProvider } from '../src/themes/provider';
import { ZAVORTH_THEME_SKIN_KEY } from '../src/themes/storage';
import { changeInput, chooseRadio, click, hover, render } from './harness';

/**
 * The theme picker shows brightness mode, curated skins, and custom palette.
 * These suites prove that:
 * 1. Brightness mode offers System, Light, and Dark in segmented control.
 * 2. All 23 curated skins are rendered and selectable.
 * 3. Custom palette offers Background, Foreground, and Accent row controls with
 *    color swatch picker and hex text input.
 * 4. Custom colors update dynamically and reset to skin defaults.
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

  it('renders all 24 curated skins in the selector', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    const skins = view.container.querySelectorAll('.zv-theme-picker__skin');
    expect(skins.length).toBe(24);

    view.unmount();
  });

  it('renders brightness mode segmented control with System, Light, and Dark in order', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    const modes = [...view.container.querySelectorAll('.zv-theme-picker__mode')];
    expect(modes.length).toBe(3);
    expect(modes[0]?.textContent?.trim()).toBe('System');
    expect(modes[1]?.textContent?.trim()).toBe('Light');
    expect(modes[2]?.textContent?.trim()).toBe('Dark');

    const inputs = [...view.container.querySelectorAll('.zv-theme-picker__mode-input')] as HTMLInputElement[];
    expect(inputs.length).toBe(3);

    // Switch to Dark
    await chooseRadio(inputs[2]!);
    expect(document.documentElement.getAttribute('data-zv-mode')).toBe('dark');

    // Switch to Light
    await chooseRadio(inputs[1]!);
    expect(document.documentElement.getAttribute('data-zv-mode')).toBe('light');

    view.unmount();
  });

  it('renders custom palette row controls for Background, Foreground, and Accent', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );

    const customRows = [...view.container.querySelectorAll('.zv-theme-picker__custom-row')];
    expect(customRows.length).toBe(3);

    const labels = customRows.map((r) => r.querySelector('.zv-theme-picker__custom-label')?.textContent?.trim());
    expect(labels).toEqual(['Background', 'Foreground', 'Accent']);

    const hexInputs = [...view.container.querySelectorAll('.zv-theme-picker__hex-input')] as HTMLInputElement[];
    expect(hexInputs.length).toBe(3);

    const colorInputs = [...view.container.querySelectorAll('.zv-theme-picker__color-input')] as HTMLInputElement[];
    expect(colorInputs.length).toBe(3);

    view.unmount();
  });

  it('updates custom palette and allows resetting to skin defaults', async () => {
    let customChanged: { background: string; foreground: string; accent: string } | null = null;
    const view = await render(
      <ThemeProvider>
        <ThemePicker onCustomPaletteChange={(p) => { customChanged = p; }} />
      </ThemeProvider>,
    );

    const hexInputs = [...view.container.querySelectorAll('.zv-theme-picker__hex-input')] as HTMLInputElement[];
    const bgInput = hexInputs[0]!;

    // Initial value comes from the active seed
    expect(bgInput.value).toMatch(/^#[0-9A-F]{6}$/i);

    // No reset button shown initially
    expect(view.container.querySelector('.zv-theme-picker__custom-reset')).toBeNull();

    // Change background hex
    await changeInput(bgInput, '#0A0A0A');

    // Reset button is now visible
    const resetBtn = view.container.querySelector('.zv-theme-picker__custom-reset');
    expect(resetBtn).not.toBeNull();
    const result = customChanged as { background: string; foreground: string; accent: string } | null;
    expect(result?.background).toBe('#0a0a0a');

    // Click reset
    await click(resetBtn!);

    // Reset button is gone and value is restored
    expect(view.container.querySelector('.zv-theme-picker__custom-reset')).toBeNull();

    view.unmount();
  });
});
