// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { ThemeProvider, useTheme } from '../src/themes/provider';
import type { ThemeContextValue } from '../src/themes/provider';
import { paletteStorageKey, ZAVORTH_THEME_SKIN_KEY } from '../src/themes/storage';
import { render } from './harness';

/**
 * The provider owns two decisions the operator can get wrong: what is
 * committed and what is only being looked at. These suites prove the two
 * never blur into each other — a preview paints and writes nothing, and a
 * commit writes the whole skin, in both modes, so the next window can paint
 * it before the bundle loads.
 */

interface ProbeProps {
  readonly publish: (theme: ThemeContextValue) => void;
}

function Probe({ publish }: ProbeProps): null {
  const theme = useTheme();

  useEffect(() => {
    publish(theme);
  }, [publish, theme]);

  return null;
}

async function mountProvider(): Promise<{
  theme: () => ThemeContextValue;
  unmount: () => void;
}> {
  let current: ThemeContextValue | null = null;

  const view = await render(
    <ThemeProvider>
      <Probe publish={(value) => { current = value; }} />
    </ThemeProvider>,
  );

  return {
    theme: () => {
      if (current === null) throw new Error('The provider never published its theme.');
      return current;
    },
    unmount: view.unmount,
  };
}

/** The inline overrides the engine wrote on the document root. */
function paintedOverrides(): string {
  return document.documentElement.getAttribute('style') ?? '';
}

describe('the theme provider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-zv-mode');
    document.documentElement.removeAttribute('data-zv-skin');
    document.documentElement.removeAttribute('style');
  });

  it('paints the skin the operator committed', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().setSkin('nord');
    });

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('nord');
    expect(window.localStorage.getItem(ZAVORTH_THEME_SKIN_KEY)).toBe('nord');

    provider.unmount();
  });

  it('paints a preview without committing it', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().setSkin('nord');
    });
    await act(async () => {
      provider.theme().previewSkin('dracula');
    });

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('dracula');
    expect(window.localStorage.getItem(ZAVORTH_THEME_SKIN_KEY)).toBe('nord');

    provider.unmount();
  });

  it('writes nothing to the cache while a preview is on screen', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().previewSkin('nord');
    });

    expect(window.localStorage.getItem(paletteStorageKey('light'))).toBeNull();
    expect(window.localStorage.getItem(paletteStorageKey('dark'))).toBeNull();

    provider.unmount();
  });

  it('goes back to the committed skin when the preview ends', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().setSkin('nord');
    });
    await act(async () => {
      provider.theme().previewSkin('dracula');
    });
    await act(async () => {
      provider.theme().clearPreview();
    });

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('nord');

    provider.unmount();
  });

  it('caches the committed skin in both modes', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().setSkin('nord');
    });

    const light = window.localStorage.getItem(paletteStorageKey('light'));
    const dark = window.localStorage.getItem(paletteStorageKey('dark'));

    expect(light).not.toBeNull();
    expect(dark).not.toBeNull();
    expect(JSON.parse(light as string)['surface-canvas']).toBe('#eceff4');
    expect(JSON.parse(dark as string)['surface-canvas']).toBe('#2e3440');

    provider.unmount();
  });

  it('leaves the default skin to the stylesheet', async () => {
    const provider = await mountProvider();

    await act(async () => {
      provider.theme().setSkin('nord');
    });
    await act(async () => {
      provider.theme().setSkin('zavorth');
    });

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('zavorth');
    expect(paintedOverrides()).toBe('');

    provider.unmount();
  });

  it('follows a decision made in another window', async () => {
    const provider = await mountProvider();

    await act(async () => {
      window.localStorage.setItem(ZAVORTH_THEME_SKIN_KEY, 'gruvbox');
      window.dispatchEvent(new StorageEvent('storage', { key: ZAVORTH_THEME_SKIN_KEY }));
    });

    expect(document.documentElement.getAttribute('data-zv-skin')).toBe('gruvbox');

    provider.unmount();
  });
});
