// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, RootErrorBoundary } from '@zavorth/ui';
import {
  inferErrorSurface,
  userFacingErrorMessage,
} from '../src/core/failure/errorSurfaceInference';
import { TurnFailureCard } from '../src/presentation/zones/workspace/TurnFailureCard';
import { SidebarConnectionStatus } from '../src/presentation/zones/sidebar/SidebarConnectionStatus';
import { RewindPickerModal } from '../src/presentation/zones/workspace/RewindPickerModal';
import { HapticsSettingsPanel } from '../src/presentation/zones/settings/panels/HapticsSettingsPanel';
import { VibeHeartField } from '../src/presentation/zones/workspace/VibeHeartField';
import {
  COMPLETION_SOUND_PRESETS,
  completionSoundEnabledStore,
  completionSoundPresetStore,
  shouldTriggerVibeHearts,
  triggerVibeHeartsBurst,
  vibeHeartsEnabledStore,
} from '../src/core/motion/CompletionSoundBus';
import { sessionsStore, activeSessionIdStore } from '../src/core/session/SessionBus';
import { settingsTabStore } from '../src/core/settings/SettingsBus';
import { activeSurfaceStore, openSurface } from '../src/core/shell/SurfaceBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function mountPt(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="pt">{ui}</I18nProvider>);
  });
  return container;
}

describe('Phase 6: Resilience, Recovery Cards, Sensory Audio/Haptics & Microinteractions', () => {
  beforeEach(() => {
    localStorage.clear();
    completionSoundEnabledStore.set(true);
    completionSoundPresetStore.set(1);
    vibeHeartsEnabledStore.set(true);
    openSurface('workspace');
  });

  afterEach(() => {
    while (roots.length > 0) {
      const r = roots.pop();
      act(() => {
        r?.unmount();
      });
    }
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('infers protocol error surfaces and renders actionable TurnFailureCard buttons', () => {
    const oauthSurface = inferErrorSurface({
      errorText: 'HTTP 401 OAuth token expired for openai',
      provider: 'openai',
    });
    expect(oauthSurface.layer).toBe('auth');
    expect(oauthSurface.authKind).toBe('oauth');

    const ctxSurface = inferErrorSurface({
      errorText: 'context_length_exceeded: maximum context length reached',
      model: 'gpt-4.1',
    });
    expect(ctxSurface.code).toBe('context_overflow');

    // Gemini/HTTP provider failures must classify to a known (non-unknown)
    // code so raw technical text is suppressed behind the failure card.
    const badRequestSurface = inferErrorSurface({
      errorText: '400 INVALID_ARGUMENT: request payload malformed',
    });
    expect(badRequestSurface.code).toBe('format_error');
    expect(badRequestSurface.retryable).toBe(false);

    const permissionSurface = inferErrorSurface({
      errorText: '403 PERMISSION_DENIED: caller does not have permission',
    });
    expect(permissionSurface.code).toBe('provider_policy_blocked');
    expect(permissionSurface.retryable).toBe(false);

    const quotaSurface = inferErrorSurface({
      errorText: 'RESOURCE_EXHAUSTED: quota exceeded for quota metric',
    });
    expect(quotaSurface.code).toBe('rate_limit');

    // Sanitized bubble copy must never leak raw codes/messages.
    for (const surface of [badRequestSurface, permissionSurface, quotaSurface]) {
      const copy = userFacingErrorMessage(surface);
      expect(copy).not.toContain('INVALID_ARGUMENT');
      expect(copy).not.toContain('PERMISSION_DENIED');
      expect(copy).not.toContain('RESOURCE_EXHAUSTED');
      expect(copy).not.toContain('403');
      expect(copy.length).toBeGreaterThan(0);
    }
    const unknownCopy = userFacingErrorMessage(
      inferErrorSurface({ errorText: 'kaboom trace 0xDEAD' }),
    );
    expect(unknownCopy).not.toContain('kaboom');

    const onCompress = vi.fn();
    const container = mountPt(
      <TurnFailureCard
        errorText="context_length_exceeded: maximum context length reached"
        model="gpt-4.1"
        onCompress={onCompress}
      />,
    );
    expect(container.querySelector('[data-testid="assistant-turn-failure-card"]')).not.toBeNull();

    const compressBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /comprimir|compact/i.test(b.textContent ?? ''),
    );
    expect(compressBtn).toBeDefined();
    act(() => {
      compressBtn?.click();
    });
    expect(onCompress).toHaveBeenCalledTimes(1);

    const authContainer = mountPt(
      <TurnFailureCard errorText="401 invalid_api_key rejected by provider" provider="anthropic" />,
    );
    const switchProviderBtn = Array.from(authContainer.querySelectorAll('button')).find((b) =>
      /provedor|switch provider/i.test(b.textContent ?? ''),
    );
    expect(switchProviderBtn).toBeDefined();
    act(() => {
      switchProviderBtn?.click();
    });
    expect(activeSurfaceStore.get()).toBe('settings');
    expect(settingsTabStore.get()).toBe('models');

    const updateKeyBtn = Array.from(authContainer.querySelectorAll('button')).find((b) =>
      /chave|api key/i.test(b.textContent ?? ''),
    );
    expect(updateKeyBtn).toBeDefined();
    act(() => {
      updateKeyBtn?.click();
    });
    expect(activeSurfaceStore.get()).toBe('settings');
    expect(settingsTabStore.get()).toBe('providers');
  });

  it('renders RootErrorBoundary modal FailureCard on uncaught render crash', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Crashy: React.FC = () => {
      throw new Error('Synthetic root crash check');
    };
    const container = mountPt(
      <RootErrorBoundary>
        <Crashy />
      </RootErrorBoundary>,
    );
    expect(container.textContent).toContain('Synthetic root crash check');
    spy.mockRestore();
  });

  it('renders SidebarConnectionStatus and Rewind confirmation with dont-ask-again persistence', () => {
    const sidebarStatus = mountPt(<SidebarConnectionStatus />);
    expect(sidebarStatus.querySelector('[data-testid="sidebar-connection-status"]')).not.toBeNull();

    sessionsStore.set([
      {
        id: 'sess-rewind-test',
        title: 'Test Session',
        isPinned: false,
        workspaceId: 'default',
        createdAt: Date.now() - 10000,
        updatedAt: Date.now(),
        subagents: [],
        activeTasks: [],
        messages: [
          { id: 'u1', role: 'user', content: 'First prompt', timestamp: Date.now() - 5000 },
          { id: 'a1', role: 'assistant', content: 'First answer', timestamp: Date.now() - 4000 },
        ],
      },
    ]);
    activeSessionIdStore.set('sess-rewind-test');

    const rewindContainer = mountPt(
      <RewindPickerModal isOpen sessionId="sess-rewind-test" onClose={vi.fn()} />,
    );
    const restoreBtn = rewindContainer.querySelector(
      '[data-testid="rewind-restore-btn"]',
    ) as HTMLButtonElement;
    expect(restoreBtn).not.toBeNull();

    act(() => {
      restoreBtn.click();
    });

    const confirmPanel = rewindContainer.querySelector('[data-testid="rewind-confirm-panel"]');
    expect(confirmPanel).not.toBeNull();

    const skipCheckbox = rewindContainer.querySelector(
      '[data-testid="rewind-skip-confirm-checkbox"]',
    ) as HTMLInputElement;
    act(() => {
      skipCheckbox.click();
    });

    const proceedBtn = rewindContainer.querySelector(
      '[data-testid="rewind-confirm-proceed-btn"]',
    ) as HTMLButtonElement;
    act(() => {
      proceedBtn.click();
    });

    expect(localStorage.getItem('zavorth:skip-rewind-confirm')).toBe('true');
  });

  it('exposes all 14 completion sound presets in HapticsSettingsPanel and bursts VibeHeartField', () => {
    expect(COMPLETION_SOUND_PRESETS.length).toBe(14);
    expect(shouldTriggerVibeHearts('Perfeito! ❤️')).toBe(true);
    expect(shouldTriggerVibeHearts('Normal technical command')).toBe(false);

    const hapticsContainer = mountPt(<HapticsSettingsPanel />);
    const select = hapticsContainer.querySelector(
      '[data-testid="haptics-completion-preset-select"]',
    ) as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.options.length).toBe(14);

    const previewBtn = hapticsContainer.querySelector(
      '[data-testid="haptics-completion-preview-btn"]',
    ) as HTMLButtonElement;
    expect(() =>
      act(() => {
        previewBtn.click();
      }),
    ).not.toThrow();

    const vibeContainer = mountPt(<VibeHeartField />);
    expect(vibeContainer.querySelector('[data-testid="vibe-heart-field"]')).toBeNull();
    act(() => {
      triggerVibeHeartsBurst(6);
    });
    const field = vibeContainer.querySelector('[data-testid="vibe-heart-field"]');
    expect(field).not.toBeNull();
    expect(field?.querySelectorAll('.zv-vibe-heart').length).toBe(6);
  });
});
