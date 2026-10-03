import { useEffect } from 'react';
import { $gateway } from '@/store/gateway';
import {
  $activeSessionId,
  $awaitingResponse,
  $busy,
} from '@/store/session';
import {
  $subagentsBySession,
  activeSubagentCount,
  allSubagents,
} from '@/store/subagents';
import {
  $approvalRequest,
  answerApproval,
  clearApprovalRequest,
  replayPendingApproval,
} from '@/store/prompts';
import {
  $composerAttachments,
  createComposerAttachmentOccurrenceId,
  type ComposerAttachment,
} from '@/store/composer';
import type {
  IslandControl,
  IslandStatePayload,
  IslandApprovalRequest,
  IslandSubagentSummary,
} from '@/store/island-types';

function computeDangerLevel(command: string): 'low' | 'medium' | 'high' {
  const normalized = command.toLowerCase();
  if (
    normalized.includes('rm -rf') ||
    normalized.includes('sudo') ||
    normalized.includes('drop database') ||
    normalized.includes('delete from') ||
    normalized.includes(':(){ :|:& };:')
  ) {
    return 'high';
  }
  if (
    normalized.includes('chmod') ||
    normalized.includes('chown') ||
    normalized.includes('curl') ||
    normalized.includes('wget') ||
    normalized.includes('npm publish') ||
    normalized.includes('git push --force')
  ) {
    return 'medium';
  }
  return 'low';
}

function buildIslandPayload(): IslandStatePayload {
  const activeSessionId = $activeSessionId.get();
  const sessionSubagents = activeSessionId
    ? $subagentsBySession.get()[activeSessionId] ?? []
    : [];

  let activeCount = activeSubagentCount(sessionSubagents);
  let subagentList = sessionSubagents.filter(
    (s) => s.status === 'running' || s.status === 'queued'
  );

  // If active session has no subagents, check across all active sessions
  if (activeCount === 0) {
    const all = allSubagents($subagentsBySession.get());
    const runningAll = all.filter(
      (s) => s.status === 'running' || s.status === 'queued'
    );
    if (runningAll.length > 0) {
      activeCount = runningAll.length;
      subagentList = runningAll;
    }
  }

  const subagents: IslandSubagentSummary[] = subagentList.slice(0, 32).map((s) => ({
    id: s.id,
    goal: s.goal || 'Processing subagent workload',
    status: s.status,
    currentTool: s.currentTool,
  }));

  const activeApproval = $approvalRequest.get();
  let approvalRequest: IslandApprovalRequest | null = null;

  if (activeApproval) {
    approvalRequest = {
      id:
        activeApproval.requestId ||
        activeApproval.serverRequestId ||
        `approval-${Date.now()}`,
      requestId: activeApproval.requestId,
      serverRequestId: activeApproval.serverRequestId,
      sessionId: activeApproval.sessionId,
      command: activeApproval.command,
      description:
        activeApproval.description || 'Action requires authorization',
      dangerLevel: computeDangerLevel(activeApproval.command),
    };
  }

  return {
    activeSessionId,
    isBusy: $busy.get(),
    isAwaiting: $awaitingResponse.get(),
    activeSubagentsCount: activeCount,
    subagents,
    approvalRequest,
  };
}

export function useIslandBridge(): void {
  useEffect(() => {
    const island = window.zavorthDesktop?.island;
    if (!island) return;

    const pushState = () => {
      const payload = buildIslandPayload();
      island.pushState(payload);
    };

    // Subscriptions to live reactive stores
    const unsubs = [
      $activeSessionId.subscribe(pushState),
      $busy.subscribe(pushState),
      $awaitingResponse.subscribe(pushState),
      $subagentsBySession.subscribe(pushState),
      $approvalRequest.subscribe(pushState),
    ];

    // Handle inbound control messages from the Island window
    const removeControl = island.onControl((control: IslandControl) => {
      if (control.type === 'ready') {
        pushState();
        return;
      }

      if (control.type === 'approval-decision') {
        const gateway = $gateway.get();
        if (!gateway) return;

        void (async () => {
          try {
            await answerApproval(
              gateway,
              {
                requestId: control.requestId,
                serverRequestId: control.serverRequestId,
                sessionId: control.sessionId,
              },
              control.choice
            );
            clearApprovalRequest(control.sessionId, control.requestId);
            void replayPendingApproval(gateway, control.sessionId).catch(
              () => undefined
            );
          } catch (err) {
            console.error('[IslandBridge] Failed to answer approval:', err);
          }
        })();
        return;
      }

      if (control.type === 'file-drop') {
        if (!control.filePaths || control.filePaths.length === 0) return;

        const newAttachments: ComposerAttachment[] = control.filePaths.map(
          (filePath) => {
            const label = filePath.split(/[/\\]/).pop() || filePath;
            return {
              id: `island-file:${filePath}:${Date.now()}`,
              occurrenceId: createComposerAttachmentOccurrenceId(),
              kind: 'file',
              label,
              path: filePath,
            };
          }
        );

        $composerAttachments.set([
          ...$composerAttachments.get(),
          ...newAttachments,
        ]);
      }
    });

    // Keydown toggle handler for active main window
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === 'Space' || e.key === ' ') &&
        (e.shiftKey || e.altKey)
      ) {
        e.preventDefault();
        window.zavorthDesktop?.island?.toggle();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Initial push
    pushState();

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      for (const unsub of unsubs) {
        unsub();
      }
      removeControl();
    };
  }, []);
}
