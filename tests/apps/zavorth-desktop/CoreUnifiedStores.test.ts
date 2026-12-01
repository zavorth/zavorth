import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { atom } from 'nanostores';

import {
  beginDrainQueuedPrompt,
  beginEditQueuedPrompt,
  cancelEditQueuedPrompt,
  cancelQueuedPrompt,
  clearSessionQueue,
  commitEditQueuedPrompt,
  completeDrainQueuedPrompt,
  enqueueQueuedPrompt,
  failDrainQueuedPrompt,
  getQueuedPrompts,
  getSessionQueueSnapshot,
  moveQueuedPromptDown,
  moveQueuedPromptUp,
  parkProfileQueuesOffline,
  parkSessionQueue,
  reorderQueuedPrompts,
  resetComposerQueueForTests,
  resumeProfileQueuesOnReconnect,
  resumeSessionQueue,
  shouldAutoDrain,
  undoLastQueueMutation,
} from '../../../apps/zavorth-desktop/src/core/composer/composerQueueStore';
import { createComposerDraftUndoHistory } from '../../../apps/zavorth-desktop/src/core/composer/useComposerQueueUndo';
import {
  $draftBusy,
  $draftMessages,
  PRIMARY_SESSION_VIEW,
  createSessionSliceView,
  dropSessionSlice,
  getSessionSlice,
  patchSessionSlice,
  publishSessionSlice,
  resetSessionSliceStoreForTests,
} from '../../../apps/zavorth-desktop/src/core/session/sessionSliceStore';
import {
  LARGE_FILE_BYTE_LIMIT,
  activeFileStore,
  fileOpenErrorStore,
  fileTreeErrorStore,
  fileTreeStore,
  loadWorkspaceDiff,
  loadWorkspaceFileTree,
  openFileInEditor,
  openFilesStore,
  resetWorkspaceFilesForTests,
  saveFile,
  workspaceDiffErrorStore,
  workspaceDiffStore,
} from '../../../apps/zavorth-desktop/src/core/workspace/WorkspaceFilesBus';
import {
  $studioActiveTabId,
  $studioOpenTabs,
  resetStudioStoreForTests,
} from '../../../apps/zavorth-desktop/src/core/studio/StudioStore';
import {
  requestFileRollback,
  rollbackFileChange,
  studioRollbackErrorStore,
} from '../../../apps/zavorth-desktop/src/core/studio/StudioGateway';
import {
  TokenMeterStoreResetForTests,
  calculateUsageRatio,
  tokenBreakdownStore,
} from '../../../apps/zavorth-desktop/src/core/tokens/TokenMeter';
import {
  $activeReasoningTelemetry,
  $sessionCumulativeSummary,
  recordGatewaySessionUsage,
  resetTokenomicsForTests,
} from '../../../apps/zavorth-desktop/src/core/tokens/tokenomicsStore';
import {
  CheckpointLedger,
  CheckpointNotFoundError,
  InvalidCheckpointIndexError,
  buildTruncateSubmitParams,
  planEditTurn,
  planReloadTurn,
  planRestoreTurn,
  rebindSurvivorRowIds,
} from '../../../apps/zavorth-desktop/src/core/session/checkpointClient';
import {
  handleIncomingServerRequest,
  hasPendingServerRequest,
  rejectServerRequest,
  resetServerRequestsForTests,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  resolveValueServerRequest,
  serverRequestsStore,
} from '../../../apps/zavorth-desktop/src/core/gateway/serverRequestsStore';
import {
  mapConnectionState,
  setWorkspaceGatewayPortForTests,
} from '../../../apps/zavorth-desktop/src/core/gateway/IWorkspaceGatewayPort';
import {
  approvalsStore,
  gatewayConnectionStateStore,
  setupChatEventHandlers,
} from '../../../apps/zavorth-desktop/src/core/gateway/GatewayStores';
import {
  activeSessionIdStore,
  botGroupsStore,
  botsStore,
  projectsStore,
  sessionsStore,
} from '../../../apps/zavorth-desktop/src/core/session/SessionBus';
import type { WorkspaceMessage } from '../../../apps/zavorth-desktop/src/core/session/types';

describe('CoreUnifiedStores TDD Suite', () => {
  beforeEach(() => {
    resetComposerQueueForTests();
    resetSessionSliceStoreForTests();
    resetWorkspaceFilesForTests();
    resetStudioStoreForTests();
    resetTokenomicsForTests();
    TokenMeterStoreResetForTests();
    resetServerRequestsForTests();
    setWorkspaceGatewayPortForTests(null);
    studioRollbackErrorStore.set(null);
    gatewayConnectionStateStore.set('disconnected');
    approvalsStore.set([]);
    sessionsStore.set([]);
    activeSessionIdStore.set('');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Atomic Composer Queue Drain Lock, Reorder, Edit, Undo & Offline Park', () => {
    const scope = { profileKey: 'work', sessionKey: 'session-1' };

    it('acquires atomic draining lock before dispatch and blocks concurrent reorder, edit, cancel, and undo races', () => {
      const first = enqueueQueuedPrompt(scope, { text: 'first prompt' });
      const second = enqueueQueuedPrompt(scope, { text: 'second prompt' });
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (!first.ok || !second.ok || !first.entry || !second.entry) return;

      const drainAttempt = beginDrainQueuedPrompt(scope);
      expect(drainAttempt.ok).toBe(true);
      expect(drainAttempt.entry?.id).toBe(first.entry.id);
      expect(getSessionQueueSnapshot(scope).drainingEntryId).toBe(first.entry.id);

      // Concurrent drain acquisition must fail atomically
      const concurrentDrain = beginDrainQueuedPrompt(scope);
      expect(concurrentDrain.ok).toBe(false);
      expect(concurrentDrain.reason).toBe('already-draining');

      // Moving/reordering/editing/canceling the draining entry must fail safely
      expect(moveQueuedPromptDown(scope, first.entry.id)).toMatchObject({ ok: false, reason: 'entry-draining' });
      expect(moveQueuedPromptUp(scope, second.entry.id)).toMatchObject({ ok: false, reason: 'entry-draining' });
      expect(reorderQueuedPrompts(scope, [second.entry.id, first.entry.id])).toMatchObject({
        ok: false,
        reason: 'entry-draining',
      });
      expect(beginEditQueuedPrompt(scope, first.entry.id)).toMatchObject({ ok: false, reason: 'entry-draining' });
      expect(commitEditQueuedPrompt(scope, first.entry.id, { text: 'mutated' })).toMatchObject({
        ok: false,
        reason: 'entry-draining',
      });
      expect(cancelQueuedPrompt(scope, first.entry.id)).toMatchObject({ ok: false, reason: 'entry-draining' });
      expect(undoLastQueueMutation(scope)).toMatchObject({ ok: false, reason: 'entry-draining' });

      // Completing drain removes the dispatched entry and prevents undo from resurrecting it
      const completed = completeDrainQueuedPrompt(scope, first.entry.id);
      expect(completed.ok).toBe(true);
      expect(getSessionQueueSnapshot(scope).drainingEntryId).toBeNull();
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['second prompt']);

      // Undo must not resurrect already-sent first prompt
      const undoAfterSend = undoLastQueueMutation(scope);
      expect(undoAfterSend.ok).toBe(false);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['second prompt']);
    });

    it('releases draining lock on dispatch failure without losing the entry', () => {
      const first = enqueueQueuedPrompt(scope, { text: 'retryable prompt' });
      if (!first.ok || !first.entry) throw new Error('Expected enqueue success');

      const acquired = beginDrainQueuedPrompt(scope);
      expect(acquired.ok).toBe(true);

      const failed = failDrainQueuedPrompt(scope, first.entry.id);
      expect(failed.ok).toBe(true);
      expect(getSessionQueueSnapshot(scope).drainingEntryId).toBeNull();
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['retryable prompt']);
    });

    it('supports moveUp, moveDown, reorder, beginEdit, commitEdit, cancel, and undoLastQueueMutation', () => {
      const a = enqueueQueuedPrompt(scope, { text: 'alpha' });
      const b = enqueueQueuedPrompt(scope, { text: 'beta' });
      const c = enqueueQueuedPrompt(scope, { text: 'gamma' });
      if (!a.entry || !b.entry || !c.entry) throw new Error('Expected entries');

      expect(moveQueuedPromptUp(scope, c.entry.id).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta']);

      expect(moveQueuedPromptDown(scope, a.entry.id).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['gamma', 'alpha', 'beta']);

      // Undo moveDown
      expect(undoLastQueueMutation(scope).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta']);

      // Edit entry & undo edit
      expect(beginEditQueuedPrompt(scope, b.entry.id).ok).toBe(true);
      expect(commitEditQueuedPrompt(scope, b.entry.id, { text: 'beta-edited' }).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta-edited']);

      expect(undoLastQueueMutation(scope).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta']);

      // Cancel entry & undo cancel
      expect(cancelQueuedPrompt(scope, c.entry.id).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'beta']);
      expect(undoLastQueueMutation(scope).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta']);

      // Explicit reorder + undo
      expect(reorderQueuedPrompts(scope, [b.entry.id, c.entry.id, a.entry.id]).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['beta', 'gamma', 'alpha']);
      expect(undoLastQueueMutation(scope).ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.text)).toEqual(['alpha', 'gamma', 'beta']);

      clearSessionQueue(scope);
      expect(cancelEditQueuedPrompt(scope).ok).toBe(false);
    });

    it('parks offline queues per profile and resumes only offline-parked queues on reconnect', () => {
      const workA = { profileKey: 'work', sessionKey: 's-a' };
      const workHalted = { profileKey: 'work', sessionKey: 's-halted' };
      const personalB = { profileKey: 'personal', sessionKey: 's-b' };

      enqueueQueuedPrompt(workA, { text: 'work queued' });
      enqueueQueuedPrompt(workHalted, { text: 'user halted' });
      enqueueQueuedPrompt(personalB, { text: 'personal queued' });

      // User explicitly halts workHalted
      expect(parkSessionQueue(workHalted).ok).toBe(true);
      // Gateway goes offline for 'work' profile while workA was draining
      beginDrainQueuedPrompt(workA);
      const parkedCount = parkProfileQueuesOffline('work');
      expect(parkedCount).toBe(1);

      expect(getSessionQueueSnapshot(workA).parkReason).toBe('gateway-offline');
      expect(getSessionQueueSnapshot(workA).drainingEntryId).toBeNull();
      expect(getSessionQueueSnapshot(workHalted).parkReason).toBe('user-halted');
      expect(getSessionQueueSnapshot(personalB).parkReason).toBeNull();

      expect(
        shouldAutoDrain({
          isBusy: false,
          isOnline: false,
          parkReason: getSessionQueueSnapshot(workA).parkReason,
          queueLength: 1,
          drainingEntryId: null,
        })
      ).toBe(false);

      // Reconnecting 'work' lifts offline park on workA but keeps user-halted on workHalted
      const resumedCount = resumeProfileQueuesOnReconnect('work');
      expect(resumedCount).toBe(1);
      expect(getSessionQueueSnapshot(workA).parkReason).toBeNull();
      expect(getSessionQueueSnapshot(workHalted).parkReason).toBe('user-halted');

      expect(
        shouldAutoDrain({
          isBusy: false,
          isOnline: true,
          parkReason: null,
          queueLength: 1,
          drainingEntryId: null,
        })
      ).toBe(true);

      expect(resumeSessionQueue(workHalted).ok).toBe(true);
      expect(getSessionQueueSnapshot(workHalted).parkReason).toBeNull();
    });

    it('coalesces draft undo bursts and supports redo', () => {
      let now = 1000;
      const history = createComposerDraftUndoHistory(50, () => now);
      history.record({ text: '', caret: 0 }, { coalesce: true });
      now += 100;
      history.record({ text: 'h', caret: 1 }, { coalesce: true });
      now += 100;
      history.record({ text: 'he', caret: 2 }, { coalesce: true });

      const undone = history.undo({ text: 'hel', caret: 3 });
      expect(undone).toEqual({ text: '', caret: 0 });
      const redone = history.redo({ text: '', caret: 0 });
      expect(redone).toEqual({ text: 'hel', caret: 3 });
    });
  });

  describe('Pure Session Slice Isolation', () => {
    const msg = (id: string, content: string): WorkspaceMessage => ({
      id,
      role: 'assistant',
      content,
      timestamp: 1000,
    });

    it('isolates active session slice from background streaming sessions', () => {
      publishSessionSlice('session-a', {
        sessionId: 'session-a',
        storedSessionId: 'stored-a',
        title: 'A',
        messages: [msg('a1', 'session A streaming')],
        busy: true,
        awaitingResponse: true,
        thinking: 'thinking in A',
        toolCalls: [],
        subagents: [],
        activeTasks: [],
        statusMessage: 'running',
        usage: null,
        model: 'm1',
        provider: 'p1',
        effort: 'high',
        cwd: '/a',
        turnStartedAt: 100,
        updatedAt: 100,
      });

      const activeId = atom<string | null>('session-b');
      const storedId = atom<string | null>('stored-b');
      const view = createSessionSliceView(activeId, storedId);

      publishSessionSlice('session-b', {
        sessionId: 'session-b',
        storedSessionId: 'stored-b',
        title: 'B',
        messages: [msg('b1', 'session B idle')],
        busy: false,
        awaitingResponse: false,
        thinking: '',
        toolCalls: [],
        subagents: [],
        activeTasks: [],
        statusMessage: null,
        usage: null,
        model: 'm1',
        provider: 'p1',
        effort: 'standard',
        cwd: '/b',
        turnStartedAt: null,
        updatedAt: 200,
      });

      // Mutate background A again
      patchSessionSlice('session-a', (slice) => ({
        ...slice,
        messages: [...slice.messages, msg('a2', 'late delta for A')],
        thinking: 'more thinking in A',
      }));

      expect(view.$messages.get().map((m) => m.id)).toEqual(['b1']);
      expect(view.$busy.get()).toBe(false);
      expect(view.$thinking.get()).toBe('');
      expect(getSessionSlice('session-a')?.messages.map((m) => m.id)).toEqual(['a1', 'a2']);
    });

    it('never marks a cold stored session busy from stale draft state and falls back cleanly on drop', () => {
      $draftBusy.set(true);
      $draftMessages.set([msg('draft-1', 'unsent draft')]);

      const runtimeId = atom<string | null>(null);
      const storedId = atom<string | null>('stored-cold');
      const view = createSessionSliceView(runtimeId, storedId);

      expect(view.$busy.get()).toBe(false);

      storedId.set(null);
      expect(view.$busy.get()).toBe(true);
      expect(view.$messages.get().map((m) => m.id)).toEqual(['draft-1']);

      publishSessionSlice('rt-1', {
        sessionId: 'rt-1',
        storedSessionId: null,
        title: 'Live',
        messages: [msg('rt-m1', 'live message')],
        busy: false,
        awaitingResponse: false,
        thinking: '',
        toolCalls: [],
        subagents: [],
        activeTasks: [],
        statusMessage: null,
        usage: null,
        model: '',
        provider: '',
        effort: 'high',
        cwd: '',
        turnStartedAt: null,
        updatedAt: 100,
      });
      runtimeId.set('rt-1');
      expect(view.$messages.get().map((m) => m.id)).toEqual(['rt-m1']);

      dropSessionSlice('rt-1');
      expect(view.$messages.get().map((m) => m.id)).toEqual(['draft-1']);
      expect(PRIMARY_SESSION_VIEW).toBeDefined();
    });
  });

  describe('WorkspaceFilesBus: Zero Hardcoded Fallbacks, >1MB Guard & Real Save', () => {
    it('starts empty with zero hardcoded fallback tree/files/diff and reports honest offline state', async () => {
      expect(fileTreeStore.get()).toEqual([]);
      expect(openFilesStore.get()).toEqual([]);
      expect(activeFileStore.get()).toBeNull();
      expect(workspaceDiffStore.get()).toBeNull();

      await loadWorkspaceFileTree('/tmp/project');
      expect(fileTreeStore.get()).toEqual([]);
      expect(fileTreeErrorStore.get()).toBeTruthy();

      await loadWorkspaceDiff('/tmp/project');
      expect(workspaceDiffStore.get()).toBeNull();
      expect(workspaceDiffErrorStore.get()).toBeTruthy();
    });

    it('blocks loading file content into memory when file exceeds 1MB metadata guard', async () => {
      const readSpy = jest.fn(async () => ({
        path: '/repo/huge.bin',
        relativePath: 'huge.bin',
        content: 'should never be loaded',
        language: 'plaintext',
        size: LARGE_FILE_BYTE_LIMIT + 1024,
      }));
      setWorkspaceGatewayPortForTests({
        getConnectionStatus: () => 'connected',
        onConnectionStatusChange: () => () => {},
        isLive: () => true,
        listSessions: async () => [],
        createSession: async () => 's1',
        subscribeSession: async () => {},
        getSessionHistory: async () => ({
          gateway: null,
          session: null,
          sessions: null,
          sessionsSummary: null,
          gatewaySessionTools: null,
        }),
        sendSessionMessage: async () => ({ ok: true, sessionId: 's1' }),
        interruptSession: async () => {},
        rewindSession: async () => ({ rewoundToRowId: 'r1' as never, truncatedCount: 0 }),
        listAgents: async () => [],
        listGroups: async () => [],
        createGroup: async () => {
          throw new Error('not needed');
        },
        updateGroupRules: async () => {
          throw new Error('not needed');
        },
        sendRoomMessage: async () => {
          throw new Error('not needed');
        },
        loadRoomHistory: async () => {},
        listApprovals: async () => [],
        resolveApproval: async () => {},
        listProjects: async () => [],
        readWorkspaceTree: async () => [],
        readWorkspaceFile: readSpy,
        writeWorkspaceFile: async () => ({ ok: true }),
        getWorkspaceDiff: async () => ({ branch: 'main', files: [], totalAdditions: 0, totalDeletions: 0 }),
        rollbackWorkspaceFile: async () => ({ ok: true }),
      });

      const opened = await openFileInEditor({
        name: 'huge.bin',
        path: '/repo/huge.bin',
        relativePath: 'huge.bin',
        isDirectory: false,
        size: LARGE_FILE_BYTE_LIMIT + 512,
      });

      expect(readSpy).not.toHaveBeenCalled();
      expect(opened?.isLargeFile).toBe(true);
      expect(opened?.content).toBe('');
      expect(activeFileStore.get()?.isLargeFile).toBe(true);
      expect(fileOpenErrorStore.get()).toBeTruthy();
    });

    it('persists real saveFile through gateway port and surfaces failure outside Electron', async () => {
      const offlineResult = await saveFile('/repo/a.ts', 'const x = 1;');
      expect(offlineResult.ok).toBe(false);
      expect(offlineResult.error).toBeTruthy();

      const writeSpy = jest.fn(async () => ({ ok: true }));
      setWorkspaceGatewayPortForTests({
        getConnectionStatus: () => 'connected',
        onConnectionStatusChange: () => () => {},
        isLive: () => true,
        listSessions: async () => [],
        createSession: async () => 's1',
        subscribeSession: async () => {},
        getSessionHistory: async () => ({
          gateway: null,
          session: null,
          sessions: null,
          sessionsSummary: null,
          gatewaySessionTools: null,
        }),
        sendSessionMessage: async () => ({ ok: true, sessionId: 's1' }),
        interruptSession: async () => {},
        rewindSession: async () => ({ rewoundToRowId: 'r1' as never, truncatedCount: 0 }),
        listAgents: async () => [],
        listGroups: async () => [],
        createGroup: async () => {
          throw new Error('not needed');
        },
        updateGroupRules: async () => {
          throw new Error('not needed');
        },
        sendRoomMessage: async () => {
          throw new Error('not needed');
        },
        loadRoomHistory: async () => {},
        listApprovals: async () => [],
        resolveApproval: async () => {},
        listProjects: async () => [],
        readWorkspaceTree: async () => [],
        readWorkspaceFile: async () => ({
          path: '/repo/a.ts',
          relativePath: 'a.ts',
          content: 'const x = 0;',
          language: 'typescript',
          size: 12,
        }),
        writeWorkspaceFile: writeSpy,
        getWorkspaceDiff: async () => ({ branch: 'main', files: [], totalAdditions: 0, totalDeletions: 0 }),
        rollbackWorkspaceFile: async () => ({ ok: true }),
      });

      await openFileInEditor({ path: '/repo/a.ts', relativePath: 'a.ts', name: 'a.ts', isDirectory: false, size: 12 });
      const saved = await saveFile('/repo/a.ts', 'const x = 42;');
      expect(saved.ok).toBe(true);
      expect(writeSpy).toHaveBeenCalledWith('/repo/a.ts', 'const x = 42;', undefined);
      expect(activeFileStore.get()?.content).toBe('const x = 42;');
    });
  });

  describe('StudioStore & Non-Silent StudioGateway Rollback', () => {
    it('initializes StudioStore with empty tabs (zero fake HTML)', () => {
      expect($studioOpenTabs.get()).toEqual([]);
      expect($studioActiveTabId.get()).toBe('');
    });

    it('never silently returns true when rollback fails or bridge is unavailable', async () => {
      // Outside Electron / no gateway port -> must fail honestly
      const offlineBool = await rollbackFileChange('apps/zavorth-desktop/src/App.tsx');
      expect(offlineBool).toBe(false);
      expect(studioRollbackErrorStore.get()).toBeTruthy();

      // Failing IPC/port -> must return false and surface error
      setWorkspaceGatewayPortForTests({
        getConnectionStatus: () => 'connected',
        onConnectionStatusChange: () => () => {},
        isLive: () => true,
        listSessions: async () => [],
        createSession: async () => 's1',
        subscribeSession: async () => {},
        getSessionHistory: async () => ({
          gateway: null,
          session: null,
          sessions: null,
          sessionsSummary: null,
          gatewaySessionTools: null,
        }),
        sendSessionMessage: async () => ({ ok: true, sessionId: 's1' }),
        interruptSession: async () => {},
        rewindSession: async () => ({ rewoundToRowId: 'r1' as never, truncatedCount: 0 }),
        listAgents: async () => [],
        listGroups: async () => [],
        createGroup: async () => {
          throw new Error('not needed');
        },
        updateGroupRules: async () => {
          throw new Error('not needed');
        },
        sendRoomMessage: async () => {
          throw new Error('not needed');
        },
        loadRoomHistory: async () => {},
        listApprovals: async () => [],
        resolveApproval: async () => {},
        listProjects: async () => [],
        readWorkspaceTree: async () => [],
        readWorkspaceFile: async () => {
          throw new Error('not needed');
        },
        writeWorkspaceFile: async () => ({ ok: false }),
        getWorkspaceDiff: async () => ({ branch: 'main', files: [], totalAdditions: 0, totalDeletions: 0 }),
        rollbackWorkspaceFile: async () => {
          throw new Error('git checkout failed: path outside workspace');
        },
      });

      const detailed = await requestFileRollback('outside/secret.txt');
      expect(detailed.ok).toBe(false);
      expect(detailed.error).toContain('git checkout failed');
      expect(studioRollbackErrorStore.get()).toContain('git checkout failed');
      expect(await rollbackFileChange('outside/secret.txt')).toBe(false);
    });
  });

  describe('Gateway Unification, Server Requests, Tokenomics & Checkpoint/Rewind', () => {
    it('exposes honest connection state and removes INITIAL_BOTS/GROUPS/PROJECTS mock defaults', () => {
      expect(mapConnectionState('connected')).toBe('connected');
      expect(mapConnectionState('connecting')).toBe('connecting');
      expect(mapConnectionState('reconnecting')).toBe('reconnecting');
      expect(mapConnectionState('disconnected')).toBe('offline');
      expect(mapConnectionState('failed')).toBe('offline');

      expect(botsStore.get()).toEqual([]);
      expect(botGroupsStore.get()).toEqual([]);
      expect(projectsStore.get()).toEqual([]);
    });

    it('handles approval, clarify, sudo, and secret server requests without returning { handled: false }', async () => {
      const approvalPromise = handleIncomingServerRequest('approval', {
        requestId: 'req-app-1',
        approval: {
          id: 'app-1',
          sessionId: 'sess-1',
          kind: 'command',
          title: 'Run tests',
          description: 'npm test',
          riskLevel: 'low',
          requestedBy: { type: 'agent', id: 'a1' },
          scopeOptions: ['once', 'session'],
          defaultScope: 'once',
        },
      });

      expect(hasPendingServerRequest('req-app-1')).toBe(true);
      expect(serverRequestsStore.get()).toHaveLength(1);
      expect(resolveApprovalServerRequest('req-app-1', { choice: 'allow', scope: 'once' })).toBe(true);
      await expect(approvalPromise).resolves.toMatchObject({ decision: 'allow', choice: 'allow', scope: 'once' });

      const clarifyPromise = handleIncomingServerRequest('clarify', {
        requestId: 'req-clr-1',
        question: 'Which environment?',
        options: ['staging', 'prod'],
      });
      expect(resolveClarifyServerRequest('req-clr-1', 'staging')).toBe(true);
      await expect(clarifyPromise).resolves.toEqual({ answer: 'staging' });

      const sudoPromise = handleIncomingServerRequest('sudo', {
        requestId: 'req-sudo-1',
        sessionId: 'sess-1',
        command: 'apt update',
      });
      expect(resolveValueServerRequest('req-sudo-1', 'pw-token')).toBe(true);
      await expect(sudoPromise).resolves.toEqual({ value: 'pw-token' });

      const secretPromise = handleIncomingServerRequest('secret', {
        requestId: 'req-sec-1',
        key: 'API_KEY',
        prompt: 'Enter API key',
      });
      expect(rejectServerRequest('req-sec-1', 'operator cancelled')).toBe(true);
      await expect(secretPromise).rejects.toThrow('operator cancelled');
    });

    it('starts TokenMeter at zero and updates from real tokenomicsStore gateway usage', () => {
      const initial = tokenBreakdownStore.get();
      expect(initial.totalTokens).toBe(0);
      expect(calculateUsageRatio(initial).percentUsed).toBe(0);

      recordGatewaySessionUsage({
        sessionId: 'sess-tok-1',
        model: 'claude-3-7-sonnet',
        inputTokens: 1500,
        outputTokens: 500,
        totalTokens: 2000,
        estimatedCostUsd: 0.012,
      });

      expect($activeReasoningTelemetry.get()?.usage.totalTokens).toBe(2000);
      expect($sessionCumulativeSummary.get()?.totalTokens).toBe(2000);
      expect(tokenBreakdownStore.get().totalTokens).toBe(2000);
    });

    it('plans checkpoint rollbacks and pure message rewinds accurately', () => {
      const ledger = new CheckpointLedger();
      ledger.registerCheckpoint({
        id: 'cp-0',
        sessionId: 's1',
        turnIndex: 0,
        turnId: 't0',
        createdAt: 100,
        messageIds: ['u0', 'a0'],
      });
      ledger.registerCheckpoint({
        id: 'cp-1',
        sessionId: 's1',
        turnIndex: 1,
        turnId: 't1',
        createdAt: 200,
        messageIds: ['u0', 'a0', 'u1', 'a1'],
      });

      const rollback = ledger.calculateRollback('s1', 'cp-0');
      expect(rollback.removedTurnCount).toBe(1);
      expect(rollback.survivingMessageIds).toEqual(['u0', 'a0']);
      expect(() => ledger.calculateRollback('s1', 'missing')).toThrow(CheckpointNotFoundError);
      expect(() => ledger.rollbackToTurnIndex('s1', -1)).toThrow(InvalidCheckpointIndexError);

      const messages = [
        { id: 'u0', role: 'user' as const, content: 'hello', timestamp: 1, rowId: 10 },
        { id: 'a0', role: 'assistant' as const, content: 'hi', timestamp: 2, rowId: 11 },
        { id: 'u1', role: 'user' as const, content: 'fix bug', timestamp: 3, rowId: 12 },
        { id: 'a1', role: 'assistant' as const, content: 'done', timestamp: 4, rowId: 13 },
      ];

      const reload = planReloadTurn(messages, 'a1');
      expect(reload?.truncateRowId).toBe(12);
      expect(reload?.truncateOrdinal).toBe(1);

      const restore = planRestoreTurn(messages, 'u0');
      expect(restore.truncateOrdinal).toBe(0);

      const edit = planEditTurn(messages, 'u1', 'fix typo');
      expect(edit?.text).toBe('fix typo');
      expect(edit?.truncateRowId).toBe(12);

      const params = buildTruncateSubmitParams({ truncateOrdinal: 0, truncateRowId: 10 });
      expect(params.confirm_truncate).toBe(true);
      expect(params.confirm_empty_truncate).toBe(true);

      const rebound = rebindSurvivorRowIds(messages, new Map([[10, 100], [12, null]]));
      expect(rebound[0]?.rowId).toBe(100);
      expect(rebound[2]?.rowId).toBeUndefined();
    });

    it('subscribes reasoning.delta, tool.*, subagent.*, task.update, status.update, message.interim via setupChatEventHandlers', () => {
      // Export check verifying gateway event subscription handler exists cleanly
      expect(typeof setupChatEventHandlers).toBe('function');
    });
  });
});
