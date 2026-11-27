// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import { PetOverlayApp } from '../src/app/pet-overlay/pet-overlay-app';
import {
  $petActivity,
  $petInfo,
  derivePetState,
  nextScaleFromWheel,
  overlayWindowSize,
  setPetInfo,
} from '../src/app/pet-overlay/pet-state';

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

describe('Pet Overlay legacy transfer', () => {
  beforeEach(() => {
    setPetInfo({ enabled: false });
    $petActivity.set({});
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
      petOverlay: {
        open: vi.fn().mockResolvedValue({ ok: true }),
        close: vi.fn().mockResolvedValue({ ok: true }),
        setBounds: vi.fn(),
        setIgnoreMouse: vi.fn(),
        setFocusable: vi.fn(),
        pushState: vi.fn(),
        control: vi.fn(),
        onState: vi.fn(() => () => {}),
        onControl: vi.fn(() => () => {}),
      },
    } as unknown as Window['zavorthDesktop'];
  });

  afterEach(() => {
    for (const root of roots.splice(0)) act(() => root.unmount());
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('derives pet state in priority order and scales overlay bounds cleanly', () => {
    expect(derivePetState({ error: true, celebrate: true })).toBe('failed');
    expect(derivePetState({ celebrate: true, busy: true })).toBe('jump');
    expect(derivePetState({ awaitingInput: true, busy: true })).toBe('waiting');
    expect(derivePetState({ busy: true })).toBe('run');
    expect(derivePetState({})).toBe('idle');

    expect(overlayWindowSize(192, 208, 0.33)).toEqual({ width: 240, height: 300 });
    expect(nextScaleFromWheel(1.0, -100)).toBeGreaterThan(1.0);
  });

  it('renders PetOverlayApp when enabled and opens composer on click', () => {
    vi.useFakeTimers();
    setPetInfo({
      enabled: true,
      slug: 'aegis',
      displayName: 'Aegis',
      spritesheetBase64: 'AAAA',
      frameW: 192,
      frameH: 208,
      scale: 0.33,
    });
    $petActivity.set({ busy: true });

    const container = renderUi(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <PetOverlayApp />
      </I18nProvider>,
    );

    expect(container.querySelector('[data-testid="pet-overlay-surface"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pet-bubble"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pet-sprite-canvas"]')).not.toBeNull();

    const dragHandle = container.querySelector('[data-testid="pet-overlay-drag-handle"]') as HTMLElement;
    act(() => {
      dragHandle.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
      dragHandle.dispatchEvent(new MouseEvent('pointerup', { button: 0, bubbles: true }));
      vi.advanceTimersByTime(300);
    });

    expect(container.querySelector('[data-testid="pet-overlay-composer-input"]')).not.toBeNull();
    expect($petInfo.get().enabled).toBe(true);
  });
});
