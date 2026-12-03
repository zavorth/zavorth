import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { I18nProvider } from '@zavorth/ui';

import {
  computeSessionTriageStatus,
  markSessionUnreadFinished,
  ackSessionViewed,
  isSessionUnread,
  filterSessionsByTriage,
  getTriagePillCounts,
  unreadSessionIdsStore,
  sessionWatermarksStore,
  triageFilterStore,
  setTriageFilter,
  resetSessionUnreadForTests,
} from '../../../apps/zavorth-desktop/src/core/session/sessionUnreadStore';
import {
  serverRequestsStore,
  type PendingServerRequest,
} from '../../../apps/zavorth-desktop/src/core/gateway/serverRequestsStore';
import { approvalsStore } from '../../../apps/zavorth-desktop/src/core/gateway/GatewayStores';
import {
  streamingSessionIdsStore,
  sessionsStore,
  botsStore,
  projectsStore,
  activeSessionIdStore,
  type WorkspaceSession,
} from '../../../apps/zavorth-desktop/src/core/session/SessionBus';
import { fileTreeStore } from '../../../apps/zavorth-desktop/src/core/workspace/WorkspaceFilesBus';
import { workspaceConnectionStatusStore } from '../../../apps/zavorth-desktop/src/core/gateway/IWorkspaceGatewayPort';
import {
  $composerQueueRoot,
  resetComposerQueueForTests,
} from '../../../apps/zavorth-desktop/src/core/composer/composerQueueStore';
import {
  CommandPaletteModal,
  buildPaletteItems,
  filterPaletteItems,
  flattenFiles,
} from '../../../apps/zavorth-desktop/src/presentation/shell/CommandPaletteModal';
import { OfflineStatusBanner } from '../../../apps/zavorth-desktop/src/presentation/shell/OfflineStatusBanner';
import { SidebarRail } from '../../../apps/zavorth-desktop/src/presentation/zones/sidebar/SidebarRail';
import { WorkspaceShell } from '../../../apps/zavorth-desktop/src/presentation/shell/WorkspaceShell';

function renderWithI18n(ui: React.ReactElement, locale: 'en' | 'pt' = 'en'): string {
  return renderToStaticMarkup(<I18nProvider locale={locale}>{ui}</I18nProvider>);
}

describe('ShellTriage and Unified Workspace Shell Suite', () => {
  beforeEach(() => {
    resetSessionUnreadForTests();
    resetComposerQueueForTests();
    serverRequestsStore.set([]);
    approvalsStore.set([]);
    streamingSessionIdsStore.set([]);
    sessionsStore.set([]);
    botsStore.set([]);
    projectsStore.set([]);
    fileTreeStore.set([]);
    workspaceConnectionStatusStore.set('connected');
    activeSessionIdStore.set('');
  });

  afterEach(() => {
    resetSessionUnreadForTests();
  });

  describe('1. Triage Priority Ordering: needs-attention > working > unread > ready', () => {
    it('proves needs-attention beats working when session has pending approval during stream', () => {
      const sessionId = 'session-attention-test';

      // 1. Mark session as streaming (working)
      streamingSessionIdsStore.set([sessionId]);
      expect(computeSessionTriageStatus(sessionId)).toBe('working');

      // 2. Add pending server request (needs-attention)
      const mockRequest: PendingServerRequest = {
        id: 'req-01',
        kind: 'approval',
        sessionId,
        createdAt: Date.now(),
        title: 'Execute Command',
        description: 'Run powershell script',
        riskLevel: 'medium',
        scopeOptions: ['session', 'always'],
        defaultScope: 'session',
        rawParams: {
          requestId: 'req-01',
          toolName: 'shell',
          command: 'npm run test',
          explanation: 'Running verification',
          impact: 'none',
        },
      };
      serverRequestsStore.set([mockRequest]);

      // Priority ordering requires needs-attention > working!
      expect(computeSessionTriageStatus(sessionId)).toBe('needs-attention');
    });

    it('proves needs-attention beats unread when session has pending gateway approval', () => {
      const sessionId = 'session-approval-vs-unread';

      // 1. Mark session as unread
      markSessionUnreadFinished(sessionId);
      expect(isSessionUnread(sessionId)).toBe(true);
      expect(computeSessionTriageStatus(sessionId)).toBe('unread');

      // 2. Add pending approval to approvalsStore
      approvalsStore.set([
        {
          id: 'appr-01',
          sessionId,
          source: 'gateway',
          type: 'tool-execution',
        },
      ]);

      // Priority ordering requires needs-attention > unread!
      expect(computeSessionTriageStatus(sessionId)).toBe('needs-attention');
    });

    it('proves working beats unread when a session is actively streaming', () => {
      const sessionId = 'session-working-vs-unread';

      // Mark session as unread
      markSessionUnreadFinished(sessionId);
      expect(computeSessionTriageStatus(sessionId)).toBe('unread');

      // Now mark as currently streaming
      streamingSessionIdsStore.set([sessionId]);

      // Priority ordering requires working > unread!
      expect(computeSessionTriageStatus(sessionId)).toBe('working');
    });

    it('falls back to ready when there is no attention, streaming, or unread status', () => {
      const sessionId = 'session-idle';
      expect(computeSessionTriageStatus(sessionId)).toBe('ready');
      expect(computeSessionTriageStatus('')).toBe('ready');
    });
  });

  describe('2. Persistent Unread Watermarks & Clearing on View (ackSessionViewed)', () => {
    it('records unread finished timestamp and persists unread session ids', () => {
      const sessionId = 'session-watermark-1';
      const finishTime = 1700000000123;

      markSessionUnreadFinished(sessionId, finishTime);

      expect(isSessionUnread(sessionId)).toBe(true);
      expect(unreadSessionIdsStore.get()).toContain(sessionId);
      expect(sessionWatermarksStore.get()[sessionId]?.unreadFinishedAt).toBe(finishTime);
      expect(computeSessionTriageStatus(sessionId)).toBe('unread');
    });

    it('clears unread status and records lastViewedAt watermark upon viewing session', () => {
      const sessionId = 'session-watermark-2';
      markSessionUnreadFinished(sessionId, 1700000000000);
      expect(isSessionUnread(sessionId)).toBe(true);

      const viewTime = 1700000005000;
      ackSessionViewed(sessionId, viewTime);

      expect(isSessionUnread(sessionId)).toBe(false);
      expect(unreadSessionIdsStore.get()).not.toContain(sessionId);
      expect(sessionWatermarksStore.get()[sessionId]?.lastViewedAt).toBe(viewTime);
      expect(computeSessionTriageStatus(sessionId)).toBe('ready');
    });

    it('calculates triage pill counts accurately across multiple sessions', () => {
      const sAttention = 's-1';
      const sWorking = 's-2';
      const sUnread = 's-3';
      const sReady = 's-4';

      serverRequestsStore.set([
        {
          id: 'req-multi',
          kind: 'clarify',
          sessionId: sAttention,
          createdAt: Date.now(),
          question: 'Which environment?',
          options: ['prod', 'stage'],
          multiSelect: false,
          rawParams: {
            requestId: 'req-multi',
            question: 'Which environment?',
            options: ['prod', 'stage'],
          },
        },
      ]);
      streamingSessionIdsStore.set([sWorking]);
      markSessionUnreadFinished(sUnread);

      const counts = getTriagePillCounts([sAttention, sWorking, sUnread, sReady]);
      expect(counts).toEqual({
        all: 4,
        needsAttention: 1,
        working: 1,
        unread: 1,
      });
    });

    it('filters session collections accurately by triage category', () => {
      const sessionList = [
        { id: 's1', title: 'Attention Session' },
        { id: 's2', title: 'Working Session' },
        { id: 's3', title: 'Unread Session' },
        { id: 's4', title: 'Ready Session' },
      ];

      serverRequestsStore.set([
        {
          id: 'req-x',
          kind: 'sudo',
          sessionId: 's1',
          createdAt: Date.now(),
          command: 'chmod 600',
          rawParams: { requestId: 'req-x', command: 'chmod 600' },
        },
      ]);
      streamingSessionIdsStore.set(['s2']);
      markSessionUnreadFinished('s3');

      expect(filterSessionsByTriage(sessionList, 'all')).toHaveLength(4);
      expect(filterSessionsByTriage(sessionList, 'needs-attention')).toEqual([{ id: 's1', title: 'Attention Session' }]);
      expect(filterSessionsByTriage(sessionList, 'working')).toEqual([{ id: 's2', title: 'Working Session' }]);
      expect(filterSessionsByTriage(sessionList, 'unread')).toEqual([{ id: 's3', title: 'Unread Session' }]);

      setTriageFilter('needs-attention');
      expect(triageFilterStore.get()).toBe('needs-attention');
    });
  });

  describe('3. Command Palette Item Building & Instant Filtering', () => {
    it('builds unified items across actions, settings, sessions, bots, projects, and files', () => {
      const rawSessions = [
        {
          id: 'sess-alpha',
          title: 'Quantum Memory Profiler',
          workspaceId: 'proj-1',
          workspaceName: 'Core Platform',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [],
          isPinned: false,
        } as unknown as WorkspaceSession,
      ];

      const rawBots = [
        {
          id: 'bot-architect',
          name: 'System Architect',
          role: 'Domain Modeling',
          avatar: 'bot' as const,
          composition: 'specialist' as const,
          isolationMode: 'direct' as const,
          presence: 'idle' as const,
        },
      ];

      const rawProjects = [
        {
          id: 'proj-1',
          name: 'Core Platform',
          path: '/workspaces/core-platform',
          createdAt: Date.now(),
        },
      ];

      const rawFiles = flattenFiles([
        {
          name: 'memoryOptimizer.ts',
          path: '/src/memoryOptimizer.ts',
          relativePath: 'src/memoryOptimizer.ts',
          isDirectory: false,
        },
      ]);

      const items = buildPaletteItems({
        sessions: rawSessions,
        bots: rawBots,
        projects: rawProjects,
        flatFiles: rawFiles,
      });

      expect(items.length).toBeGreaterThanOrEqual(10);

      // Verify category existence
      const categories = new Set(items.map((i) => i.category));
      expect(categories.has('actions')).toBe(true);
      expect(categories.has('settings')).toBe(true);
      expect(categories.has('sessions')).toBe(true);
      expect(categories.has('bots')).toBe(true);
      expect(categories.has('projects')).toBe(true);
      expect(categories.has('files')).toBe(true);

      // Verify instant search filtering
      const filteredBySession = filterPaletteItems(items, 'Quantum');
      expect(filteredBySession.length).toBe(1);
      expect(filteredBySession[0].title).toBe('Quantum Memory Profiler');

      const filteredByFile = filterPaletteItems(items, 'memoryOptimizer');
      expect(filteredByFile.length).toBe(1);
      expect(filteredByFile[0].title).toBe('memoryOptimizer.ts');

      const filteredByBot = filterPaletteItems(items, 'System Architect');
      expect(filteredByBot.length).toBe(1);
      expect(filteredByBot[0].title).toBe('System Architect');

      const filteredByAction = filterPaletteItems(items, 'New session');
      expect(filteredByAction.some((i) => i.id === 'action-new-session')).toBe(true);

      const filteredBySettings = filterPaletteItems(items, 'Appearance');
      expect(filteredBySettings.some((i) => i.id === 'settings-appearance')).toBe(true);

      const nonMatching = filterPaletteItems(items, 'xyz-nonexistent-query-999');
      expect(nonMatching).toHaveLength(0);
    });

    it('renders CommandPaletteModal markup cleanly with required testids', () => {
      const handleClose = jest.fn();
      const markup = renderWithI18n(
        <CommandPaletteModal isOpen={true} onClose={handleClose} />
      );

      expect(markup).toContain('data-testid="command-palette-modal"');
      expect(markup).toContain('data-testid="command-palette-input"');
      expect(markup).toContain('data-testid="command-palette-list"');
      expect(markup).toContain('data-testid="command-palette-item"');
      expect(markup).toContain('navigate');
      expect(markup).toContain('select');
      expect(markup).toContain('items');
    });

    it('renders localized CommandPaletteModal in pt locale without hardcoded English strings', () => {
      const handleClose = jest.fn();
      const markup = renderWithI18n(
        <CommandPaletteModal isOpen={true} onClose={handleClose} />,
        'pt',
      );

      expect(markup).toContain('Pesquisar sessões, arquivos, comandos ou configurações...');
      expect(markup).toContain('navegar');
      expect(markup).toContain('selecionar');
      expect(markup).toContain('Configurações Gerais');
      expect(markup).toContain('Abrir Marketplace');
      expect(markup).toContain('Abrir Bots Studio');
      expect(markup).toContain('Automações Agendadas');
      expect(markup).not.toContain('Search sessions, files, commands, or settings...');
    });

    it('returns null markup when CommandPaletteModal is closed', () => {
      const handleClose = jest.fn();
      const markup = renderWithI18n(
        <CommandPaletteModal isOpen={false} onClose={handleClose} />
      );
      expect(markup).toBe('');
    });
  });

  describe('4. Honest Gateway Offline Status Banner', () => {
    it('returns empty markup when gateway is connected', () => {
      workspaceConnectionStatusStore.set('connected');
      const markup = renderWithI18n(<OfflineStatusBanner />);
      expect(markup).toBe('');
    });

    it('renders honest banner with parked message count and reconnect trigger when offline', () => {
      workspaceConnectionStatusStore.set('offline');
      const markup = renderWithI18n(<OfflineStatusBanner onReconnect={jest.fn()} />);

      expect(markup).toContain('data-testid="offline-status-banner"');
      expect(markup).toContain('data-testid="offline-reconnect-button"');
      expect(markup).toContain('Gateway disconnected');
    });
  });

  describe('5. Sidebar Rail Triage Pills & WorkspaceShell Contract', () => {
    it('renders SidebarRail with triage filter pills for all, needs-attention, working, and unread', () => {
      sessionsStore.set([
        {
          id: 'sess-active-1',
          title: 'Active Session 1',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [],
          isPinned: false,
        } as unknown as WorkspaceSession,
      ]);

      const markup = renderWithI18n(<SidebarRail />);

      expect(markup).toContain('data-testid="sidebar-rail-host"');
      expect(markup).toContain('data-testid="sidebar-triage-filter-pills"');
      expect(markup).toContain('data-testid="triage-pill-all"');
      expect(markup).toContain('data-testid="triage-pill-needs-attention"');
      expect(markup).toContain('data-testid="triage-pill-working"');
      expect(markup).toContain('data-testid="triage-pill-unread"');
    });

    it('renders WorkspaceShell with honest offline banner, sidebar rail, and modals', () => {
      workspaceConnectionStatusStore.set('offline');
      const markup = renderWithI18n(<WorkspaceShell />);

      expect(markup).toContain('data-testid="offline-status-banner"');
      expect(markup).toContain('data-testid="sidebar-rail-host"');
    });
  });
});
