// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntroRevealSurface } from '../src/app/intro-reveal/intro-reveal-surface';
import {
  $introReveal,
  finishIntroReveal,
  hasSeenIntroReveal,
  startIntroReveal,
} from '../src/app/intro-reveal/intro-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function renderUi(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(ui));
  return container;
}

describe('Intro Reveal legacy transfer', () => {
  beforeEach(() => {
    localStorage.clear();
    $introReveal.set({ phase: 'hidden' });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: vi.fn(),
      ipcSend: vi.fn(),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
      findInPage: vi.fn(),
      findNext: vi.fn(),
      findPrevious: vi.fn(),
      stopFindInPage: vi.fn(),
      onFoundInPage: vi.fn(() => () => {}),
      requestMicrophoneAccess: vi.fn(),
      introReveal: {
        open: vi.fn().mockResolvedValue({ ok: true }),
        close: vi.fn().mockResolvedValue({ ok: true }),
        skip: vi.fn(),
        ready: vi.fn(),
        onSkip: vi.fn(() => () => {}),
        onClosed: vi.fn(() => () => {}),
      },
    } as unknown as Window['zavorthDesktop'];
  });

  afterEach(() => {
    for (const root of roots.splice(0)) act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('tracks intro reveal play -> finish lifecycle and marks seen', () => {
    expect(hasSeenIntroReveal()).toBe(false);
    startIntroReveal();
    expect($introReveal.get().phase).toBe('playing');
    expect(window.zavorthDesktop?.introReveal?.open).toHaveBeenCalledWith({ hideMain: true });

    finishIntroReveal();
    expect($introReveal.get().phase).toBe('hidden');
    expect(hasSeenIntroReveal()).toBe(true);
    expect(window.zavorthDesktop?.introReveal?.close).toHaveBeenCalledWith({ showMain: true });
  });

  it('activates Skip only once when Enter is pressed on its button', () => {
    const container = renderUi(<IntroRevealSurface />);
    const skipButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Skip',
    );
    expect(skipButton).toBeDefined();

    act(() => {
      skipButton!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      skipButton!.click();
    });

    expect(window.zavorthDesktop?.introReveal?.skip).toHaveBeenCalledTimes(1);
  });

  it('focuses and names the intro dialog, draws one continuous connector, and coalesces Skip', () => {
    const container = renderUi(<IntroRevealSurface />);
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('Zavorth introduction');
    expect(document.activeElement).toBe(dialog);
    expect(container.querySelector('[data-testid="intro-viewport-connector"] path')?.getAttribute('d'))
      .toBe('M 0 15 C 21 15, 27 44, 48 44');
    expect(container.querySelector('.dither')).not.toBeNull();

    const skipButton = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Skip',
    );
    expect(skipButton).toBeDefined();
    act(() => skipButton!.click());
    expect(window.zavorthDesktop?.introReveal?.skip).toHaveBeenCalledTimes(1);

    act(() => {
      dialog!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(window.zavorthDesktop?.introReveal?.skip).toHaveBeenCalledTimes(1);
  });
});
