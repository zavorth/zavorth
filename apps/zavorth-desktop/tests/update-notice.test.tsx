// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';

import { activeSurfaceStore } from '../src/core/shell/SurfaceBus';
import type { DesktopUpdateResult } from '../src/core/settings/updaterClient';
import { UpdateNoticeHost } from '../src/presentation/shell/UpdateNoticeHost';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DISMISSED_KEY = 'zavorth.desktop.update.dismissedVersion';

const available = (version: string): DesktopUpdateResult => ({
  status: 'available',
  version,
  url: `https://github.com/zavorth/zavorth/releases/tag/v${version}`,
});

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

function renderHost(check: () => Promise<DesktopUpdateResult>): {
  container: HTMLElement;
  unmount: () => void;
} {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <UpdateNoticeHost check={check} delayMs={0} />
      </I18nProvider>,
    );
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function noticeOf(container: HTMLElement): Element | null {
  return container.querySelector('[data-testid="desktop-update-notice"]');
}

describe('the update notice', () => {
  beforeEach(() => {
    localStorage.clear();
    activeSurfaceStore.set('workspace');
  });

  afterEach(() => {
    localStorage.clear();
    activeSurfaceStore.set('workspace');
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('shows a newer release and dismisses it for that exact version', async () => {
    const { container, unmount } = renderHost(async () => available('1.2.3'));
    await flush();

    expect(noticeOf(container)).not.toBeNull();
    expect(container.textContent).toContain('1.2.3');
    expect(container.textContent).toContain(EN_MESSAGES['action.download']);

    const dismiss = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(EN_MESSAGES['action.dismiss']),
    );
    expect(dismiss).toBeDefined();
    act(() => {
      dismiss!.click();
    });

    expect(noticeOf(container)).toBeNull();
    expect(localStorage.getItem(DISMISSED_KEY)).toBe('1.2.3');
    unmount();
  });

  it('stays quiet for the dismissed version and speaks again for a newer one', async () => {
    localStorage.setItem(DISMISSED_KEY, '1.2.3');

    const first = renderHost(async () => available('1.2.3'));
    await flush();
    expect(noticeOf(first.container)).toBeNull();
    first.unmount();

    const second = renderHost(async () => available('1.2.4'));
    await flush();
    expect(noticeOf(second.container)).not.toBeNull();
    expect(second.container.textContent).toContain('1.2.4');
    second.unmount();
  });

  it('never renders for up-to-date, unavailable or error states', async () => {
    for (const status of ['up-to-date', 'unavailable', 'error'] as const) {
      const view = renderHost(async () => ({ status }));
      await flush();
      expect(noticeOf(view.container)).toBeNull();
      view.unmount();
    }
  });

  it('waits for the workspace surface', async () => {
    activeSurfaceStore.set('onboarding');
    const view = renderHost(async () => available('2.0.0'));
    await flush();
    expect(noticeOf(view.container)).toBeNull();

    act(() => {
      activeSurfaceStore.set('workspace');
    });
    expect(noticeOf(view.container)).not.toBeNull();
    view.unmount();
  });
});
