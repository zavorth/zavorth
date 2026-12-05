// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { I18nProvider } from '../src/i18n';
import type { ZavorthLocale } from '../src/i18n';

/**
 * The direction of the document is published once, by the provider.
 *
 * These suites prove the one writer exists and follows the locale: a
 * right-to-left locale paints a right-to-left document, and the same
 * provider, given an English locale, paints a left-to-right one again.
 */

interface MountedProvider {
  /** Renders the provider again with another locale. */
  setLocale(locale: ZavorthLocale): Promise<void>;
  unmount(): void;
}

async function mountProvider(locale: ZavorthLocale): Promise<MountedProvider> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  const setLocale = async (next: ZavorthLocale): Promise<void> => {
    await act(async () => {
      root.render(
        <I18nProvider locale={next}>
          <span />
        </I18nProvider>,
      );
    });
  };

  await setLocale(locale);

  return {
    setLocale,
    unmount(): void {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('the direction the provider publishes', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  afterEach(() => {
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
    document.body.innerHTML = '';
  });

  for (const locale of ['ar', 'he', 'fa'] as const) {
    it(`paints a right-to-left document for ${locale}`, async () => {
      const provider = await mountProvider(locale);

      expect(document.documentElement.dir).toBe('rtl');
      expect(document.documentElement.lang).toBe(locale);

      provider.unmount();
    });
  }

  it('paints a left-to-right document again when the locale changes', async () => {
    const provider = await mountProvider('ar');

    expect(document.documentElement.dir).toBe('rtl');

    await provider.setLocale('en');

    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');

    provider.unmount();
  });
});
