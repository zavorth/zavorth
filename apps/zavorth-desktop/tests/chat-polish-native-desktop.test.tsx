// @vitest-environment jsdom
import { act } from 'react';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, EN_MESSAGES, pt } from '@zavorth/ui';
import { RichMessageBody } from '@zavorth/ui/features/chat';
import { sanitizeWindowBounds } from '../electron/window-bounds';
import { TurnFailureCard } from '../src/presentation/zones/workspace/TurnFailureCard';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';
import { SessionSwitcherModal } from '../src/presentation/shell/SessionSwitcherModal';
import { HapticsSettingsPanel } from '../src/presentation/zones/settings/panels/HapticsSettingsPanel';
import {
  activeSessionIdStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import {
  recordGatewaySessionUsage,
  resetTokenomicsForTests,
} from '../src/core/tokens/tokenomicsStore';

function mountPt(node: React.ReactElement): HTMLDivElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <I18nProvider locale="pt" catalog={{ ...EN_MESSAGES, ...pt }}>
        {node}
      </I18nProvider>,
    );
  });
  return host;
}

describe('Phase 7: Visual Refinements, Chat Parity, Composer Intelligence & Electron Native', () => {
  beforeEach(() => {
    localStorage.clear();
    resetTokenomicsForTests();
    sessionsStore.set([]);
    activeSessionIdStore.set('');
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('sanitizes persisted Electron window bounds and recenters off-screen coordinates', () => {
    const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }];

    const tiny = sanitizeWindowBounds({ width: 320, height: 240, x: 100, y: 80 }, displays);
    expect(tiny.width).toBe(960);
    expect(tiny.height).toBe(640);
    expect(tiny.x).toBe(100);

    const disconnectedMonitor = sanitizeWindowBounds(
      { width: 1400, height: 900, x: 3500, y: 200, isMaximized: true },
      displays,
    );
    expect(disconnectedMonitor.x).toBe(260);
    expect(disconnectedMonitor.y).toBe(90);
    expect(disconnectedMonitor.isMaximized).toBe(true);
  });

  it('shows human-friendly copy inside TurnFailureCard while keeping raw errors tucked in details', () => {
    const container = mountPt(
      <TurnFailureCard
        errorText="context_length_exceeded: maximum context length is 128000 tokens"
        provider="openai"
      />,
    );

    expect(container.textContent).toContain('Conversa muito longa');
    expect(container.textContent).toContain('excede a janela de contexto');
    expect(container.querySelector('.zv-failure-card__diagnostics-pre')).toBeNull();

    const detailsToggle = container.querySelector('.zv-failure-card__diagnostics-toggle') as HTMLButtonElement | null;
    expect(detailsToggle).not.toBeNull();
    act(() => {
      detailsToggle?.click();
    });
    expect(container.querySelector('.zv-failure-card__diagnostics-pre')?.textContent).toContain(
      'context_length_exceeded',
    );
  });

  it('supports JSON tree toggle and collapse/expand on long RichCodeBlock content', () => {
    const longJson = JSON.stringify(
      Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`key_${i}`, { value: i }])),
      null,
      2,
    );
    const markdown = `\`\`\`json\n${longJson}\n\`\`\``;
    const container = mountPt(<RichMessageBody content={markdown} />);

    const jsonToggle = container.querySelector('[data-testid="code-block-json-toggle"]') as HTMLButtonElement | null;
    const expandToggle = container.querySelector('[data-testid="code-block-expand-toggle"]') as HTMLButtonElement | null;
    expect(jsonToggle).not.toBeNull();
    expect(expandToggle).not.toBeNull();

    act(() => {
      jsonToggle?.click();
    });
    expect(container.querySelector('[data-testid="code-block-json-tree"]')).not.toBeNull();

    act(() => {
      expandToggle?.click();
    });
    expect(expandToggle?.textContent).toContain('Recolher');
  });

  it('renders interactive Context Ring popover with live tokenomics and Web Search toggle in TwoLineComposer', () => {
    const now = Date.now();
    sessionsStore.set([
      {
        id: 'session-p7-ctx',
        title: 'Sessão Fase 7',
        isPinned: false,
        createdAt: now,
        updatedAt: now,
        messages: [],
        subagents: [],
        activeTasks: [],
      },
    ]);
    activeSessionIdStore.set('session-p7-ctx');
    recordGatewaySessionUsage({
      sessionId: 'session-p7-ctx',
      model: 'claude-sonnet-4-5',
      inputTokens: 42000,
      outputTokens: 8000,
      totalTokens: 50000,
    });

    const container = mountPt(<TwoLineComposer />);

    const ringBtn = container.querySelector('[data-testid="composer-context-ring"]') as HTMLButtonElement | null;
    expect(ringBtn).not.toBeNull();
    act(() => {
      ringBtn?.click();
    });

    const popover = container.querySelector('[data-testid="composer-context-popover"]');
    expect(popover).not.toBeNull();
    expect(popover?.textContent).toContain('50');
    expect(popover?.querySelector('[data-testid="composer-context-compact-btn"]')).not.toBeNull();

    const attachTrigger = container.querySelector('[data-testid="composer-attach-trigger"]') as HTMLButtonElement | null;
    expect(attachTrigger).not.toBeNull();
    act(() => {
      attachTrigger?.click();
    });
    const webToggle = container.querySelector('[data-testid="composer-web-search-toggle"]') as HTMLButtonElement | null;
    expect(webToggle).not.toBeNull();
    act(() => {
      webToggle?.click();
    });
    expect(container.querySelector('[data-testid="composer-web-search-pill"]')).not.toBeNull();
  });

  it('switches conversations cleanly via Ctrl+Tab in SessionSwitcherModal and keeps HapticsSettingsPanel simple', () => {
    const now = Date.now();
    sessionsStore.set([
      {
        id: 'sess-alpha',
        title: 'Conversa Alpha',
        isPinned: false,
        createdAt: now - 5000,
        updatedAt: now - 1000,
        messages: [],
        subagents: [],
        activeTasks: [],
      },
      {
        id: 'sess-beta',
        title: 'Conversa Beta',
        isPinned: false,
        createdAt: now - 4000,
        updatedAt: now,
        messages: [],
        subagents: [],
        activeTasks: [],
      },
    ]);
    activeSessionIdStore.set('sess-beta');

    const host = mountPt(
      <>
        <SessionSwitcherModal />
        <HapticsSettingsPanel />
      </>,
    );

    expect(host.textContent).not.toContain('ADR-004');
    expect(host.textContent).not.toContain('zavorth.settings.haptics.muted');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, bubbles: true }));
    });
    expect(host.querySelector('[data-testid="session-switcher-modal"]')).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(activeSessionIdStore.get()).toBe('sess-alpha');
  });
});
