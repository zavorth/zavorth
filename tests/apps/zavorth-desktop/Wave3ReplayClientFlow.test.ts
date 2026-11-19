import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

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
  type QueuedPromptEntry,
  type SessionQueueState,
} from '../../../apps/zavorth-desktop/src/core/composer/composerQueueStore';

import {
  handleIncomingServerRequest,
  hasPendingServerRequest,
  rejectServerRequest,
  resetServerRequestsForTests,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  resolveValueServerRequest,
  serverRequestsStore,
  activeServerRequestStore,
  type ApprovalResult,
  type ClarifyResult,
  type ValueResult,
} from '../../../apps/zavorth-desktop/src/core/gateway/serverRequestsStore';

import {
  CheckpointLedger,
  applyReloadOptimisticSlice,
  applyRewindOptimisticSlice,
  planEditTurn,
  planReloadTurn,
  planRestoreTurn,
  rebindSurvivorRowIds,
  type EditPlan,
  type ReloadPlan,
  type RestorePlan,
  type RewindableMessage,
  type SessionCheckpoint,
} from '../../../apps/zavorth-desktop/src/core/session/checkpointClient';

import type { SessionSliceState } from '../../../apps/zavorth-desktop/src/core/session/sessionSliceStore';

import {
  $activeReasoningTelemetry,
  $sessionCumulativeSummary,
  $sessionTokenomicsHistory,
  finishReasoningTurn,
  recordCompactionSavings,
  recordGatewaySessionUsage,
  resetTokenomicsForTests,
  startReasoningTurn,
  updateReasoningPhase,
  updateReasoningUsage,
  type SessionCumulativeTokenomics,
} from '../../../apps/zavorth-desktop/src/core/tokens/tokenomicsStore';

describe('Wave3ReplayClientFlow: Desktop Core State Integration Suite', () => {
  const scope = { profileKey: 'default', sessionKey: 'session-wave3-client-flow-1' };

  beforeEach(() => {
    resetComposerQueueForTests();
    resetServerRequestsForTests();
    resetTokenomicsForTests();
  });

  afterEach(() => {
    resetComposerQueueForTests();
    resetServerRequestsForTests();
    resetTokenomicsForTests();
  });

  describe('1. composerQueueStore: Atomic Drain Lock, Multi-Item Reorder, Undo Recovery & Offline Park/Resume', () => {
    it('enforces atomic drain lock where drainingEntryId blocks concurrent reorder, cancel, edit, and undo races', () => {
      // 1. Enqueue three prompt items
      const enq1 = enqueueQueuedPrompt(scope, { text: 'Item 1: Build TypeScript contracts' });
      const enq2 = enqueueQueuedPrompt(scope, { text: 'Item 2: Implement domain logic' });
      const enq3 = enqueueQueuedPrompt(scope, { text: 'Item 3: Run comprehensive verification' });

      expect(enq1.ok).toBe(true);
      expect(enq2.ok).toBe(true);
      expect(enq3.ok).toBe(true);

      const item1Id = enq1.entry?.id ?? '';
      const item2Id = enq2.entry?.id ?? '';
      const item3Id = enq3.entry?.id ?? '';

      // Verify FIFO order
      const initialEntries = getQueuedPrompts(scope);
      expect(initialEntries).toHaveLength(3);
      expect(initialEntries[0]?.id).toBe(item1Id);
      expect(initialEntries[1]?.id).toBe(item2Id);
      expect(initialEntries[2]?.id).toBe(item3Id);

      // 2. Atomically acquire drain lock on head item
      const drainBeginResult = beginDrainQueuedPrompt(scope);
      expect(drainBeginResult.ok).toBe(true);
      expect(drainBeginResult.entry?.id).toBe(item1Id);

      // Verify draining lock is held
      const snapshotWhileDraining = getSessionQueueSnapshot(scope);
      expect(snapshotWhileDraining.drainingEntryId).toBe(item1Id);

      // 3. Second concurrent drain attempt must fail with 'already-draining'
      const concurrentDrainResult = beginDrainQueuedPrompt(scope);
      expect(concurrentDrainResult.ok).toBe(false);
      expect(concurrentDrainResult.reason).toBe('already-draining');

      // 4. Reorder affecting draining entry must fail with 'entry-draining'
      const reorderAttempt = reorderQueuedPrompts(scope, [item2Id, item1Id, item3Id]);
      expect(reorderAttempt.ok).toBe(false);
      expect(reorderAttempt.reason).toBe('entry-draining');

      // 5. Cancel of draining entry must fail with 'entry-draining'
      const cancelAttempt = cancelQueuedPrompt(scope, item1Id);
      expect(cancelAttempt.ok).toBe(false);
      expect(cancelAttempt.reason).toBe('entry-draining');

      // 6. Undo during drain lock must fail with 'entry-draining'
      const undoAttempt = undoLastQueueMutation(scope);
      expect(undoAttempt.ok).toBe(false);
      expect(undoAttempt.reason).toBe('entry-draining');

      // 7. Edit on draining entry must fail with 'entry-draining'
      const editAttempt = beginEditQueuedPrompt(scope, item1Id);
      expect(editAttempt.ok).toBe(false);
      expect(editAttempt.reason).toBe('entry-draining');

      // 8. Fail-drain releases lock without losing the entry
      const failDrainResult = failDrainQueuedPrompt(scope, item1Id);
      expect(failDrainResult.ok).toBe(true);

      const snapshotAfterFail = getSessionQueueSnapshot(scope);
      expect(snapshotAfterFail.drainingEntryId).toBeNull();
      expect(snapshotAfterFail.entries).toHaveLength(3);
      expect(snapshotAfterFail.entries[0]?.id).toBe(item1Id);

      // 9. Re-drain and successfully complete drain
      const drainBeginAgain = beginDrainQueuedPrompt(scope);
      expect(drainBeginAgain.ok).toBe(true);
      expect(drainBeginAgain.entry?.id).toBe(item1Id);

      const completeResult = completeDrainQueuedPrompt(scope, item1Id);
      expect(completeResult.ok).toBe(true);

      const snapshotAfterComplete = getSessionQueueSnapshot(scope);
      expect(snapshotAfterComplete.drainingEntryId).toBeNull();
      expect(snapshotAfterComplete.entries).toHaveLength(2);
      expect(snapshotAfterComplete.entries[0]?.id).toBe(item2Id);
      expect(snapshotAfterComplete.entries[1]?.id).toBe(item3Id);
    });

    it('supports multi-item reorder, moveUp/moveDown, and undo stack recovery', () => {
      const enqA = enqueueQueuedPrompt(scope, { text: 'Alpha task' });
      const enqB = enqueueQueuedPrompt(scope, { text: 'Beta task' });
      const enqC = enqueueQueuedPrompt(scope, { text: 'Gamma task' });

      const idA = enqA.entry?.id ?? '';
      const idB = enqB.entry?.id ?? '';
      const idC = enqC.entry?.id ?? '';

      // Multi-item reorder (e.g. simulated Ctrl+Enter multi-item queue arrangement)
      const reorderResult = reorderQueuedPrompts(scope, [idC, idA, idB]);
      expect(reorderResult.ok).toBe(true);

      let currentEntries = getQueuedPrompts(scope);
      expect(currentEntries.map((e) => e.id)).toEqual([idC, idA, idB]);

      // Move Down: move C down (should swap with A)
      const moveDownResult = moveQueuedPromptDown(scope, idC);
      expect(moveDownResult.ok).toBe(true);
      currentEntries = getQueuedPrompts(scope);
      expect(currentEntries.map((e) => e.id)).toEqual([idA, idC, idB]);

      // Move Up: move B up (should swap with C)
      const moveUpResult = moveQueuedPromptUp(scope, idB);
      expect(moveUpResult.ok).toBe(true);
      currentEntries = getQueuedPrompts(scope);
      expect(currentEntries.map((e) => e.id)).toEqual([idA, idB, idC]);

      // Cancel entry B
      const cancelBResult = cancelQueuedPrompt(scope, idB);
      expect(cancelBResult.ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.id)).toEqual([idA, idC]);

      // Undo stack recovery: undo cancel of B -> restores B!
      const undo1Result = undoLastQueueMutation(scope);
      expect(undo1Result.ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.id)).toEqual([idA, idB, idC]);

      // Undo moveUp -> restores [idA, idC, idB]
      const undo2Result = undoLastQueueMutation(scope);
      expect(undo2Result.ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.id)).toEqual([idA, idC, idB]);

      // Undo moveDown -> restores [idC, idA, idB]
      const undo3Result = undoLastQueueMutation(scope);
      expect(undo3Result.ok).toBe(true);
      expect(getQueuedPrompts(scope).map((e) => e.id)).toEqual([idC, idA, idB]);
    });

    it('parks queue on gateway-offline and resumes cleanly on reconnect', () => {
      enqueueQueuedPrompt(scope, { text: 'Prompt queued before network drop' });
      enqueueQueuedPrompt(scope, { text: 'Second offline prompt' });

      // Before park: auto-drain check allows draining
      expect(
        shouldAutoDrain({
          isBusy: false,
          isOnline: true,
          parkReason: null,
          queueLength: 2,
          drainingEntryId: null,
        }),
      ).toBe(true);

      // 1. Gateway drops: park profile queues offline
      const parkedCount = parkProfileQueuesOffline('default');
      expect(parkedCount).toBe(1);

      const parkedSnapshot = getSessionQueueSnapshot(scope);
      expect(parkedSnapshot.parkReason).toBe('gateway-offline');

      // Auto drain check must block while parked
      expect(
        shouldAutoDrain({
          isBusy: false,
          isOnline: false,
          parkReason: parkedSnapshot.parkReason,
          queueLength: 2,
          drainingEntryId: null,
        }),
      ).toBe(false);

      // Drain attempt while parked fails closed
      const drainWhileParked = beginDrainQueuedPrompt(scope);
      expect(drainWhileParked.ok).toBe(false);
      expect(drainWhileParked.reason).toBe('queue-parked');

      // 2. Gateway reconnects: resume offline-parked queues
      const resumedCount = resumeProfileQueuesOnReconnect('default');
      expect(resumedCount).toBe(1);

      const resumedSnapshot = getSessionQueueSnapshot(scope);
      expect(resumedSnapshot.parkReason).toBeNull();

      // Auto drain check is now unblocked
      expect(
        shouldAutoDrain({
          isBusy: false,
          isOnline: true,
          parkReason: resumedSnapshot.parkReason,
          queueLength: 2,
          drainingEntryId: null,
        }),
      ).toBe(true);

      // Drain succeeds now
      const drainAfterResume = beginDrainQueuedPrompt(scope);
      expect(drainAfterResume.ok).toBe(true);
    });
  });

  describe('2. serverRequestsStore: Deny & Steer, Clarify Numeric Choices & Sudo/Secret Redaction', () => {
    it('handles Deny & Steer on approval requests with custom steering directives', async () => {
      const approvalPromise = handleIncomingServerRequest('approval', {
        id: 'req-approval-steer-01',
        sessionId: scope.sessionKey,
        command: 'rmdir /s /q build',
        approval: {
          id: 'appr-01',
          title: 'Destructive Directory Removal',
          description: 'Delete entire build cache directory',
          riskLevel: 'critical',
          scopeOptions: ['once', 'session'],
          defaultScope: 'once',
        },
      });

      expect(hasPendingServerRequest('req-approval-steer-01')).toBe(true);
      const activeRequest = activeServerRequestStore.get();
      expect(activeRequest?.id).toBe('req-approval-steer-01');
      expect(activeRequest?.kind).toBe('approval');

      // Resolve with Deny & Steer
      const resolved = resolveApprovalServerRequest('req-approval-steer-01', {
        choice: 'deny',
        customResponse: 'Do not remove build cache; execute incremental clean target instead.',
      });

      expect(resolved).toBe(true);

      const result = (await approvalPromise) as ApprovalResult;
      expect(result.decision).toBe('deny');
      expect(result.choice).toBe('deny');
      expect(result.customResponse).toBe('Do not remove build cache; execute incremental clean target instead.');
      expect(result.scope).toBe('once');

      expect(hasPendingServerRequest('req-approval-steer-01')).toBe(false);
      expect(serverRequestsStore.get()).toHaveLength(0);
    });

    it('handles Clarify requests with numeric choices and multi-select options', async () => {
      const clarifyPromise = handleIncomingServerRequest('clarify', {
        id: 'req-clarify-num-02',
        sessionId: scope.sessionKey,
        question: 'Select optimization levels to apply:',
        options: ['0: Dead code elimination', '1: Inline constant folding', '2: Tree shaking'],
        multiSelect: true,
      });

      expect(hasPendingServerRequest('req-clarify-num-02')).toBe(true);
      const activeReq = activeServerRequestStore.get();
      expect(activeReq?.kind).toBe('clarify');

      // Resolve with numeric choices ['0', '2']
      const resolved = resolveClarifyServerRequest('req-clarify-num-02', ['0', '2']);
      expect(resolved).toBe(true);

      const clarifyResult = (await clarifyPromise) as ClarifyResult;
      expect(clarifyResult.answer).toEqual(['0', '2']);
      expect(hasPendingServerRequest('req-clarify-num-02')).toBe(false);
    });

    it('resolves sudo and secret requests without leaking sensitive plaintext into store telemetry', async () => {
      // 1. Sudo request
      const sudoPromise = handleIncomingServerRequest('sudo', {
        id: 'req-sudo-03',
        sessionId: scope.sessionKey,
        command: 'systemctl reload zavorth-daemon',
      });

      expect(hasPendingServerRequest('req-sudo-03')).toBe(true);
      const sudoActive = activeServerRequestStore.get();
      expect(sudoActive?.kind).toBe('sudo');

      const sudoResolved = resolveValueServerRequest('req-sudo-03', 'root_super_admin_pass_9988');
      expect(sudoResolved).toBe(true);

      const sudoResult = (await sudoPromise) as ValueResult;
      expect(sudoResult.value).toBe('root_super_admin_pass_9988');

      // Verify serverRequestsStore does NOT retain the secret
      const remainingRequests = serverRequestsStore.get();
      expect(JSON.stringify(remainingRequests)).not.toContain('root_super_admin_pass_9988');

      // 2. Secret request
      const secretPromise = handleIncomingServerRequest('secret', {
        id: 'req-secret-04',
        sessionId: scope.sessionKey,
        key: 'ANTHROPIC_API_KEY',
        prompt: 'Enter production Anthropic API key:',
      });

      expect(hasPendingServerRequest('req-secret-04')).toBe(true);
      const secretResolved = resolveValueServerRequest('req-secret-04', 'sk-ant-live-secret-token-xyz7766');
      expect(secretResolved).toBe(true);

      const secretResult = (await secretPromise) as ValueResult;
      expect(secretResult.value).toBe('sk-ant-live-secret-token-xyz7766');

      expect(JSON.stringify(serverRequestsStore.get())).not.toContain('sk-ant-live-secret-token-xyz7766');
    });
  });

  describe('3. checkpointClient: Rewind/Reload Optimistic Slices & Turn Rollback Math', () => {
    const mockMessages: readonly RewindableMessage[] = [
      { id: 'usr-1', role: 'user', content: 'Create a microservice architecture', rowId: 101 },
      { id: 'asst-1', role: 'assistant', content: 'Creating microservice layout...', rowId: 102 },
      { id: 'usr-2', role: 'user', content: 'Add Redis caching layer', rowId: 103 },
      { id: 'asst-2', role: 'assistant', content: 'Added Redis cache with connection pool.', rowId: 104 },
    ];

    const initialSlice: SessionSliceState = {
      sessionId: scope.sessionKey,
      workspaceName: 'DevWorkspace',
      workspacePath: 'C:\\DEV WORKSPACE',
      messages: mockMessages,
      awaitingResponse: false,
      busy: false,
      turnStartedAt: null,
      streamingMessageId: null,
      draft: '',
      historyLoaded: true,
      runtimeActive: true,
    };

    it('plans and applies reload optimistic slices accurately without losing branch lineage', () => {
      const reloadPlan: ReloadPlan | null = planReloadTurn(mockMessages, 'asst-2');
      expect(reloadPlan).not.toBeNull();
      expect(reloadPlan?.userIndex).toBe(2);
      expect(reloadPlan?.text).toBe('Add Redis caching layer');
      expect(reloadPlan?.truncateRowId).toBe(103);

      if (reloadPlan) {
        const reloadedSlice = applyReloadOptimisticSlice(initialSlice, reloadPlan);
        expect(reloadedSlice.awaitingResponse).toBe(true);
        expect(reloadedSlice.busy).toBe(true);
        expect(reloadedSlice.turnStartedAt).toBeGreaterThan(0);

        // Assistant message must be preserved but hidden with branchGroupId
        const assistantMsg = reloadedSlice.messages.find((m) => m.id === 'asst-2');
        expect(assistantMsg?.hidden).toBe(true);
        expect(assistantMsg?.branchGroupId).toBe(reloadPlan.branchGroupId);
      }
    });

    it('plans and applies edit rewind optimistic slices dropping superseded turns', () => {
      const editPlan: EditPlan | null = planEditTurn(
        mockMessages,
        'usr-2',
        'Add Redis caching and Memcached fallback',
      );

      expect(editPlan).not.toBeNull();
      expect(editPlan?.sourceIndex).toBe(2);
      expect(editPlan?.text).toBe('Add Redis caching and Memcached fallback');
      expect(editPlan?.truncateRowId).toBe(103);

      if (editPlan) {
        const rewoundSlice = applyRewindOptimisticSlice(
          initialSlice,
          editPlan.sourceIndex,
          editPlan.editedMessage,
        );

        expect(rewoundSlice.awaitingResponse).toBe(true);
        expect(rewoundSlice.busy).toBe(true);

        // Previous turns (usr-1, asst-1) plus edited usr-2; superseded asst-2 dropped
        expect(rewoundSlice.messages).toHaveLength(3);
        expect(rewoundSlice.messages[2]?.content).toBe('Add Redis caching and Memcached fallback');
        expect(rewoundSlice.messages.some((m) => m.id === 'asst-2')).toBe(false);
      }
    });

    it('rebinds durable survivor row ids and manages checkpoint ledger rollback math', () => {
      // Rebind durable survivor row ids via Map (remapping all existing row ids)
      const rowIdMap = new Map<number, number | null>([
        [101, 501],
        [102, 502],
        [103, 503],
        [104, 504],
      ]);
      const rebound = rebindSurvivorRowIds(mockMessages, rowIdMap);
      expect(rebound[0]?.rowId).toBe(501);
      expect(rebound[1]?.rowId).toBe(502);
      expect(rebound[2]?.rowId).toBe(503);
      expect(rebound[3]?.rowId).toBe(504);

      // Rebind via array (maps user messages in order: user 0 -> 601, user 1 -> 602)
      const reboundArray = rebindSurvivorRowIds(mockMessages, [601, 602]);
      expect(reboundArray[0]?.rowId).toBe(601);
      expect(reboundArray[2]?.rowId).toBe(602);

      // Checkpoint ledger rollback math
      const ledger = new CheckpointLedger();

      const cp1: SessionCheckpoint = {
        id: 'cp-1',
        sessionId: scope.sessionKey,
        turnIndex: 1,
        turnId: 'turn-1',
        createdAt: 1000,
        messageIds: ['usr-1', 'asst-1'],
      };

      const cp2: SessionCheckpoint = {
        id: 'cp-2',
        sessionId: scope.sessionKey,
        turnIndex: 2,
        turnId: 'turn-2',
        createdAt: 2000,
        messageIds: ['usr-1', 'asst-1', 'usr-2', 'asst-2'],
      };

      const cp3: SessionCheckpoint = {
        id: 'cp-3',
        sessionId: scope.sessionKey,
        turnIndex: 3,
        turnId: 'turn-3',
        createdAt: 3000,
        messageIds: ['usr-1', 'asst-1', 'usr-2', 'asst-2', 'usr-3'],
      };

      ledger.registerCheckpoint(cp1);
      ledger.registerCheckpoint(cp2);
      ledger.registerCheckpoint(cp3);

      expect(ledger.listCheckpoints(scope.sessionKey)).toHaveLength(3);

      const rollbackResult = ledger.calculateRollback(scope.sessionKey, 'cp-2');
      expect(rollbackResult.restoredCheckpoint.id).toBe('cp-2');
      expect(rollbackResult.removedTurnCount).toBe(1);
      expect(rollbackResult.survivingMessageIds).toEqual(cp2.messageIds);

      // Remaining checkpoints after rollback to cp-2
      const remainingCheckpoints = ledger.listCheckpoints(scope.sessionKey);
      expect(remainingCheckpoints).toHaveLength(2);
      expect(remainingCheckpoints.map((c) => c.id)).toEqual(['cp-2', 'cp-1']);
    });
  });

  describe('4. tokenomicsStore: Multi-Turn Reasoning Telemetry & Cumulative Summary Updates', () => {
    it('aggregates multi-turn reasoning telemetry, context projections, compaction savings, and cumulative summary', () => {
      const sessionId = scope.sessionKey;

      // Turn 1: Sonnet reasoning turn
      startReasoningTurn('turn-1', sessionId, 'claude-3-7-sonnet');
      updateReasoningPhase('analyzing');
      updateReasoningUsage({ inputTokens: 1200, outputTokens: 300, cacheReadTokens: 500 });
      recordCompactionSavings(2000, 1200, 'intra_turn');

      const activeTelTurn1 = $activeReasoningTelemetry.get();
      expect(activeTelTurn1).not.toBeNull();
      expect(activeTelTurn1?.phase).toBe('analyzing');
      expect(activeTelTurn1?.savings.savedTokens).toBe(800);
      expect(activeTelTurn1?.savings.compressionTechnique).toBe('intra_turn');

      updateReasoningPhase('synthesizing');
      const finishedTurn1 = finishReasoningTurn();
      expect(finishedTurn1).not.toBeNull();
      expect(finishedTurn1?.usage.inputTokens).toBe(1200);
      expect(finishedTurn1?.usage.outputTokens).toBe(300);

      // Verify summary after turn 1
      let summary = $sessionCumulativeSummary.get();
      expect(summary).not.toBeNull();
      expect(summary?.turnsCount).toBe(1);
      expect(summary?.totalInputTokens).toBe(1200);
      expect(summary?.totalOutputTokens).toBe(300);
      expect(summary?.totalCacheReadTokens).toBe(500);
      expect(summary?.totalSavedTokens).toBe(800);
      expect(summary?.totalCostUsd).toBeGreaterThan(0);

      // Turn 2: Second turn with context compaction
      startReasoningTurn('turn-2', sessionId, 'claude-3-7-sonnet');
      updateReasoningPhase('executing');
      updateReasoningUsage({ inputTokens: 2400, outputTokens: 600, cacheReadTokens: 1500 });
      recordCompactionSavings(3600, 2400, 'context_compaction');

      const finishedTurn2 = finishReasoningTurn();
      expect(finishedTurn2).not.toBeNull();

      // Verify cumulative summary updates across multiple turns
      summary = $sessionCumulativeSummary.get();
      expect(summary).not.toBeNull();
      expect(summary?.turnsCount).toBe(2);
      expect(summary?.totalInputTokens).toBe(3600); // 1200 + 2400
      expect(summary?.totalOutputTokens).toBe(900);  // 300 + 600
      expect(summary?.totalCacheReadTokens).toBe(2000); // 500 + 1500
      expect(summary?.totalTokens).toBe(6500); // 1200+300+500 + 2400+600+1500
      expect(summary?.totalSavedTokens).toBe(2000); // 800 + 1200
      expect(summary?.totalCostUsd).toBeGreaterThan(0);

      // Ingest gateway usage event for Turn 3
      startReasoningTurn('turn-3-gateway', sessionId, 'claude-3-7-sonnet');
      const gatewayRecord = recordGatewaySessionUsage({
        sessionId,
        model: 'claude-3-7-sonnet',
        turnId: 'turn-3-gateway',
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 300,
      });

      expect(gatewayRecord.turnId).toBe('turn-3-gateway');
      summary = $sessionCumulativeSummary.get();
      expect(summary?.turnsCount).toBe(3);
      expect(summary?.totalInputTokens).toBe(4600);
      expect(summary?.totalOutputTokens).toBe(1100);
      expect(summary?.totalCacheReadTokens).toBe(2300);
    });
  });
});
