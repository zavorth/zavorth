import { computed } from 'nanostores';
import { useEffect, useRef } from 'react';
import { $gateway } from '@/store/gateway';
import {
  $activeSessionId,
  $awaitingResponse,
  $busy,
  $currentUsage,
  $messages,
} from '@/store/session';
import { $sessionStates } from '@/store/session-states';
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
import { chatMessageText } from '@/lib/chat-messages';
import { getToolDiff } from '@/store/tool-diffs';
import {
  buildIslandStatePayload,
  dispatchIslandChatQuery,
  islandPlanUsageSourceFromUsage,
  type IslandPayloadInput,
} from '@/store/island-projection';
import type { IslandControl } from '@/store/island-types';

/**
 * The active session's transcript with the primary view's authority rules
 * (session-view.tsx `primaryField`): the per-runtime slice once it exists,
 * the global draft atom while the session is still a fresh draft. A computed,
 * not a raw `$sessionStates` subscription, so background sessions churning
 * their own slices never re-push island state — only a change to the active
 * slice's messages array (streaming flushes, settled turns, error surfaces)
 * fires a push.
 */
const $activeMessages = computed(
  [$activeSessionId, $sessionStates, $messages],
  (activeId, states, draft) => {
    const state = activeId ? states[activeId] : undefined;
    return state ? state.messages : draft;
  }
);

/**
 * The active session's model, as the gateway reports it (session.info
 * `payload.model`, mirrored per-runtime in `ClientSessionState.model`).
 * A computed twin of `$activeMessages`' state read: a model-only patch
 * republishes `$sessionStates` without changing the messages reference,
 * so this dedicated atom is what turns that patch into an island push.
 * Undefined when the active session has no state or no model — never a
 * fallback to the composer's selection, which is intent, not server truth.
 */
const $activeSessionModel = computed(
  [$activeSessionId, $sessionStates],
  (activeId, states) => {
    const model = activeId ? states[activeId]?.model : undefined;
    return typeof model === 'string' && model ? model : undefined;
  }
);

/** Stage island-dropped files as composer attachments (shared by the
 * file-drop control and chat queries carrying a file context). */
function islandFileAttachments(
  filePaths: readonly string[]
): ComposerAttachment[] {
  return filePaths.map((filePath) => {
    const label = filePath.split(/[/\\]/).pop() || filePath;
    return {
      id: `island-file:${filePath}:${Date.now()}`,
      occurrenceId: createComposerAttachmentOccurrenceId(),
      kind: 'file',
      label,
      path: filePath,
    };
  });
}

function attachIslandFiles(filePaths: readonly string[]): void {
  $composerAttachments.set([
    ...$composerAttachments.get(),
    ...islandFileAttachments(filePaths),
  ]);
}

/** Gather the main-window store state one island push is projected from. */
function readBridgeInput(): IslandPayloadInput {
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

  return {
    activeSessionId,
    activeModel: $activeSessionModel.get(),
    isBusy: $busy.get(),
    isAwaiting: $awaitingResponse.get(),
    activeSubagentsCount: activeCount,
    subagents: subagentList,
    activeApproval: $approvalRequest.get(),
    messages: $activeMessages.get(),
    messageText: chatMessageText,
    toolDiff: getToolDiff,
    // Server-truth usage of the ACTIVE session — `$currentUsage` mirrors
    // the same gateway `message.complete` `payload.usage` that stamps the
    // per-session cached state, so the island counts no new tokens of its
    // own. Same injection seam as messageText/toolDiff above.
    planUsageSource: islandPlanUsageSourceFromUsage($currentUsage.get()),
  };
}

export interface IslandBridgeParams {
  /**
   * The main composer's submit path (`usePromptActions().submitText`) —
   * island prompts ride the exact same send machinery, not a
   * reimplementation. The submit machinery itself handles sanitizing,
   * slash routing, session creation, and optimistic state.
   */
  submitText: (text: string) => Promise<unknown> | unknown;
}

export function useIslandBridge({ submitText }: IslandBridgeParams): void {
  // Ref, not an effect dependency: re-registering the island control channel
  // on callback identity churn can drop an in-flight control message (same
  // pattern use-quick-entry-bridge guards).
  const submitTextRef = useRef(submitText);
  submitTextRef.current = submitText;

  useEffect(() => {
    const island = window.zavorthDesktop?.island;
    if (!island) return;

    const pushState = () => {
      island.pushState(buildIslandStatePayload(readBridgeInput()));
    };

    // Subscriptions to live reactive stores. `$currentUsage` covers usage
    // updates that arrive WITHOUT a transcript flush — session.info
    // refreshes and resume re-seeds restamp usage while $busy/$messages
    // sit still, so without this the island would keep a stale token
    // count. Usage changes are per-turn, not per-frame, so the natural
    // per-notification coalescing is enough (the push is cheap); no
    // polling. Cleanup rides the same unsubs loop below.
    const unsubs = [
      $activeSessionId.subscribe(pushState),
      $busy.subscribe(pushState),
      $awaitingResponse.subscribe(pushState),
      $activeMessages.subscribe(pushState),
      $activeSessionModel.subscribe(pushState),
      $currentUsage.subscribe(pushState),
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

      if (control.type === 'chat-query') {
        dispatchIslandChatQuery(control, {
          submitText: (text) => submitTextRef.current(text),
          attachFilePaths: attachIslandFiles,
        });
        return;
      }

      if (control.type === 'file-drop') {
        if (!control.filePaths || control.filePaths.length === 0) return;

        attachIslandFiles(control.filePaths);
        return;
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
