// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { RemoteMachinesPanel } from '@/presentation/zones/settings/panels/RemoteMachinesPanel';
import { SettingsGroupPanel } from '@/presentation/zones/settings/SettingsGroupPanel';
import { BotScreenPane } from '@/presentation/zones/workspace/BotScreenPane';
import {
  TrajectoryInspectorDrawer,
  safeFormatToolPayload,
} from '@/presentation/zones/workspace/TrajectoryInspectorDrawer';
import { formatDroppedPathsForShell } from '@/presentation/zones/workspace/TerminalPane';
import { KanbanBoardView } from '@/presentation/zones/kanban/KanbanBoardView';
import { $kanbanCards } from '@/core/kanban/KanbanStore';
import { botsStore } from '@/core/gateway/GatewayStores';
import { profilesRegistryStore } from '@/core/shell/LayoutBus';
import { $botScreen, resetBotScreen } from '@/core/screen/botScreenStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(ui: React.ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(<I18nProvider locale="pt">{ui}</I18nProvider>);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

function setNativeValue(element: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 4 — Refinements, Remote Machines, Inspector, Terminal Drag-Drop & Kanban Drawer', () => {
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    resetBotScreen();
    profilesRegistryStore.set([
      { id: 'default', label: 'Local Host', url: 'ws://127.0.0.1:18789', isDefault: true, kind: 'local' },
    ]);
    $kanbanCards.set([]);
    botsStore.set([
      {
        id: 'bot-ops',
        name: 'Infra Sentinel',
        status: 'idle',
      } as never,
    ]);
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('renders SettingsGroupPanel sub-tabs in a single non-wrapping horizontal bar', () => {
    const onSelect = vi.fn();
    const { container, unmount } = mount(
      <SettingsGroupPanel
        group={{
          id: 'privacy',
          memberIds: ['safety', 'grants', 'vault', 'memory', 'sessions'],
          aliasMemberIds: {},
          defaultMemberId: 'safety',
        }}
        label="Privacidade e Segurança"
        activeSection="grants"
        tabs={[
          { id: 'safety', label: 'Segurança', icon: 'chrome.shield-check', render: () => <div>S</div> },
          { id: 'grants', label: 'Aprovações', icon: 'chrome.shield-check', render: () => <div>G</div> },
          { id: 'vault', label: 'Cofre', icon: 'chrome.shield', render: () => <div>V</div> },
          { id: 'memory', label: 'Memória', icon: 'chrome.database', render: () => <div>M</div> },
          { id: 'sessions', label: 'Sessões', icon: 'chrome.history', render: () => <div>H</div> },
        ]}
        onSelectSection={onSelect}
      />,
    );
    cleanups.push(unmount);

    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist).not.toBeNull();
    expect(tablist?.className).not.toContain('flex-wrap');
    expect(tablist?.className).toContain('border-b');

    const vaultTab = container.querySelector('[data-testid="settings-group-section-vault"]') as HTMLButtonElement;
    act(() => {
      vaultTab.click();
    });
    expect(onSelect).toHaveBeenCalledWith('vault');
  });

  it('renders OpenBot-style minimal edge-to-edge BotScreenPane without shouting badges', () => {
    $botScreen.set({
      sessionId: 'sess-1',
      viewerId: 'viewer-1',
      phase: 'live',
      available: true,
      streaming: true,
      holder: 'human',
      epoch: 2,
      reason: 'operator-request',
      frameDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      frameWidth: 1280,
      frameHeight: 720,
      takingOver: false,
      error: null,
    });

    const rpc = {
      request: vi.fn().mockResolvedValue({ available: true, holder: 'human', epoch: 2, reason: null, streaming: true }),
    };

    const { container, unmount } = mount(<BotScreenPane sessionId="sess-1" rpc={rpc} />);
    cleanups.push(unmount);

    expect(container.querySelector('[data-testid="bot-screen-pane"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="bot-screen-holder-chip"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="bot-screen-hand-back"]')).not.toBeNull();
    expect(container.textContent).not.toContain('SEU CONTROLE');
  });

  it('adds and probes a remote machine in RemoteMachinesPanel', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const { container, unmount } = mount(<RemoteMachinesPanel />);
    cleanups.push(unmount);

    const addBtn = container.querySelector('[data-testid="machines-add-toggle-btn"]') as HTMLButtonElement;
    act(() => addBtn.click());

    const labelInput = container.querySelector('[data-testid="machines-label-input"]') as HTMLInputElement;
    const urlInput = container.querySelector('[data-testid="machines-url-input"]') as HTMLInputElement;
    act(() => {
      setNativeValue(labelInput, 'VPS Europa');
      setNativeValue(urlInput, 'wss://eu.vps.example:18789');
    });

    const form = container.querySelector('[data-testid="machines-add-form"]') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="machine-row-vps-europa"]')).not.toBeNull();

    const probeBtn = container.querySelector('[data-testid="machine-probe-btn-vps-europa"]') as HTMLButtonElement;
    await act(async () => {
      probeBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="machine-probe-status-vps-europa"]')).not.toBeNull();
  });

  it('expands tool call arguments and output inside TrajectoryInspectorDrawer', () => {
    const { container, unmount } = mount(
      <TrajectoryInspectorDrawer
        isOpen={true}
        onClose={vi.fn()}
        turnId="turn-42"
        toolCalls={[
          {
            id: 'call-1',
            toolName: 'remote_shell',
            args: { host: 'vps-eu', command: 'uptime' },
            status: 'success',
            result: 'up 14 days, load average: 0.12',
            durationMs: 184,
          },
        ]}
      />,
    );
    cleanups.push(unmount);

    expect(container.querySelector('[data-testid="trajectory-tool-details-call-1"]')).toBeNull();
    const toggle = container.querySelector('[data-testid="trajectory-tool-toggle-call-1"]') as HTMLButtonElement;
    act(() => toggle.click());

    const details = container.querySelector('[data-testid="trajectory-tool-details-call-1"]');
    expect(details).not.toBeNull();
    expect(details?.textContent).toContain('vps-eu');
    expect(details?.textContent).toContain('up 14 days');
    expect(safeFormatToolPayload({ ok: true })).toContain('"ok": true');
  });

  it('quotes dropped file paths safely for PowerShell and POSIX shells', () => {
    expect(
      formatDroppedPathsForShell(["C:\\My Docs\\report's.pdf", 'plain.txt'], 'powershell'),
    ).toBe("'C:\\My Docs\\report''s.pdf' plain.txt");

    expect(
      formatDroppedPathsForShell(["/tmp/my file's.log"], 'bash'),
    ).toBe("'/tmp/my file'\\''s.log'");
  });

  it('opens Kanban Card Details Drawer on click and updates assigned agent', () => {
    $kanbanCards.set([
      {
        id: 'card-1',
        title: 'Auditar VPS de produção',
        description: 'Verificar uso de disco e backups.',
        priority: 'high',
        column: 'in_progress',
        sessionId: null,
        botName: null,
        createdAtIso: '2026-12-06T12:00:00.000Z',
      },
    ]);

    const { container, unmount } = mount(<KanbanBoardView />);
    cleanups.push(unmount);

    const cardEl = container.querySelector('[data-testid="kanban-card-card-1"]') as HTMLElement;
    act(() => cardEl.click());
    expect(container.querySelector('[data-testid="kanban-details-drawer"]')).not.toBeNull();

    const assigneeSelect = container.querySelector('[data-testid="kanban-drawer-assignee"]') as HTMLSelectElement;
    act(() => {
      setNativeValue(assigneeSelect, 'Infra Sentinel');
    });

    expect($kanbanCards.get()[0]?.botName).toBe('Infra Sentinel');
  });
});
