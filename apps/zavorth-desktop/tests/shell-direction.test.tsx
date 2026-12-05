// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useStore } from '@nanostores/react';
import { I18nProvider } from '@zavorth/ui';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { localeOverridesStore, localeStore } from '../src/core/i18n/LocaleBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The document follows the live locale.
 *
 * The desktop mounts the localization provider at its root, the way
 * `src/main.tsx` does, and the provider is what publishes the direction. The
 * suite mounts the same shape here: a store-driven locale, an override table
 * and the provider. A right-to-left locale has to paint a right-to-left
 * document, and switching back to English has to paint it left-to-right
 * again — without the shell deciding any of it.
 */

/** The overrides of a locale that has none, kept stable between renders. */
const NO_OVERRIDES: Readonly<Record<string, string>> = {};

function Root(): React.ReactElement {
  const locale = useStore(localeStore);
  const overridesByLocale = useStore(localeOverridesStore);
  const overrides = overridesByLocale[locale] ?? NO_OVERRIDES;

  return (
    <I18nProvider locale={locale} overrides={overrides}>
      <span />
    </I18nProvider>
  );
}

function renderRoot(): { unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(<Root />);
  });

  return {
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('the direction of the desktop document', () => {
  beforeEach(() => {
    localeStore.set('en');
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  afterEach(() => {
    localeStore.set('en');
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
    document.body.innerHTML = '';
  });

  it('follows the live locale into right-to-left and back', async () => {
    await act(async () => {
      localeStore.set('ar');
    });

    const view = renderRoot();

    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    await act(async () => {
      localeStore.set('en');
    });

    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');

    view.unmount();
  });
});
