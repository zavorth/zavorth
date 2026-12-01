import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { I18nProvider } from '@zavorth/ui';

import {
  $watchesList,
  $watchesError,
  resetWatchesForTests,
  setWatchesForTests,
  pauseWatch,
  resumeWatch,
  removeWatch,
  handleWatchEvent,
  type ZeroTokenWatchItem,
} from '../../../apps/zavorth-desktop/src/core/watches/watchesStore';
import { WatchesPane } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/WatchesPane';

import {
  $activeReasoningTelemetry,
  $sessionTokenomicsHistory,
  type ReasoningTelemetry,
  type TurnTokenomicsRecord,
} from '../../../apps/zavorth-desktop/src/core/tokens/tokenomicsStore';
import { TrajectoryInspectorDrawer } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/TrajectoryInspectorDrawer';
import type { ToolCallExecution } from '../../../apps/zavorth-desktop/src/core/session/types';

import { InstructionsPanel } from '../../../apps/zavorth-desktop/src/presentation/zones/settings/panels/InstructionsPanel';

import {
  DESKTOP_SETTINGS_TABS,
  parseDesktopSettingsTab,
  settingsTabStore,
  setSettingsTab,
} from '../../../apps/zavorth-desktop/src/core/settings/SettingsBus';

import {
  $starmapGraph,
  $starmapFilter,
  $pendingProposals,
  $filteredStarmapNodes,
  resetStarmapForTests,
  setStarmapGraphForTests,
  setPendingProposalsForTests,
  setStarmapFilter,
  setNodeLifecycle,
  approveProposal,
  rejectProposal,
  type StarmapNode,
  type PendingLearningProposal,
} from '../../../apps/zavorth-desktop/src/core/starmap/starmapStore';
import { StarmapPanel } from '../../../apps/zavorth-desktop/src/presentation/zones/starmap/StarmapPanel';

function renderWithI18n(ui: React.ReactElement): string {
  return renderToStaticMarkup(<I18nProvider locale="en">{ui}</I18nProvider>);
}

describe('Wave 3 Inspector & Learning Surfaces Suite', () => {
  beforeEach(() => {
    resetWatchesForTests();
    resetStarmapForTests();
    $activeReasoningTelemetry.set(null);
    $sessionTokenomicsHistory.set([]);
  });

  afterEach(() => {
    resetWatchesForTests();
    resetStarmapForTests();
    $activeReasoningTelemetry.set(null);
    $sessionTokenomicsHistory.set([]);
  });

  describe('WatchesPane & Zero-Token Watches Store', () => {
    it('renders honest empty state when no watches are active', () => {
      const html = renderWithI18n(<WatchesPane />);
      expect(html).toContain('Auto-run');
      expect(html).toContain('0 tokens');
      expect(html).toContain('Runs tests, typechecks, or watches a local port automatically when files change');
      expect(html).toContain('data-testid="watches-empty"');
      expect(html).toContain('data-testid="watch-template-tests-on-save"');
      expect(html).toContain('data-testid="watch-template-typecheck-on-save"');
      expect(html).toContain('data-testid="watch-template-check-port-5173"');
      expect(html).toContain('data-testid="watches-custom-btn"');
    });

    it('renders active zero-token watches with status badges and zero tokens spent', () => {
      const testWatch: ZeroTokenWatchItem = {
        id: 'watch-unit-1',
        kind: 'file',
        target: 'src/**/*.ts',
        command: 'bun test',
        status: 'idle',
        wakeCount: 3,
        lastWakeAtMs: Date.now() - 5000,
        cooldownMs: 2000,
        tokensSpent: 0,
      };

      setWatchesForTests([testWatch]);

      const html = renderWithI18n(<WatchesPane />);
      expect(html).toContain('data-testid="watch-item-watch-unit-1"');
      expect(html).toContain('src/**/*.ts');
      expect(html).toContain('bun test');
      expect(html).toContain('file');
      expect(html).toContain('Idle');
      expect(html).toContain('0 tokens');
      expect(html).toContain('data-testid="pause-watch-watch-unit-1"');
    });

    it('handles pause, resume and remove mutations non-destructively in store', async () => {
      const testWatch: ZeroTokenWatchItem = {
        id: 'watch-test-2',
        kind: 'port',
        target: '3000',
        status: 'idle',
        wakeCount: 0,
        lastWakeAtMs: null,
        cooldownMs: 1500,
        tokensSpent: 0,
      };

      setWatchesForTests([testWatch]);
      expect($watchesList.get()[0].status).toBe('idle');

      // Pause watch
      await pauseWatch('watch-test-2');
      expect($watchesList.get()[0].status).toBe('paused');

      // Resume watch
      await resumeWatch('watch-test-2');
      expect($watchesList.get()[0].status).toBe('idle');

      // Event updates wake count and status
      handleWatchEvent({
        watchId: 'watch-test-2',
        status: 'running',
        wakeCount: 1,
        lastWakeAtMs: 1234567,
      });
      expect($watchesList.get()[0].status).toBe('running');
      expect($watchesList.get()[0].wakeCount).toBe(1);

      // Remove watch
      await removeWatch('watch-test-2');
      expect($watchesList.get().length).toBe(0);
    });
  });

  describe('TrajectoryInspectorDrawer (X-Ray Telemetry)', () => {
    it('returns null when drawer is closed', () => {
      const html = renderWithI18n(
        <TrajectoryInspectorDrawer isOpen={false} onClose={() => {}} />,
      );
      expect(html).toBe('');
    });

    it('renders clean honest noData state when no telemetry is captured', () => {
      const html = renderWithI18n(
        <TrajectoryInspectorDrawer isOpen={true} onClose={() => {}} />,
      );
      expect(html).toContain('Turn Trajectory X-Ray');
      expect(html).toContain('No telemetry captured for this step yet');
      expect(html).toContain('data-testid="trajectory-no-data"');
    });

    it('renders 3 temporal lanes with TTFT vs Decode split and exact cache hit ratio', () => {
      const mockTelemetry: ReasoningTelemetry = {
        turnId: 'turn-99',
        sessionId: 'session-traj',
        model: 'gemini-2.5-pro',
        phase: 'synthesizing',
        elapsedMs: 1200,
        tokensPerSecond: 45.5,
        usage: {
          inputTokens: 1000,
          outputTokens: 500,
          cacheReadTokens: 4000,
          cacheWriteTokens: 0,
          totalTokens: 5500,
        },
        savings: {
          originalTokens: 6000,
          compactedTokens: 5500,
          savedTokens: 500,
          savingsPercentage: 8.3,
          compressionTechnique: 'context_compaction',
        },
        estimatedCostUsd: 0.002,
        isThinkingActive: false,
      };

      const mockToolCalls: readonly ToolCallExecution[] = [
        {
          id: 'tool-call-1',
          toolName: 'read_file',
          args: { path: 'src/index.ts' },
          status: 'success',
          durationMs: 42,
        },
        {
          id: 'tool-call-2',
          toolName: 'run_command',
          args: { cmd: 'bun test' },
          status: 'error',
          durationMs: 180,
          error: 'Process exit 1',
        },
      ];

      const html = renderWithI18n(
        <TrajectoryInspectorDrawer
          isOpen={true}
          onClose={() => {}}
          turnId="turn-99"
          telemetry={mockTelemetry}
          toolCalls={mockToolCalls}
          ttftMs={420}
          decodeMs={780}
        />,
      );

      // Verify Header & Total Duration
      expect(html).toContain('Turn Trajectory X-Ray');
      expect(html).toContain('1200ms');

      // Verify Lane 1: Input & Cache Hit (4000 / 5000 = 80%)
      expect(html).toContain('Input');
      expect(html).toContain('Cache hit');
      expect(html).toContain('80%');
      expect(html).toContain('1000');
      expect(html).toContain('4000');

      // Verify Lane 2: Model (TTFT vs Decode split + throughput)
      expect(html).toContain('Model');
      expect(html).toContain('TTFT');
      expect(html).toContain('420ms');
      expect(html).toContain('Decode');
      expect(html).toContain('780ms');
      expect(html).toContain('45.5 t/s');

      // Verify Lane 3: Tools executions
      expect(html).toContain('Tools');
      expect(html).toContain('read_file');
      expect(html).toContain('42ms');
      expect(html).toContain('run_command');
      expect(html).toContain('180ms');
      expect(html).toContain('error');
    });
  });

  describe('InstructionsPanel & Settings Registration', () => {
    it('renders Instructions tab title, tools badge, and sections cleanly', () => {
      const html = renderWithI18n(<InstructionsPanel />);
      expect(html).toContain('Instructions');
      expect(html).toContain('0 registered tools');
      expect(html).toContain('Context &amp; Memory Files');
      expect(html).toContain('Compiled System Prompt');
      expect(html).toContain('Refresh');
    });

    it('SettingsBus accurately recognizes instructions tab with zero duplicates', () => {
      expect(parseDesktopSettingsTab('instructions')).toBe('instructions');
      expect(parseDesktopSettingsTab('INSTRUCTIONS')).toBe('instructions');
      expect(parseDesktopSettingsTab('providers')).toBe('providers');
      expect(parseDesktopSettingsTab('general')).toBe('general');

      // Verify exact tabs without duplicate providers
      expect(DESKTOP_SETTINGS_TABS).toEqual([
        'general',
        'appearance',
        'providers',
        'instructions',
        'about',
      ]);

      const providersCount = DESKTOP_SETTINGS_TABS.filter((t) => t === 'providers').length;
      expect(providersCount).toBe(1);

      // Verify atom switching
      setSettingsTab('instructions');
      expect(settingsTabStore.get()).toBe('instructions');
    });
  });

  describe('StarmapPanel & StarmapStore (Lifecycle & Proposals)', () => {
    it('renders filter bar and empty proposal state', () => {
      const html = renderWithI18n(<StarmapPanel />);
      expect(html).toContain('Memory &amp; Skill Starmap');
      expect(html).toContain('Pending Skill &amp; Memory Proposals');
      expect(html).toContain('No pending memory or skill updates awaiting approval');
      expect(html).toContain('All');
      expect(html).toContain('Active');
      expect(html).toContain('Stale');
      expect(html).toContain('Archived');
    });

    it('filters nodes reactively by lifecycle without destructive data loss', () => {
      const nodes: readonly StarmapNode[] = [
        {
          id: 'node-active-1',
          label: 'TypeScript Clean Code Rules',
          kind: 'skill',
          category: 'architecture',
          useCount: 14,
          lifecycle: 'active',
        },
        {
          id: 'node-stale-1',
          label: 'Legacy Python Fallbacks',
          kind: 'skill',
          category: 'legacy',
          useCount: 2,
          lifecycle: 'stale',
        },
        {
          id: 'node-archived-1',
          label: 'Deprecated Mock Timers',
          kind: 'memory',
          category: 'testing',
          useCount: 0,
          lifecycle: 'archived',
        },
      ];

      setStarmapGraphForTests({ nodes, edges: [] });

      // All filter
      setStarmapFilter('all');
      expect($filteredStarmapNodes.get().length).toBe(3);

      // Active filter
      setStarmapFilter('active');
      expect($filteredStarmapNodes.get().length).toBe(1);
      expect($filteredStarmapNodes.get()[0].id).toBe('node-active-1');

      // Stale filter
      setStarmapFilter('stale');
      expect($filteredStarmapNodes.get().length).toBe(1);
      expect($filteredStarmapNodes.get()[0].id).toBe('node-stale-1');

      // Archived filter
      setStarmapFilter('archived');
      expect($filteredStarmapNodes.get().length).toBe(1);
      expect($filteredStarmapNodes.get()[0].id).toBe('node-archived-1');
    });

    it('transitions lifecycle non-destructively between active and archived', async () => {
      const node: StarmapNode = {
        id: 'node-dyn-1',
        label: 'Agnostic Orchestrator',
        kind: 'skill',
        category: 'core',
        useCount: 8,
        lifecycle: 'active',
      };

      setStarmapGraphForTests({ nodes: [node], edges: [] });

      // Archive node
      await setNodeLifecycle('node-dyn-1', 'archived');
      expect($starmapGraph.get().nodes[0].lifecycle).toBe('archived');
      expect($starmapGraph.get().nodes[0].label).toBe('Agnostic Orchestrator');

      // Restore node to active
      await setNodeLifecycle('node-dyn-1', 'active');
      expect($starmapGraph.get().nodes[0].lifecycle).toBe('active');
    });

    it('renders pending proposals with source session and supports approve/reject', async () => {
      const proposals: readonly PendingLearningProposal[] = [
        {
          id: 'prop-1',
          title: 'Auto-sanitize CLI flags',
          type: 'skill',
          content: 'Add sanitizeFlags helper in ShellSessionService',
          sourceSessionId: 'sess-abc-123',
          timestamp: Date.now(),
          status: 'pending',
        },
        {
          id: 'prop-2',
          title: 'Remember Preferred Port 4000',
          type: 'memory',
          content: 'User defaults to port 4000 for local dev server',
          sourceSessionId: 'sess-xyz-789',
          timestamp: Date.now(),
          status: 'pending',
        },
      ];

      setPendingProposalsForTests(proposals);

      const html = renderWithI18n(<StarmapPanel />);
      expect(html).toContain('Auto-sanitize CLI flags');
      expect(html).toContain('Distilled from session sess-abc-123');
      expect(html).toContain('Approve update');
      expect(html).toContain('Reject');

      // Approve prop-1
      await approveProposal('prop-1');
      expect($pendingProposals.get().length).toBe(1);
      expect($pendingProposals.get()[0].id).toBe('prop-2');

      // Reject prop-2
      await rejectProposal('prop-2');
      expect($pendingProposals.get().length).toBe(0);
    });
  });
});
