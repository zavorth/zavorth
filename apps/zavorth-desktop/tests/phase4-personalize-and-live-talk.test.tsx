import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { PersonalizeExtensionsSection } from '../src/presentation/zones/marketplace/PersonalizeExtensionsSection';
import { LiveTalkDockedCard } from '../src/presentation/zones/composer/LiveTalkDockedCard';
import {
  isWslMountPath,
  windowsPathToWslPath,
  wslPathToWindowsPath,
} from '../electron/services/WslPathBridgeService';
import { buildSshTunnelArgs } from '../electron/services/SshRemoteLifecycleService';

describe('Phases 4 & 5 — Docked Live Talk, Personalizar Extensions & Electron WSL/SSH Bridges', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('renders clean connector cards and opens modals only when clicked', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <PersonalizeExtensionsSection />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-telegram"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-custodian"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-activity-pulse"]')).not.toBeNull();

    act(() => {
      (
        container.querySelector('[data-testid="personalize-connect-activity-pulse"]') as HTMLButtonElement
      ).click();
    });
    expect(container.querySelector('[data-testid="personalize-modal-activity-pulse"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="personalize-modal-close"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => root.unmount());
  });

  it('renders LiveTalkDockedCard with blue listening / emerald speaking phases and controls', () => {
    const onEnd = vi.fn();
    const onPhaseChange = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <LiveTalkDockedCard
            active={true}
            isAgentBusy={false}
            onSubmitTranscript={() => undefined}
            onPhaseChange={onPhaseChange}
            onEnd={onEnd}
          />
        </I18nProvider>,
      );
    });

    const card = container.querySelector('[data-testid="live-talk-docked-card"]');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-phase')).toBe('listening');

    // Cycle playback speed
    const speedBtn = container.querySelector('[data-testid="live-talk-speed-btn"]') as HTMLButtonElement;
    expect(speedBtn.textContent).toContain('1x');
    act(() => {
      speedBtn.click();
    });
    expect(speedBtn.textContent).toContain('1.25x');

    // Switch to agent speaking phase
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <LiveTalkDockedCard
            active={true}
            isAgentBusy={true}
            onSubmitTranscript={() => undefined}
            onPhaseChange={onPhaseChange}
            onEnd={onEnd}
          />
        </I18nProvider>,
      );
    });
    expect(
      container.querySelector('[data-testid="live-talk-docked-card"]')?.getAttribute('data-phase'),
    ).toBe('speaking');

    // End conversation (triggers smooth closing animation before invoking onEnd)
    vi.useFakeTimers();
    act(() => {
      (container.querySelector('[data-testid="live-talk-end-btn"]') as HTMLButtonElement).click();
    });
    expect(
      container.querySelector('[data-testid="live-talk-docked-card"]')?.getAttribute('data-closing'),
    ).toBe('true');
    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(onEnd).toHaveBeenCalledTimes(1);
    vi.useRealTimers();

    act(() => root.unmount());
  });

  it('translates Windows <-> WSL paths and validates SSH tunnel argv safely', () => {
    expect(windowsPathToWslPath('C:\\DEV WORKSPACE\\Projetos\\Zavorth')).toBe(
      '/mnt/c/DEV WORKSPACE/Projetos/Zavorth',
    );
    expect(wslPathToWindowsPath('/mnt/d/work/repo')).toBe('D:\\work\\repo');
    expect(isWslMountPath('/mnt/c/Users')).toBe(true);
    expect(isWslMountPath('/home/dev')).toBe(false);

    const safeArgs = buildSshTunnelArgs({
      host: 'prod-node.internal',
      user: 'zavorth',
      port: 2222,
      localPort: 18789,
      remotePort: 18789,
    });
    expect(safeArgs).not.toBeNull();
    expect(safeArgs).toContain('zavorth@prod-node.internal');
    expect(safeArgs).toContain('127.0.0.1:18789:127.0.0.1:18789');

    // Rejects injection attempts and invalid flags
    expect(
      buildSshTunnelArgs({
        host: '-oProxyCommand=evil',
        localPort: 18789,
        remotePort: 18789,
      }),
    ).toBeNull();
    expect(
      buildSshTunnelArgs({
        host: 'node; rm -rf /',
        localPort: 18789,
        remotePort: 18789,
      }),
    ).toBeNull();
  });
});
