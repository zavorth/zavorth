// @vitest-environment jsdom
import React, { act } from 'react';
import { describe, it, expect, vi } from 'vitest';
import {
  SessionsSidebar,
  BotsSidebar,
  ProjectsSidebar,
  UnifiedSidebar,
  DISPLAY_OPTIONS_POPOVER_ID,
  groupSessionsByDate,
  type SessionSummary,
  type BotSummary,
  type ProjectSummary,
} from '../src/features/sidebar';
import { render, click, changeInput } from './harness';

const NOW = 1762819200000;

const MOCK_SESSIONS: readonly SessionSummary[] = [
  {
    id: 's-1',
    title: 'Design System Audit',
    isPinned: true,
    createdAt: NOW - 3600000,
    updatedAt: NOW - 1800000,
    totalTokens: 12500,
    costCents: 4.5,
    statusIndicator: 'green',
  },
  {
    id: 's-2',
    title: 'Today Active Chat',
    isPinned: false,
    createdAt: NOW - 7200000,
    updatedAt: NOW - 3600000,
    totalTokens: 3200,
    statusIndicator: 'blue',
  },
  {
    id: 's-3',
    title: 'Yesterday Bug Investigation',
    isPinned: false,
    createdAt: NOW - 86400000 * 1.5,
    updatedAt: NOW - 86400000 * 1.2,
    totalTokens: 8500,
    cwd: 'C:\\DEV WORKSPACE\\Projetos\\Ação',
    worktreeBranch: 'feat/sidebar-search',
    preview: 'Refinar a busca de sessões',
    source: 'automation',
  },
  {
    id: 's-4',
    title: 'Older Research Task',
    isPinned: false,
    createdAt: NOW - 86400000 * 40,
    updatedAt: NOW - 86400000 * 35,
    totalTokens: 15000,
  },
];

const MOCK_BOTS: readonly BotSummary[] = [
  {
    id: 'sentinel',
    name: 'Sentinel Guard',
    role: 'Autonomous security scanner and boundary inspector',
    avatar: 'shield',
    composition: 'verifier',
    isolationMode: 'direct',
    presence: 'active',
    modelPreference: 'DeepSeek-V4.1-Flash',
    allowedTools: ['read_file', 'inspect_security'],
  },
  {
    id: 'executor-m1',
    name: 'Core Refactorer',
    role: 'High-speed code refactoring engine and TS migration',
    avatar: 'terminal',
    composition: 'specialist',
    isolationMode: 'temp-worktree',
    presence: 'busy',
    modelPreference: 'Claude-3.7-Sonnet',
    allowedTools: ['edit_file', 'run_command'],
  },
  {
    id: 'swarm-lead',
    name: 'Swarm Orchestrator',
    role: 'Coordinates multi-agent task distribution and synthesis',
    avatar: 'sparkles',
    composition: 'swarm',
    isolationMode: 'direct',
    presence: 'idle',
    modelPreference: 'Gemini-2.0-Flash',
  },
];

const MOCK_PROJECTS: readonly ProjectSummary[] = [
  {
    id: 'zavorth-main',
    name: 'Zavorth Workspace',
    path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
    createdAt: NOW - 86400000 * 30,
    branch: 'feature/unified-surfaces',
    dirtyCount: 3,
    sessionsCount: 14,
    worktrees: [
      {
        id: 'wt-main',
        path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
        branch: 'feature/unified-surfaces',
        isPrimary: true,
      },
      {
        id: 'wt-agent-1',
        path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\.worktrees\\agent-1',
        branch: 'agent-temp-branch',
        isPrimary: false,
        isAgentWorktree: true,
      },
    ],
  },
];

describe('groupSessionsByDate', () => {
  it('groups sessions into proper chronological buckets', () => {
    const grouped = groupSessionsByDate(MOCK_SESSIONS, NOW);
    expect(grouped.today.length).toBeGreaterThanOrEqual(1);
    expect(grouped.yesterday.length).toBe(1);
    expect(grouped.older.length).toBe(1);
  });
});

describe('SessionsSidebar', () => {
  it('renders pinned sessions and date groups', async () => {
    const handleSelect = vi.fn();
    const handleTogglePin = vi.fn();

    const view = await render(
      <SessionsSidebar
        sessions={MOCK_SESSIONS}
        activeSessionId="s-1"
        onSelectSession={handleSelect}
        onTogglePin={handleTogglePin}
        referenceNowMs={NOW}
      />
    );

    expect(view.container.textContent).toContain('Pinned');
    expect(view.container.textContent).toContain('Design System Audit');
    expect(view.container.textContent).toContain('Today Active Chat');

    // Click on unpinned session
    const sessionItem = view.container.querySelector('[data-testid="session-item-s-2"]');
    expect(sessionItem).toBeTruthy();
    if (sessionItem) {
      await click(sessionItem);
      expect(handleSelect).toHaveBeenCalledWith('s-2', false);
    }

    view.unmount();
  });

  it('filters sessions using the search input', async () => {
    const view = await render(
      <SessionsSidebar
        sessions={MOCK_SESSIONS}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        referenceNowMs={NOW}
      />
    );

    const searchInput = view.container.querySelector<HTMLInputElement>(
      '[data-testid="sessions-search-input"]'
    );
    expect(searchInput).toBeTruthy();

    if (searchInput) {
      await changeInput(searchInput, 'Investigation');

      expect(view.container.textContent).toContain('Yesterday Bug Investigation');
      expect(view.container.textContent).not.toContain('Design System Audit');

      // The search also reaches cwd/branch/preview and folds accents, so a
      // path typed without its diacritics still finds the session.
      await changeInput(searchInput, 'acao');

      expect(view.container.textContent).toContain('Yesterday Bug Investigation');
      expect(view.container.textContent).not.toContain('Design System Audit');
    }

    view.unmount();
  });
});

describe('BotsSidebar', () => {
  it('renders bots as rows with a face and a handle, and spawns the chat', async () => {
    const handleSpawn = vi.fn();
    const handleAddToSwarm = vi.fn();

    const view = await render(
      <BotsSidebar
        bots={MOCK_BOTS}
        onSpawnBotSession={handleSpawn}
        onAddToSwarm={handleAddToSwarm}
      />
    );

    expect(view.container.textContent).toContain('Sentinel Guard');
    expect(view.container.textContent).toContain('@sentinel');
    expect(view.container.textContent).toContain('Core Refactorer');

    // The row is the button: clicking it opens the conversation.
    const row = view.container.querySelector('[data-testid="bot-row-sentinel"]');
    expect(row).toBeTruthy();

    if (row) {
      expect(row.querySelector('svg')).toBeTruthy();

      const chatButton = row.querySelector('button');
      expect(chatButton).toBeTruthy();
      if (chatButton) {
        await click(chatButton);
        expect(handleSpawn).toHaveBeenCalledWith('sentinel');
      }
    }

    view.unmount();
  });

  it('narrows the roster with the search field', async () => {
    const view = await render(
      <BotsSidebar
        bots={MOCK_BOTS}
        onSpawnBotSession={vi.fn()}
      />
    );

    const search = view.container.querySelector('[data-testid="bots-search-input"]');
    expect(search).toBeTruthy();

    if (search instanceof HTMLInputElement) {
      await changeInput(search, 'sentinel');
      expect(view.container.textContent).toContain('Sentinel Guard');
      expect(view.container.textContent).not.toContain('Core Refactorer');
    }

    view.unmount();
  });
});

describe('ProjectsSidebar', () => {
  it('renders project with branch and worktrees', async () => {
    const handleOpenFolder = vi.fn();
    const handleTerminal = vi.fn();

    const view = await render(
      <ProjectsSidebar
        projects={MOCK_PROJECTS}
        onOpenFolderDialog={handleOpenFolder}
        onOpenTerminal={handleTerminal}
      />
    );

    expect(view.container.textContent).toContain('Zavorth Workspace');
    expect(view.container.textContent).toContain('feature/unified-surfaces');
    expect(view.container.textContent).toContain('3 modified');

    const terminalBtn = Array.from(view.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Terminal')
    );
    expect(terminalBtn).toBeTruthy();

    if (terminalBtn) {
      await click(terminalBtn);
      expect(handleTerminal).toHaveBeenCalledWith('C:\\DEV WORKSPACE\\Projetos\\Zavorth');
    }

    view.unmount();
  });
});

describe('UnifiedSidebar', () => {
  it('switches tabs between Chats, Bots, and Projects', async () => {
    const handleTabChange = vi.fn();

    const view = await render(
      <UnifiedSidebar
        layoutVariant="segmented"
        sessions={MOCK_SESSIONS}
        bots={MOCK_BOTS}
        projects={MOCK_PROJECTS}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        onSpawnBotSession={vi.fn()}
        onOpenFolderDialog={vi.fn()}
        onTabChange={handleTabChange}
      />
    );

    expect(view.container.querySelector('[data-testid="sessions-sidebar"]')).toBeTruthy();

    // Switch to Bots tab
    const tabBots = view.container.querySelector('[data-testid="tab-bots"]');
    expect(tabBots).toBeTruthy();
    if (tabBots) {
      await click(tabBots);
      expect(handleTabChange).toHaveBeenCalledWith('bots');
      expect(view.container.querySelector('[data-testid="bots-sidebar"]')).toBeTruthy();
    }

    // Switch to Projects tab
    const tabProjects = view.container.querySelector('[data-testid="tab-projects"]');
    expect(tabProjects).toBeTruthy();
    if (tabProjects) {
      await click(tabProjects);
      expect(handleTabChange).toHaveBeenCalledWith('projects');
      expect(view.container.querySelector('[data-testid="projects-sidebar"]')).toBeTruthy();
    }

    view.unmount();
  });

  it('names no operator when the product does not know who is operating it', async () => {
    const view = await render(
      <UnifiedSidebar
        layoutVariant="segmented"
        sessions={MOCK_SESSIONS}
        bots={MOCK_BOTS}
        projects={MOCK_PROJECTS}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        onSpawnBotSession={vi.fn()}
        onOpenFolderDialog={vi.fn()}
      />
    );

    expect(view.container.textContent).not.toContain('Rafael');
    expect(view.container.textContent).not.toContain('Ultra-Code');

    view.unmount();
  });

  it('says whether the options of the conversation list are open, and names the menu', async () => {
    const openOptions = vi.fn();
    const view = await render(
      <UnifiedSidebar
        layoutVariant="segmented"
        sessions={MOCK_SESSIONS}
        bots={MOCK_BOTS}
        projects={MOCK_PROJECTS}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        onSpawnBotSession={vi.fn()}
        onOpenFolderDialog={vi.fn()}
        onOpenDisplayOptions={openOptions}
        displayOptionsOpen
      />
    );

    const trigger = view.container.querySelector('[data-testid="sidebar-display-options-button"]');
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(trigger?.getAttribute('aria-controls')).toBe(DISPLAY_OPTIONS_POPOVER_ID);

    if (!(trigger instanceof HTMLElement)) {
      throw new Error('The sidebar has no button for the conversation list options.');
    }

    await click(trigger);

    expect(openOptions).toHaveBeenCalledTimes(1);
    expect(openOptions.mock.calls[0]?.[0]).toBe(trigger);

    view.unmount();
  });
});
