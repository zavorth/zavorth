// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  activateWakeIndicator,
  clearWakeIndicator,
  companionMessageStore,
  companionMoodStore,
  companionSurfaceStateStore,
  createDesktopSurfaceHost,
  desktopZavorthHost,
  getOrCreateFloatingSurface,
  hideFloatingSurface,
  hudSurfaceStateStore,
  isFloatingSurfaceActive,
  islandModeStore,
  islandMoodStore,
  islandSurfaceStateStore,
  islandViewStore,
  quickEntrySurfaceStateStore,
  setQuickEntrySubmitHandler,
  showFloatingSurface,
  submitQuickEntryPrompt,
  syncWakeIndicatorWithVoice,
  toggleFloatingSurface,
  wakeIndicatorSurfaceStateStore,
} from '../src/core/surfaces/FloatingSurfaceBus';
import {
  DesktopCompanionSurface,
  DesktopHudSurface,
  DesktopIslandSurface,
  DesktopQuickEntrySurface,
  DesktopWakeIndicatorSurface,
  FloatingSurfacesHost,
} from '../src/presentation/surfaces';

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('Floating Surfaces Architecture (§15 F2 / ADR-007)', () => {
  beforeEach(() => {
    // Reset all surface states to hidden
    islandSurfaceStateStore.set('hidden');
    hudSurfaceStateStore.set('hidden');
    companionSurfaceStateStore.set('hidden');
    quickEntrySurfaceStateStore.set('hidden');
    wakeIndicatorSurfaceStateStore.set('hidden');
    islandModeStore.set('compact');
    islandViewStore.set('overview');
    islandMoodStore.set('working');
    companionMoodStore.set('idle');
    companionMessageStore.set('Ready to assist with your projects.');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('verifies ZavorthHost is the single window owner without BrowserWindow dependencies', async () => {
    const host = createDesktopSurfaceHost();
    expect(host.capabilities.kind).toBe('desktop');
    expect(host.capabilities.floatingSurfaces).toBeDefined();

    const controller = host.capabilities.floatingSurfaces!;
    const openRes = await controller.openSurface({
      id: 'surface-island',
      surfaceType: 'island',
      width: 640,
      height: 320,
    });
    expect(openRes).toEqual({ id: 'surface-island', ok: true });

    const openList = await controller.listOpenSurfaces?.();
    expect(openList).toContain('surface-island');

    await controller.closeSurface('surface-island');
    const closedList = await controller.listOpenSurfaces?.();
    expect(closedList).not.toContain('surface-island');
  });

  it('manages surface state machine transitions through FloatingSurfaceBus', () => {
    const islandInstance = getOrCreateFloatingSurface('island', desktopZavorthHost, {
      reducedMotion: true,
    });

    expect(islandSurfaceStateStore.get()).toBe('hidden');
    expect(isFloatingSurfaceActive('island')).toBe(false);

    showFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('visible');
    expect(isFloatingSurfaceActive('island')).toBe(true);

    toggleFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('hidden');
    expect(isFloatingSurfaceActive('island')).toBe(false);

    toggleFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('visible');

    hideFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('hidden');

    islandInstance.destroy();
  });

  it('integrates Voice Wake Indicator with detection and speech cycle', () => {
    getOrCreateFloatingSurface('wake-indicator', desktopZavorthHost, {
      reducedMotion: true,
    });

    activateWakeIndicator('hey zavorth');
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('visible');

    syncWakeIndicatorWithVoice(true, 'listening', 'run tests');
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('visible');

    clearWakeIndicator();
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('hidden');
  });

  it('bridges Quick Entry submit to primary handler and closes surface', () => {
    getOrCreateFloatingSurface('quick-entry', desktopZavorthHost, {
      reducedMotion: true,
    });

    const submitSpy = vi.fn();
    setQuickEntrySubmitHandler(submitSpy);

    showFloatingSurface('quick-entry');
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    submitQuickEntryPrompt('Analyze system architecture', 'current');
    expect(submitSpy).toHaveBeenCalledWith({
      text: 'Analyze system architecture',
      target: 'current',
    });
    expect(quickEntrySurfaceStateStore.get()).toBe('hidden');

    setQuickEntrySubmitHandler(null);
  });

  it('renders all 5 floating surfaces in DOM when active', () => {
    // Activate all 5 surfaces
    islandSurfaceStateStore.set('visible');
    hudSurfaceStateStore.set('visible');
    companionSurfaceStateStore.set('visible');
    quickEntrySurfaceStateStore.set('visible');
    wakeIndicatorSurfaceStateStore.set('visible');

    const view = renderNode(
      <I18nProvider locale="en">
        <FloatingSurfacesHost />
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="floating-surface-island"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-hud"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-companion"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-quick-entry"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-wake-indicator"]')).not.toBeNull();

    view.unmount();
  });

  it('does not render hidden surfaces in DOM', () => {
    islandSurfaceStateStore.set('hidden');
    hudSurfaceStateStore.set('hidden');
    companionSurfaceStateStore.set('hidden');
    quickEntrySurfaceStateStore.set('hidden');
    wakeIndicatorSurfaceStateStore.set('hidden');

    const view = renderNode(
      <I18nProvider locale="en">
        <FloatingSurfacesHost />
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="floating-surface-island"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-hud"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-companion"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-quick-entry"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-wake-indicator"]')).toBeNull();

    view.unmount();
  });
});
