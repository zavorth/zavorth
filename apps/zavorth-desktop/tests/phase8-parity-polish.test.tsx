// @vitest-environment jsdom
import { act } from 'react';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider, pt, SessionsSidebar } from '@zavorth/ui';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';
import { UsageAndCostsView } from '../src/presentation/zones/usage/UsageAndCostsView';
import { AppearancePanel } from '../src/presentation/zones/settings/panels/AppearancePanel';
import { AgentInspectorDrawer } from '../src/presentation/zones/bots/AgentInspectorDrawer';
import {
  activeSessionIdStore,
  botsStore,
  inspectedBotIdStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import {
  computeSessionTriageStatus,
  markSessionAsRead,
  markSessionAsUnread,
  resetSessionUnreadForTests,
  snoozedSessionsStore,
  snoozeSessionUntil,
} from '../src/core/session/sessionUnreadStore';
import { $usageCostsDashboard } from '../src/core/usage/UsageAnalyticsBus';
import {
  applyCustomTheme,
  customThemeStore,
  importThemeFromInput,
  parseCssVariablesTheme,
  THEME_PRESETS,
} from '../src/core/theme/CustomThemeBus';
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

describe('Phase 8 parity & UI refinement', () => {
  beforeEach(() => {
    localStorage.clear();
    resetTokenomicsForTests();
    resetSessionUnreadForTests();
    sessionsStore.set([]);
    activeSessionIdStore.set('');
    botsStore.set([]);
    inspectedBotIdStore.set(null);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('renders the refined compact context popover with continuous progress meter and compact tokens', () => {
    sessionsStore.set([
      {
        id: 'sess-p8-ctx',
        title: 'Context check',
        workspaceId: 'default',
        workspaceName: 'Default',
        isPinned: false,
        createdAt: 1000,
        updatedAt: 2000,
        messages: [
          { id: 'm1', role: 'user', content: 'Hello', timestamp: 1000 },
          { id: 'm2', role: 'assistant', content: 'Ready', timestamp: 1500 },
        ],
      },
    ]);
    activeSessionIdStore.set('sess-p8-ctx');
    recordGatewaySessionUsage({
      sessionId: 'sess-p8-ctx',
      model: 'claude-sonnet-4-5',
      inputTokens: 48_000,
      outputTokens: 6_400,
      totalTokens: 54_400,
    });

    const host = mountPt(<TwoLineComposer />);
    const ringBtn = host.querySelector('[data-testid="composer-context-ring"]') as HTMLButtonElement;
    expect(ringBtn).not.toBeNull();

    act(() => {
      ringBtn.click();
    });

    const popover = host.querySelector('[data-testid="composer-context-popover"]');
    expect(popover).not.toBeNull();
    const progressEl = popover?.querySelector('progress.zv-context-meter');
    expect(progressEl).not.toBeNull();
    expect(progressEl?.getAttribute('value')).toBe('27');
    expect(popover?.textContent).toContain('54.4k / 200k');
    expect(popover?.textContent).toContain('27%');
    expect(popover?.textContent).toContain('1 turno');
    expect(popover?.querySelector('[data-testid="composer-context-compact-btn"]')).not.toBeNull();
  });

  it('computes and renders 7d vs prior 7d comparison, 30d active days, and cache efficiency in UsageAndCostsView', () => {
    $usageCostsDashboard.set({
      loading: false,
      error: null,
      lastUpdatedAt: Date.now(),
      activity: {
        metrics: {
          totalTokens: 120_000,
          peakDailyTokens: 28_000,
          longestSessionDuration: '14m',
          currentStreakDays: 3,
          maxStreakDays: 7,
        },
        heatmap: {
          weeks: [
            {
              days: [
                { date: '2026-11-10', tokens: 2_000, level: 1 },
                { date: '2026-11-11', tokens: 0, level: 0 },
                { date: '2026-11-12', tokens: 3_000, level: 1 },
                { date: '2026-11-13', tokens: 0, level: 0 },
                { date: '2026-11-14', tokens: 0, level: 0 },
                { date: '2026-11-15', tokens: 0, level: 0 },
                { date: '2026-11-16', tokens: 0, level: 0 },
              ],
            },
            {
              days: [
                { date: '2026-11-17', tokens: 10_000, level: 2 },
                { date: '2026-11-18', tokens: 10_000, level: 2 },
                { date: '2026-11-19', tokens: 0, level: 0 },
                { date: '2026-11-20', tokens: 0, level: 0 },
                { date: '2026-11-21', tokens: 0, level: 0 },
                { date: '2026-11-22', tokens: 0, level: 0 },
                { date: '2026-11-23', tokens: 0, level: 0 },
              ],
            },
            {
              days: [
                { date: '2026-11-24', tokens: 15_000, level: 3 },
                { date: '2026-11-25', tokens: 15_000, level: 3 },
                { date: '2026-11-26', tokens: 0, level: 0 },
                { date: '2026-11-27', tokens: 0, level: 0 },
                { date: '2026-11-28', tokens: 0, level: 0 },
                { date: '2026-11-29', tokens: 0, level: 0 },
                { date: '2026-11-30', tokens: 0, level: 0 },
              ],
            },
          ],
          peakDailyTokens: 15_000,
          activeDays: 6,
          totalTokens: 55_000,
        },
        insights: {
          mostActiveDay: null,
          busiestModel: null,
          topProject: null,
          activeDays30: 6,
        },
        topTools: [],
      },
      billing: {
        totalInputTokens: 80_000,
        totalOutputTokens: 40_000,
        totalCacheReadTokens: 20_000,
        totalCacheWriteTokens: 0,
        estimatedCostUsd: 3.0,
        estimatedSavingsUsd: 1.0,
        calls: 12,
        sessionsScanned: 4,
        byModel: [],
        windowDays: 30,
      },
      actors: [],
    });

    const host = mountPt(<UsageAndCostsView embedded />);
    const strip = host.querySelector('[data-testid="usage-window-comparison"]');
    expect(strip).not.toBeNull();
    expect(strip?.textContent).toContain('+50%');
    expect(strip?.textContent).toContain('25%');
    expect(strip?.textContent).toContain('6 dias ativos');
  });

  it('persists session unread and snooze actions and suppresses unread triage while snoozed', () => {
    markSessionAsUnread('s-snooze');
    expect(computeSessionTriageStatus('s-snooze')).toBe('unread');

    const futureTs = Date.now() + 3_600_000;
    snoozeSessionUntil('s-snooze', futureTs);
    expect(snoozedSessionsStore.get()['s-snooze']).toBe(futureTs);
    expect(computeSessionTriageStatus('s-snooze')).toBe('ready');

    snoozeSessionUntil('s-snooze', null);
    expect(computeSessionTriageStatus('s-snooze')).toBe('unread');

    markSessionAsRead('s-snooze');
    expect(computeSessionTriageStatus('s-snooze')).toBe('ready');

    const onSnoozeSession = vi.fn();
    const onToggleUnreadSession = vi.fn();
    const host = mountPt(
      <SessionsSidebar
        sessions={[
          {
            id: 's-ui-1',
            title: 'Inbox triage test',
            isPinned: false,
            createdAt: 1000,
            updatedAt: 2000,
            triageStatus: 'unread',
            snoozedUntil: futureTs,
          },
        ]}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        onToggleUnreadSession={onToggleUnreadSession}
        onSnoozeSession={onSnoozeSession}
      />,
    );

    expect(host.querySelector('[data-testid="session-snoozed-badge-s-ui-1"]')).not.toBeNull();

    const menuTrigger = host.querySelector('[data-testid="session-actions-menu-trigger-s-ui-1"]') as HTMLButtonElement;
    expect(menuTrigger).not.toBeNull();
    act(() => {
      menuTrigger.click();
    });
    expect(host.querySelector('[data-testid="session-actions-menu-s-ui-1"]')).not.toBeNull();

    const unreadBtn = host.querySelector('[data-testid="session-unread-btn-s-ui-1"]') as HTMLButtonElement;
    act(() => {
      unreadBtn.click();
    });
    expect(onToggleUnreadSession).toHaveBeenCalledWith('s-ui-1', false);

    act(() => {
      menuTrigger.click();
    });
    const snooze1hBtn = host.querySelector('[data-testid="session-snooze-1h-s-ui-1"]') as HTMLButtonElement;
    act(() => {
      snooze1hBtn.click();
    });
    expect(onSnoozeSession).toHaveBeenCalledTimes(1);
    expect(onSnoozeSession.mock.calls[0]?.[0]).toBe('s-ui-1');
    expect(typeof onSnoozeSession.mock.calls[0]?.[1]).toBe('number');
  });

  it('includes curated presets and parses TweakCN / shadcn CSS variables cleanly', () => {
    expect(THEME_PRESETS.some((p) => p.id === 'tokyo-night')).toBe(true);
    expect(THEME_PRESETS.some((p) => p.id === 'catppuccin-mocha')).toBe(true);

    const parsed = parseCssVariablesTheme(`
      :root {
        --background: 222 47% 11%;
        --foreground: 210 40% 98%;
        --primary: #38bdf8;
      }
    `);
    expect(parsed).not.toBeNull();
    expect(parsed?.mode).toBe('dark');
    expect(parsed?.accent).toBe('#38bdf8');
    expect(parsed?.background.startsWith('#')).toBe(true);

    const applied = importThemeFromInput(
      ':root { --background: #ffffff; --foreground: #111827; --primary: #2563eb; }',
    );
    expect(applied?.mode).toBe('light');
    expect(customThemeStore.get().accent).toBe('#2563eb');
    expect(document.documentElement.getAttribute('data-zv-mode')).toBe('light');

    applyCustomTheme({
      ...customThemeStore.get(),
      preset: 'default-dark',
      mode: 'dark',
      background: '#191918',
      foreground: '#ecebe8',
      accent: '#3b82f6',
    });

    const host = mountPt(<AppearancePanel />);
    expect(host.querySelector('[data-testid="appearance-skin-tokyo-night"]')).not.toBeNull();

    const importToggle = host.querySelector('[data-testid="appearance-import-theme-toggle"]') as HTMLButtonElement;
    act(() => {
      importToggle.click();
    });
    const textarea = host.querySelector('[data-testid="appearance-import-theme-input"]') as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(
        textarea,
        ':root { --background: #101828; --foreground: #f8fafc; --primary: #22c55e; }',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const applyBtn = host.querySelector('[data-testid="appearance-import-theme-apply"]') as HTMLButtonElement;
    act(() => {
      applyBtn.click();
    });
    expect(customThemeStore.get().accent).toBe('#22c55e');
  });

  it('shows agent-scoped Memory and Tools summary drill-down pages in AgentInspectorDrawer', () => {
    botsStore.set([
      {
        id: 'bot-p8',
        name: 'Architect',
        role: 'Principal reviewer',
        model: 'gpt-5',
        shape: 'orb',
        color: '#6366f1',
        agentsMd: 'Always check strict TypeScript boundaries.',
        allowedTools: ['read_file', 'run_tests'],
        allowedFolders: ['apps/zavorth-desktop'],
        computerUseEnabled: true,
      },
    ]);
    inspectedBotIdStore.set('bot-p8');

    const host = mountPt(<AgentInspectorDrawer />);

    act(() => {
      (host.querySelector('[data-testid="agent-inspector-row-memories"]') as HTMLButtonElement).click();
    });
    const memoryPage = host.querySelector('[data-testid="agent-inspector-page-memories"]');
    expect(memoryPage).not.toBeNull();
    expect(memoryPage?.textContent).toContain('Always check strict TypeScript boundaries.');
    expect(memoryPage?.textContent).toContain('1 pasta(s) permitida(s)');

    act(() => {
      (host.querySelector('[data-testid="agent-inspector-back"]') as HTMLButtonElement).click();
    });
    act(() => {
      (host.querySelector('[data-testid="agent-inspector-row-skills"]') as HTMLButtonElement).click();
    });
    const toolsPage = host.querySelector('[data-testid="agent-inspector-page-tools"]');
    expect(toolsPage).not.toBeNull();
    expect(toolsPage?.textContent).toContain('read_file');
    expect(toolsPage?.textContent).toContain('run_tests');
    expect(toolsPage?.textContent).toContain('Ativo');
  });
});
