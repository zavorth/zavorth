// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type {
  Channel,
  ClientId,
  ConversationId,
  MessageId,
  SessionId,
} from '@zavorth/gateway-client-core';
import {
  ConversationServiceError,
  type ConversationServiceSendResult,
} from '../src/core/conversation/ConversationService';
import {
  clearConversationSelection,
  createRoomConversationTarget,
  selectRoomConversation,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
} from '../src/core/conversation/ConversationStore';
import {
  approvalsStore,
  chatMessagesStore,
  gatewayGroupsStore,
} from '../src/core/gateway/GatewayStores';
import { botSessionsStore, sessionsStore } from '../src/core/session/SessionBus';
import type { RealtimeTransportPort } from '../src/core/realtime/RealtimeClient';
import {
  WorkspaceConversationsView,
  type ConversationHostRpcClient,
} from '../src/presentation/zones/conversations/WorkspaceConversationsView';
import { UnifiedComposer } from '../src/presentation/zones/composer/UnifiedComposer';
import { ApprovalCard } from '../src/presentation/zones/conversations/ApprovalCard';
import type { UploadTransportClient } from '../src/core/conversation/DesktopConversationService';

let activeRoot: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  activeRoot = createRoot(container);
  act(() => {
    activeRoot!.render(<I18nProvider locale="en" dictionary={EN_MESSAGES}>{element}</I18nProvider>);
  });
  return container;
}

afterEach(() => {
  vi.useRealTimers();
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount();
    });
    activeRoot = null;
  }
  container?.remove();
  container = null;
  clearConversationSelection();
  gatewayGroupsStore.set([]);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  chatMessagesStore.set([]);
  approvalsStore.set([]);
});

function setTextareaValue(textarea: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function clickButton(root: HTMLElement, text: string): void {
  const btn = Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
  if (!btn) throw new Error(`Button containing "${text}" not found.`);
  act(() => {
    btn.click();
  });
}

function createDecisionRpcClient(
  overrides: Partial<ConversationHostRpcClient> = {},
): ConversationHostRpcClient {
  return {
    createConversation: vi.fn(async (params: {
      readonly id?: string;
      readonly name: string;
      readonly visibility: 'public' | 'private' | 'role_restricted' | 'user_only';
      readonly topic?: string;
      readonly audienceRoleIds?: readonly string[];
    }) => ({
      conversation: {
        id: (params.id ?? 'decision-room') as ConversationId,
        orgId: PERSONAL_ORG_ID,
        backend: 'gateway' as const,
        kind: 'channel' as const,
        name: params.name,
        visibility: params.visibility,
        audienceRoleIds: [],
        memberSessionIds: [],
        createdByUserId: LOCAL_USER_ID,
        createdAt: 1,
        updatedAt: 1,
      },
    })),
    listConversations: vi.fn(async () => ({ conversations: [] })),
    listPins: vi.fn(async () => ({ pins: [] })),
    listFollows: vi.fn(async () => ({ threads: [] })),
    listConversationApprovals: vi.fn(async () => ({ approvals: [] })),
    listDecisions: vi.fn(async () => ({ decisions: [] })),
    listThreadMessages: vi.fn(async () => ({ messages: [] })),
    replyInThread: vi.fn(async () => ({ message: {} })),
    pinConversationMessage: vi.fn(async () => ({})),
    unpinConversationMessage: vi.fn(async () => ({ removed: true })),
    setConversationFollow: vi.fn(async () => ({})),
    decideConversationApproval: vi.fn(async () => ({ approval: {} })),
    reconcileConversationApproval: vi.fn(async () => ({ approval: {} })),
    reconcileConversationSubmission: vi.fn(async () => ({ status: 'definitely_absent' as const })),
    sendRoomMessage: vi.fn(),
    sendMessage: vi.fn(),
    ...overrides,
  };
}

describe('Item 4 — WorkspaceConversationsView authoritative RPCs, realtime subscription, and approval migration', () => {
  it('ensures channels on host, subscribes BrowserWebSocket/RealtimeTransport, hydrates thread.list, rejects without false success, and uses conversation.approval.decide', async () => {
    const groupId = 'grp-auth-1';
    gatewayGroupsStore.set([
      {
        id: groupId,
        title: 'ops-room',
        memberIds: ['agent-ops'],
        routing: 'everyone',
        leaderSessionId: null,
      },
    ]);
    chatMessagesStore.set([
      {
        id: 'msg-root-1',
        role: 'user',
        content: 'Investigate deploy',
        timestamp: 1_000,
      },
    ]);
    const sentFrames: Array<Record<string, unknown>> = [];
    let rtHandlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (h) => {
        rtHandlers = h;
      },
      disconnect: vi.fn(),
      send: (frame) => {
        sentFrames.push(frame);
      },
    };

    const createConversation = vi.fn(async (params) => ({
      conversation: {
        id: (params.id ?? groupId) as ConversationId,
        orgId: PERSONAL_ORG_ID,
        backend: 'gateway' as const,
        kind: 'channel' as const,
        name: params.name,
        visibility: params.visibility,
        audienceRoleIds: [],
        memberSessionIds: ['agent-ops' as SessionId],
        createdByUserId: LOCAL_USER_ID,
        createdAt: 100,
        updatedAt: 100,
      } satisfies Channel,
    }));

    const listThreadMessages = vi.fn(async () => ({
      messages: [
        {
          id: 'reply-hydrated-1',
          authorType: 'agent',
          authorId: 'agent-ops',
          body: 'Hydrated thread reply from host',
          createdAt: 1_100,
        },
      ],
    }));

    let failReply = true;
    const replyInThread = vi.fn(async () => {
      if (failReply) throw new Error('Host rejected thread reply');
      return {
        message: {
          id: 'reply-new-2',
          authorType: 'person',
          authorId: LOCAL_USER_ID,
          body: 'Confirmed by operator',
          createdAt: 1_200,
        },
      };
    });

    const pinConversationMessage = vi.fn(async () => {
      throw new Error('Pin forbidden by policy');
    });

    const setConversationFollow = vi.fn(async () => {
      throw new Error('Follow RPC failed');
    });

    const listConversationApprovals = vi.fn(async () => ({
      approvals: [{
        id: 'apr-host-1',
        orgId: PERSONAL_ORG_ID,
        conversationId: groupId,
        messageId: 'msg-root-1',
        action: 'deploy.prod',
        requestedBy: 'agent-ops',
        requestedTo: LOCAL_USER_ID,
        status: 'pending',
        humanWaiting: true,
        expiresAt: null,
        createdAt: 1_001,
      }],
    }));

    let failApproval = true;
    let returnPendingApproval = false;
    const decideConversationApproval = vi.fn(async ({ approvalId, decision }) => {
      if (failApproval) throw new Error('Approval backend unreachable');
      return {
        approval: {
          id: approvalId,
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          messageId: 'msg-root-1',
          action: 'deploy.prod',
          requestedBy: 'agent-ops',
          requestedTo: LOCAL_USER_ID,
          status: returnPendingApproval ? 'pending' : decision === 'approve' ? 'approved' : 'rejected',
          humanWaiting: returnPendingApproval,
          executionStatus: returnPendingApproval ? 'not_started' : 'failed',
          executionError: 'Executor denied production target',
          expiresAt: null,
          createdAt: 1_001,
          decidedAt: 1_300,
          decidedBy: LOCAL_USER_ID,
          executedAt: null,
        },
      };
    });

    const rpcClient: ConversationHostRpcClient = {
      createConversation,
      listThreadMessages,
      replyInThread,
      pinConversationMessage,
      unpinConversationMessage: vi.fn(async () => ({ removed: true })),
      setConversationFollow,
      listConversationApprovals,
      decideConversationApproval,
      reconcileConversationSubmission: vi.fn(async () => ({ status: 'definitely_absent' as const })),
      sendRoomMessage: vi.fn(),
      sendMessage: vi.fn(),
    };

    const rootEl = mount(
      <WorkspaceConversationsView
        rpcClient={rpcClient}
        realtimeTransport={realtimeTransport}
      />,
    );

    // Open realtime connection.
    act(() => {
      rtHandlers.onOpen();
    });

    // Select channel -> ensures conversation.create + subscribes channel on realtime transport.
    await act(async () => {
      clickButton(rootEl, '# ops-room');
    });

    expect(createConversation).toHaveBeenCalledWith(expect.objectContaining({
      id: groupId,
      name: 'ops-room',
    }));
    expect(sentFrames).toContainEqual({ type: 'subscribe', conversationId: groupId });
    expect(listConversationApprovals).toHaveBeenCalledWith({
      conversationId: groupId,
      surface: 'desktop',
    });
    expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-host-1"]')).toBeTruthy();

    // Pin rejection -> must NOT toggle to Pinned and must show typed localized permission error.
    await act(async () => {
      clickButton(rootEl, 'Pin message');
    });
    expect(pinConversationMessage).toHaveBeenCalledTimes(1);
    expect(rootEl.textContent).toContain('Your current account does not have permission for this step.');
    expect(rootEl.textContent).not.toContain('Pinned');

    // Open thread -> hydrates thread.list reply into ThreadPanel.
    await act(async () => {
      clickButton(rootEl, 'Thread');
    });
    expect(listThreadMessages).toHaveBeenCalledWith({
      conversationId: groupId,
      rootMessageId: 'msg-root-1',
    });
    expect(rootEl.textContent).toContain('Hydrated thread reply from host');

    // Follow rejection -> must NOT toggle to Unfollow thread.
    await act(async () => {
      clickButton(rootEl, 'Follow thread');
    });
    expect(setConversationFollow).toHaveBeenCalledTimes(1);
    expect(rootEl.textContent).toContain('The action could not be completed');
    expect(rootEl.textContent).not.toContain('Follow RPC failed');
    expect(rootEl.textContent).toContain('Follow thread');

    // Thread reply rejection -> keeps draft intact and surfaces safe localized copy inside ThreadPanel.
    const threadPanel = rootEl.querySelector('[data-testid="thread-panel"]')!;
    const threadInput = threadPanel.querySelector('input[type="text"]') as HTMLInputElement;
    setInputValue(threadInput, 'Confirmed by operator');
    await act(async () => {
      const sendReplyBtn = Array.from(threadPanel.querySelectorAll('button')).find((b) => b.textContent === 'Send')!;
      sendReplyBtn.click();
    });
    expect(threadInput.value).toBe('Confirmed by operator');
    expect(threadPanel.querySelector('[data-testid="thread-panel-error"]')?.textContent).toContain('The action could not be completed');
    expect(threadPanel.textContent).not.toContain('Host rejected thread reply');

    // Thread reply succeeds on retry -> appends authoritative reply and clears draft.
    failReply = false;
    await act(async () => {
      const sendReplyBtn = Array.from(threadPanel.querySelectorAll('button')).find((b) => b.textContent === 'Send')!;
      sendReplyBtn.click();
    });
    expect(threadInput.value).toBe('');
    expect(threadPanel.textContent).toContain('Confirmed by operator');

    // Approval rejection -> stays pending and shows safe localized copy without host internals.
    await act(async () => {
      clickButton(rootEl, 'Approve');
    });
    expect(decideConversationApproval).toHaveBeenCalledWith({
      approvalId: 'apr-host-1',
      decision: 'approve',
      idempotencyKey: `approval:${PERSONAL_ORG_ID}:apr-host-1`,
    });
    expect(rootEl.textContent).toContain('The action could not be completed');
    expect(rootEl.textContent).not.toContain('Approval backend unreachable');
    const failedApprovalCard = rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')!;
    expect(failedApprovalCard.textContent).toContain('Pending decision');
    expect(failedApprovalCard.querySelector('[role="alert"]')?.textContent).toContain('The action could not be completed');
    expect(rootEl.querySelectorAll('[role="alert"]')).toHaveLength(1);

    act(() => {
      activeRoot!.render(
        <I18nProvider locale="ar">
          <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />
        </I18nProvider>,
      );
    });
    const arabicApprovalCard = rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')!;
    expect(arabicApprovalCard.querySelector('[role="alert"]')?.textContent)
      .toContain('تعذّر إكمال الإجراء');
    expect(arabicApprovalCard.textContent).not.toContain('The action could not be completed');
    expect(rootEl.querySelectorAll('[role="alert"]')).toHaveLength(1);

    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en" dictionary={EN_MESSAGES}>
          <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />
        </I18nProvider>,
      );
    });

    failApproval = false;
    returnPendingApproval = true;
    await act(async () => {
      clickButton(rootEl, 'Approve');
    });
    expect(rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')?.textContent).toContain('Pending decision');
    expect(rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')?.textContent).not.toContain('Approved');

    // Execution failure -> derives localized copy from canonical state and hides executionError.
    returnPendingApproval = false;
    await act(async () => {
      clickButton(rootEl, 'Approve');
    });
    expect(rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')?.textContent).toContain('Approved — execution failed');
    expect(rootEl.querySelector('[data-testid="approval-card-apr-host-1"]')?.textContent).toContain('Retry');
    expect(rootEl.textContent).not.toContain('Executor denied production target');
  });

  it('keeps Reject on the legacy approval RPC when decision metadata merges into a binary approval', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });

    const questions = [{
      id: 'approval',
      question: 'Approve deployment?',
      isMultiSelect: false,
      options: [
        { id: 'approve', label: 'Approve' },
        { id: 'reject', label: 'Reject' },
      ],
      allowWriteIn: false,
    }];
    const decideConversationApproval = vi.fn(async ({ decision }) => ({
      approval: {
        id: 'apr-binary-merged',
        orgId: PERSONAL_ORG_ID,
        conversationId: groupId,
        action: 'deploy.prod',
        requestedBy: 'agent-release',
        requestedTo: LOCAL_USER_ID,
        status: decision === 'approve' ? 'approved' : 'rejected',
        humanWaiting: false,
        executionStatus: 'not_started',
        expiresAt: null,
        createdAt: 1,
        decidedAt: 2,
      },
    }));
    const answerDecision = vi.fn();
    const rpcClient = createDecisionRpcClient({
      listConversationApprovals: vi.fn(async () => ({
        approvals: [{
          id: 'apr-binary-merged',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          action: 'deploy.prod',
          requestedBy: 'agent-release',
          requestedTo: LOCAL_USER_ID,
          status: 'pending',
          humanWaiting: true,
          expiresAt: null,
          createdAt: 1,
        }],
      })),
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'apr-binary-merged',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'deploy.prod',
          purpose: 'approval',
          requestedBy: 'agent-release',
          state: 'pending',
          revision: 3,
          questions,
          answers: [],
          createdAt: 1,
          updatedAt: 1,
        }],
      })),
      decideConversationApproval,
      answerDecision,
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-binary-merged"]')).toBeTruthy();
    });

    const actions = rootEl.querySelector('[data-testid="approval-native-actions-apr-binary-merged"]')!;
    expect(Array.from(actions.querySelectorAll('button')).map((button) => button.textContent)).toEqual([
      'Approve',
      'Reject',
    ]);
    await act(async () => {
      clickButton(actions as HTMLElement, 'Reject');
    });

    await vi.waitFor(() => expect(decideConversationApproval).toHaveBeenCalledExactlyOnceWith({
      approvalId: 'apr-binary-merged',
      decision: 'reject',
      idempotencyKey: `approval:${PERSONAL_ORG_ID}:apr-binary-merged`,
    }));
    expect(answerDecision).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-status-apr-binary-merged"]')?.textContent)
        .toBe('Rejected');
    });
  });

  it('keeps merged-binary reconciliation on the legacy approval RPC', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });

    const reconcileConversationApproval = vi.fn(async () => ({
      approval: {
        id: 'apr-binary-reconcile',
        orgId: PERSONAL_ORG_ID,
        conversationId: groupId,
        action: 'deploy.prod',
        requestedBy: 'agent-release',
        requestedTo: LOCAL_USER_ID,
        status: 'approved',
        humanWaiting: false,
        executionStatus: 'succeeded',
        expiresAt: null,
        createdAt: 1,
        decidedAt: 2,
      },
    }));
    const reconcileDecision = vi.fn();
    const rpcClient = createDecisionRpcClient({
      listConversationApprovals: vi.fn(async () => ({
        approvals: [{
          id: 'apr-binary-reconcile',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          action: 'deploy.prod',
          requestedBy: 'agent-release',
          requestedTo: LOCAL_USER_ID,
          status: 'approved',
          humanWaiting: false,
          executionStatus: 'unknown',
          expiresAt: null,
          createdAt: 1,
          decidedAt: 2,
        }],
      })),
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'apr-binary-reconcile',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'deploy.prod',
          purpose: 'approval',
          requestedBy: 'agent-release',
          state: 'uncertain',
          revision: 3,
          questions: [{
            id: 'approval',
            question: 'Approve deployment?',
            isMultiSelect: false,
            options: [
              { id: 'approve', label: 'Approve' },
              { id: 'reject', label: 'Reject' },
            ],
            allowWriteIn: false,
          }],
          answers: [{ questionId: 'approval', selectedOptionIds: ['approve'] }],
          createdAt: 1,
          updatedAt: 2,
        }],
      })),
      reconcileConversationApproval,
      reconcileDecision,
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-reconcile-succeeded-apr-binary-reconcile"]')).toBeTruthy();
    });

    await act(async () => {
      clickButton(rootEl, 'Confirm executed');
    });

    expect(reconcileConversationApproval).toHaveBeenCalledExactlyOnceWith({
      approvalId: 'apr-binary-reconcile',
      outcome: 'succeeded',
    });
    expect(reconcileDecision).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-status-apr-binary-reconcile"]')?.textContent)
        .toBe('Approved');
    });
  });

  it('answers and reconciles structured decisions through decision RPCs with authoritative revision and state', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });

    const questions = [{
      id: 'q-rollout',
      question: 'Choose a rollout',
      isMultiSelect: false,
      options: [
        { id: 'canary', label: 'Canary 25%', isRecommended: true },
        { id: 'full', label: 'Full rollout' },
      ],
      allowWriteIn: false,
    }];
    const answerDecision = vi.fn(async () => ({
      decision: {
        id: 'dec-authoritative',
        state: 'uncertain',
        revision: 7,
        answers: [{ questionId: 'q-rollout', selectedOptionIds: ['canary'] }],
      },
    }));
    const reconcileDecision = vi.fn(async () => ({
      decision: {
        id: 'dec-authoritative',
        state: 'completed',
        revision: 7,
      },
    }));
    const rpcClient = createDecisionRpcClient({
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'dec-authoritative',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'Choose a rollout',
          requestedBy: 'agent-release',
          state: 'pending',
          revision: 7,
          questions,
          answers: [],
          createdAt: 1,
          updatedAt: 1,
        }],
      })),
      answerDecision,
      reconcileDecision,
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-card-dec-authoritative"]')).toBeTruthy();
    });

    await act(async () => {
      clickButton(rootEl, 'Canary 25%');
    });
    await act(async () => {
      clickButton(rootEl, 'Confirm');
    });
    await vi.waitFor(() => expect(answerDecision).toHaveBeenCalledExactlyOnceWith({
      decisionId: 'dec-authoritative',
      revision: 7,
      answers: [{ questionId: 'q-rollout', selectedOptionIds: ['canary'] }],
      deny: false,
    }));
    expect(rpcClient.decideConversationApproval).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-reconcile-succeeded-dec-authoritative"]')).toBeTruthy();
    });
    expect(rootEl.querySelector('[data-testid="approval-status-dec-authoritative"]')?.textContent)
      .toBe('Execution outcome unconfirmed');
    expect(rootEl.querySelector('[data-testid="approval-status-dec-authoritative"]')?.textContent)
      .not.toBe('Approved');
    expect(rootEl.querySelector('[data-testid="approval-card-dec-authoritative"]')?.textContent)
      .toContain('Canary 25%');

    await act(async () => {
      (rootEl.querySelector(
        '[data-testid="approval-reconcile-succeeded-dec-authoritative"]',
      ) as HTMLButtonElement).click();
    });
    expect(reconcileDecision).toHaveBeenCalledExactlyOnceWith({
      decisionId: 'dec-authoritative',
      outcome: 'completed',
      evidence: 'Operator confirmed execution from the Zavorth Desktop decision card.',
    });
    expect(rpcClient.reconcileConversationApproval).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-reconcile-succeeded-dec-authoritative"]')).toBeNull();
    });
    expect(rootEl.querySelector('[data-testid="approval-status-dec-authoritative"]')?.textContent)
      .toBe('Done');
    expect(rootEl.querySelector('[data-testid="approval-card-dec-authoritative"]')?.textContent)
      .toContain('Canary 25%');
  });

  it('loads structured decisions through the raw RPC fallback when the typed wrapper is unavailable', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });

    const call = vi.fn();
    call.mockImplementation(async (method: string) => {
      if (method !== 'decision.list') throw new Error(`Unexpected RPC: ${method}`);
      return {
        decisions: [{
          id: 'dec-raw-fallback',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'Choose a rollout',
          purpose: 'rollout',
          requestedBy: 'agent-release',
          state: 'pending',
          revision: 3,
          questions: [{
            id: 'rollout',
            question: 'Choose a rollout',
            isMultiSelect: false,
            options: [{ id: 'canary', label: 'Canary' }],
            allowWriteIn: false,
          }],
          answers: [],
          createdAt: 1,
          updatedAt: 1,
        }],
      };
    });
    const rpcClient = createDecisionRpcClient({ call });
    delete rpcClient.listDecisions;

    const rootEl = mount(<WorkspaceConversationsView rpcClient={rpcClient} />);

    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-card-dec-raw-fallback"]')).toBeTruthy();
    });
    expect(call).toHaveBeenCalledExactlyOnceWith('decision.list', { conversationId: groupId });
  });

  it('uses decision-specific copy for a stale answer revision without exposing host details', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });

    const answerDecision = vi.fn(async () => {
      throw new Error('Decision revision conflict at C:\\private\\decisions.db: expected 8, received 7');
    });
    const rpcClient = createDecisionRpcClient({
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'dec-stale',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'Choose a rollout',
          purpose: 'rollout',
          requestedBy: 'agent-release',
          state: 'pending',
          revision: 7,
          questions: [{
            id: 'rollout',
            question: 'Choose a rollout',
            isMultiSelect: false,
            options: [{ id: 'canary', label: 'Canary' }],
            allowWriteIn: false,
          }],
          answers: [],
          createdAt: 1,
          updatedAt: 1,
        }],
      })),
      answerDecision,
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });
    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-card-dec-stale"]')).toBeTruthy();
    });

    await act(async () => {
      clickButton(rootEl, 'Canary');
    });
    await act(async () => {
      clickButton(rootEl, 'Confirm');
    });

    await vi.waitFor(() => {
      expect(rootEl.textContent).toContain(
        'This decision changed since you opened it. Review the updated decision and answer again.',
      );
    });
    expect(answerDecision).toHaveBeenCalledExactlyOnceWith({
      decisionId: 'dec-stale',
      revision: 7,
      answers: [{ questionId: 'rollout', selectedOptionIds: ['canary'] }],
      deny: false,
    });
    expect(rootEl.textContent).not.toContain('C:\\private\\decisions.db');
    expect(rootEl.textContent).not.toContain('expected 8, received 7');
    expect(rootEl.querySelector('[data-testid="approval-status-dec-stale"]')?.textContent)
      .toBe('Pending decision');
  });

  it('announces an answered structured decision without claiming it was approved', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });
    const rpcClient = createDecisionRpcClient({
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'dec-answered',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'Choose a rollout',
          purpose: 'rollout',
          requestedBy: 'agent-release',
          state: 'answered',
          revision: 2,
          questions: [{
            id: 'rollout',
            question: 'Choose a rollout',
            isMultiSelect: false,
            options: [{ id: 'canary', label: 'Canary' }],
            allowWriteIn: false,
          }],
          answers: [{ questionId: 'rollout', selectedOptionIds: ['canary'] }],
          createdAt: 1,
          updatedAt: 2,
        }],
      })),
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });

    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-status-dec-answered"]')?.textContent)
        .toBe('Answered');
    });
    expect(rootEl.querySelector('[data-testid="approval-card-dec-answered"]')?.textContent)
      .not.toContain('Approved');
  });

  it('uses non-approval wording for a failed structured execution and hides host errors', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });
    const rpcClient = createDecisionRpcClient({
      listDecisions: vi.fn(async () => ({
        decisions: [{
          id: 'dec-failed',
          orgId: PERSONAL_ORG_ID,
          conversationId: groupId,
          title: 'Choose a rollout',
          purpose: 'rollout',
          requestedBy: 'agent-release',
          state: 'failed',
          revision: 2,
          questions: [{
            id: 'rollout',
            question: 'Choose a rollout',
            isMultiSelect: false,
            options: [{ id: 'canary', label: 'Canary' }],
            allowWriteIn: false,
          }],
          answers: [{ questionId: 'rollout', selectedOptionIds: ['canary'] }],
          executionError: 'Executor failed at C:\\private\\rollout.ts',
          createdAt: 1,
          updatedAt: 2,
        }],
      })),
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });

    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-status-dec-failed"]')?.textContent)
        .toBe('Execution failed');
    });
    const card = rootEl.querySelector('[data-testid="approval-card-dec-failed"]')!;
    expect(card.textContent).not.toContain('Approved');
    expect(card.textContent).not.toContain('Executor failed');
    expect(card.textContent).not.toContain('C:\\private\\rollout.ts');
    expect(Array.from(card.querySelectorAll('button')).some((button) => button.textContent === 'Retry')).toBe(false);
  });

  it('disables structured answers instead of exposing binary actions when the answer callback is unavailable', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const rootEl = mount(
      <ApprovalCard
        approval={{
          id: 'dec-unavailable',
          orgId: PERSONAL_ORG_ID,
          conversationId: 'decision-room' as ConversationId,
          messageId: 'msg-unavailable' as MessageId,
          action: 'Choose a rollout',
          purpose: 'rollout',
          source: 'decision',
          decisionState: 'pending',
          revision: 2,
          questions: [{
            id: 'rollout',
            question: 'Choose a rollout',
            isMultiSelect: false,
            options: [{ id: 'canary', label: 'Canary' }],
            allowWriteIn: true,
          }],
          requestedBy: 'agent-release',
          requestedTo: LOCAL_USER_ID,
          status: 'pending',
          humanWaiting: true,
          expiresAt: null,
          createdAt: 1,
          decidedAt: null,
          decidedBy: null,
        }}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );

    const card = rootEl.querySelector('[data-testid="approval-card-dec-unavailable"]')!;
    expect(card.textContent).toContain(
      'Structured answers are unavailable in this surface. Open the decision in Conversations to respond.',
    );
    expect(Array.from(card.querySelectorAll('button')).some((button) => button.textContent === 'Approve')).toBe(false);
    expect(Array.from(card.querySelectorAll('button')).some((button) => button.textContent === 'Confirm')).toBe(false);
    expect(Array.from(card.querySelectorAll('button[aria-pressed]')).every(
      (button) => (button as HTMLButtonElement).disabled,
    )).toBe(true);
    expect(onApprove).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('keeps binary approvals usable and reports a safe error when decision listing fails', async () => {
    const groupId = 'decision-room';
    gatewayGroupsStore.set([{
      id: groupId,
      title: 'decision-room',
      memberIds: [],
      routing: 'everyone',
      leaderSessionId: null,
    }]);
    selectRoomConversation({ id: groupId as ConversationId, memberSessionIds: [] });
    const rpcClient = createDecisionRpcClient({
      listConversationApprovals: vi.fn(async () => ({
        approvals: [{
          id: 'apr-still-usable',
          action: 'deploy.prod',
          requestedBy: 'agent-release',
          requestedTo: LOCAL_USER_ID,
          status: 'pending',
          humanWaiting: true,
          expiresAt: null,
          createdAt: 1,
        }],
      })),
      listDecisions: vi.fn(async () => {
        throw new Error('decision.list failed at C:\\private\\decisions.db');
      }),
    });
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const realtimeTransport: RealtimeTransportPort = {
      connect: (nextHandlers) => {
        handlers = nextHandlers;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const rootEl = mount(
      <WorkspaceConversationsView rpcClient={rpcClient} realtimeTransport={realtimeTransport} />,
    );
    await act(async () => {
      handlers.onOpen();
    });

    await vi.waitFor(() => {
      expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-still-usable"]')).toBeTruthy();
    });
    expect(rootEl.textContent).toContain('The action could not be completed');
    expect(rootEl.textContent).not.toContain('decision.list failed');
    expect(rootEl.textContent).not.toContain('C:\\private\\decisions.db');
  });

  it('WorkspaceConversationsView runs persisted backoff scheduler without unmounting and stops timers on unmount', async () => {
    const { OutboxRecoveryService } = await import('../src/core/conversation/OutboxRecoveryService');
    const { GatewayOutboxReconciliationAdapter } = await import('../src/core/conversation/GatewayOutboxReconciliation');

    const key = {
      orgId: PERSONAL_ORG_ID,
      userId: LOCAL_USER_ID,
      clientId: 'cid-ws-sched' as ClientId,
    };
    let state: 'needs_reconciliation' | 'completed' = 'needs_reconciliation';
    let attemptCount = 1;
    let nextAttemptAt = Date.now() + 40;
    let calls = 0;

    const recovery = new OutboxRecoveryService({
      persistence: {
        listRecoverableSubmissions: async (_orgId, now) => state === 'needs_reconciliation' && nextAttemptAt <= now
          ? [{
              key,
              fingerprint: 'fp',
              state: 'needs_reconciliation',
              attemptCount,
              nextAttemptAt,
              leaseOwner: null,
              leaseExpiresAt: null,
              resultJson: null,
              error: 'temp',
              payloadJson: JSON.stringify({
                target: { id: 's-1', orgId: PERSONAL_ORG_ID, backend: 'gateway', kind: 'direct', sessionId: 's-1' },
                route: { kind: 'explicit_direct', sessionId: 's-1' },
                message: 'hello',
                rawMessage: 'hello',
                clientId: key.clientId,
              }),
              createdAt: 1,
              updatedAt: 1,
            }]
          : [],
        claimOutboxSubmission: async ({ now }) => {
          if (state !== 'needs_reconciliation' || nextAttemptAt > now) return null;
          attemptCount += 1;
          return {
            key,
            fingerprint: 'fp',
            state: 'dispatching',
            attemptCount,
            nextAttemptAt,
            leaseOwner: 'w',
            leaseExpiresAt: now + 30_000,
            resultJson: null,
            error: 'temp',
            payloadJson: JSON.stringify({
              target: { id: 's-1', orgId: PERSONAL_ORG_ID, backend: 'gateway', kind: 'direct', sessionId: 's-1' },
              route: { kind: 'explicit_direct', sessionId: 's-1' },
              message: 'hello',
              rawMessage: 'hello',
              clientId: key.clientId,
            }),
            createdAt: 1,
            updatedAt: 1,
          };
        },
        markSubmissionNeedsReconciliation: async ({ nextAttemptAt: next }) => {
          state = 'needs_reconciliation';
          nextAttemptAt = next;
        },
        completeSubmission: async () => {
          state = 'completed';
        },
      },
      reconciliation: new GatewayOutboxReconciliationAdapter({
        getClient: () => ({
          reconcileConversationSubmission: async () => {
            calls += 1;
            return {
              status: 'found_completed' as const,
              result: { ok: true, sessionId: 's-1', messageId: 'm-ws-ok', status: 'accepted' },
            };
          },
          sendMessage: vi.fn(),
          sendRoomMessage: vi.fn(),
        }),
      }),
      workerId: 'ws-sched',
    });

    const rpcClient: ConversationHostRpcClient = {
      listThreadMessages: vi.fn(async () => ({ messages: [] })),
      replyInThread: vi.fn(async () => ({ message: {} })),
      pinConversationMessage: vi.fn(async () => ({ pin: {} })),
      unpinConversationMessage: vi.fn(async () => ({ removed: true })),
      setConversationFollow: vi.fn(async () => ({})),
      decideConversationApproval: vi.fn(async () => ({ approval: {} })),
      reconcileConversationSubmission: vi.fn(async () => ({ status: 'definitely_absent' as const })),
      sendRoomMessage: vi.fn(),
      sendMessage: vi.fn(),
    };

    mount(
      <WorkspaceConversationsView
        rpcClient={rpcClient}
        realtimeTransport={{ connect: () => {}, disconnect: () => {}, send: () => {} }}
        outboxRecovery={recovery}
      />,
    );

    // Initially before nextAttemptAt, no reconcile call has happened yet.
    expect(calls).toBe(0);

    // Without unmounting/reloading Workspace, persisted nextAttemptAt fires and completes!
    await vi.waitFor(() => {
      expect(calls).toBe(1);
      expect(state).toBe('completed');
    }, { timeout: 3_000 });

    // Unmount cleans up timers cleanly.
    act(() => {
      activeRoot!.unmount();
      activeRoot = null;
    });
  });
});

describe('Item 5 — UnifiedComposer immutable retry snapshots & real upload transport', () => {
  it('freezes pending submission snapshot across Retry, Enter, and Send, and creates a new clientId after edits', async () => {
    const target = createRoomConversationTarget({ id: 'room-immutable', memberSessionIds: ['s1'] });
    const seen: Array<{ clientId?: string; message: string }> = [];
    let shouldFail = true;

    const send = vi.fn(async (input) => {
      seen.push({ clientId: input.clientId, message: input.message });
      if (shouldFail) {
        throw new ConversationServiceError('idempotency_unresolved', 'Temporary glitch');
      }
      return {
        receiptVersion: 1,
        conversation: target,
        conversationId: target.id,
        clientId: input.clientId!,
        backend: 'gateway',
        kind: 'channel',
        status: 'accepted',
        raw: {
          groupId: target.groupId,
          policy: 'everyone',
          reason: 'ok',
          recipients: ['s1' as SessionId],
          assignments: [{ sessionId: 's1' as SessionId, ok: true }],
        },
        mentionDeliveries: [],
      } satisfies ConversationServiceSendResult;
    });

    const rootEl = mount(<UnifiedComposer service={{ send }} target={target} />);
    const textarea = rootEl.querySelector('textarea')!;
    setTextareaValue(textarea, 'Initial payload');

    // 1. First Send fails -> freezes snapshot with clientId C1.
    await act(async () => {
      clickButton(rootEl, 'Send');
    });
    expect(seen).toHaveLength(1);
    const firstClientId = seen[0]!.clientId!;
    expect(firstClientId).toBeTruthy();

    // 2. Pressing Enter reuses exact same frozen clientId C1.
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ clientId: firstClientId, message: 'Initial payload' });

    // 3. Clicking Send reuses exact same frozen clientId C1.
    await act(async () => {
      clickButton(rootEl, 'Send');
    });
    expect(seen).toHaveLength(3);
    expect(seen[2]).toEqual({ clientId: firstClientId, message: 'Initial payload' });

    // 4. Clicking Retry send reuses exact same frozen clientId C1.
    await act(async () => {
      clickButton(rootEl, 'Retry send');
    });
    expect(seen).toHaveLength(4);
    expect(seen[3]).toEqual({ clientId: firstClientId, message: 'Initial payload' });

    // 5. Editing text creates a NEW intent with a NEW clientId!
    shouldFail = false;
    setTextareaValue(textarea, 'Edited payload');
    await act(async () => {
      clickButton(rootEl, 'Send');
    });
    expect(seen).toHaveLength(5);
    expect(seen[4]!.message).toBe('Edited payload');
    expect(seen[4]!.clientId).not.toBe(firstClientId);
  });

  it('streams non-inline binary attachments over upload.start/upload.chunk/upload.complete and binds durable uploadReceipt without re-uploading on retry', async () => {
    const target = createRoomConversationTarget({ id: 'room-upload', memberSessionIds: ['s1'] });
    const startUpload = vi.fn(async () => ({
      uploadId: 'upl-123',
      maxChunkBytes: 4,
      uploadedBytes: 0,
      status: 'uploading',
    }));
    const sendUploadChunk = vi.fn(async ({ uploadId, chunkBase64 }) => ({
      uploadId,
      uploadedBytes: chunkBase64.length,
      status: 'uploading',
    }));
    const completeUpload = vi.fn(async ({ uploadId }) => ({
      ok: true,
      uploadId,
      filePath: '/tmp/uploads/upl-123-diagram.png',
      byteSize: 10,
      sha256: 'deadbeef01234567',
      mimeType: 'image/png',
    }));
    const cancelUpload = vi.fn(async () => ({ ok: true, uploadId: 'upl-123', status: 'cancelled' }));
    const uploadClient: UploadTransportClient = {
      startUpload,
      sendUploadChunk,
      completeUpload,
      cancelUpload,
    };

    let failFirstSend = true;
    const sentPayloads: Array<{ attachments?: readonly unknown[]; clientId?: ClientId }> = [];
    const send = vi.fn(async (input) => {
      sentPayloads.push({ attachments: input.attachments, clientId: input.clientId });
      if (failFirstSend) {
        throw new ConversationServiceError('idempotency_unresolved', 'Retry needed after upload');
      }
      return {
        receiptVersion: 1,
        conversation: target,
        conversationId: target.id,
        clientId: input.clientId!,
        backend: 'gateway',
        kind: 'channel',
        status: 'accepted',
        raw: {
          groupId: target.groupId,
          policy: 'everyone',
          reason: 'ok',
          recipients: ['s1' as SessionId],
          assignments: [{ sessionId: 's1' as SessionId, ok: true }],
        },
        mentionDeliveries: [],
        attachments: input.attachments,
      } satisfies ConversationServiceSendResult;
    });

    const rootEl = mount(
      <UnifiedComposer
        service={{ send }}
        target={target}
        uploadClient={uploadClient}
      />,
    );

    const fileInput = rootEl.querySelector('input[type="file"]') as HTMLInputElement;
    const binaryBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const binFile = new File([binaryBytes], 'diagram.png', { type: 'image/png' });
    Object.defineProperty(binFile, 'arrayBuffer', { value: async () => binaryBytes.buffer });
    Object.defineProperty(fileInput, 'files', { value: [binFile], configurable: true });

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // First send uploads in 3 chunks (4 + 4 + 2 bytes), binds uploadReceipt, then service.send fails.
    await act(async () => {
      clickButton(rootEl, 'Send');
    });

    expect(startUpload).toHaveBeenCalledTimes(1);
    expect(sendUploadChunk).toHaveBeenCalledTimes(3);
    expect(completeUpload).toHaveBeenCalledWith({ uploadId: 'upl-123' });
    expect(sentPayloads[0]?.attachments).toEqual([
      {
        name: 'diagram.png',
        mimeType: 'image/png',
        size: 10,
        uploadReceipt: {
          uploadId: 'upl-123',
          filePath: '/tmp/uploads/upl-123-diagram.png',
          byteSize: 10,
          sha256: 'deadbeef01234567',
          mimeType: 'image/png',
        },
      },
    ]);

    // Retry reuses both clientId AND cached uploadReceipt without re-uploading!
    failFirstSend = false;
    await act(async () => {
      clickButton(rootEl, 'Retry send');
    });

    expect(startUpload).toHaveBeenCalledTimes(1);
    expect(sendUploadChunk).toHaveBeenCalledTimes(3);
    expect(sentPayloads[1]?.clientId).toBe(sentPayloads[0]?.clientId);
    expect(sentPayloads[1]?.attachments).toEqual(sentPayloads[0]?.attachments);
  });
});
