// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, type ZavorthLocale } from '@zavorth/ui';
import type {
  Channel,
  ConversationId,
  ConversationMember,
  GroupId,
  Message,
  MessageId,
  OrgId,
  PresenceStatus,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import {
  ConversationServiceError,
  type ConversationServiceSendResult,
} from '../src/core/conversation/ConversationService';
import { clearConversationSelection, selectRoomConversation } from '../src/core/conversation/ConversationStore';
import {
  approvalsStore,
  botsStore,
  gatewayGroupsStore,
} from '../src/core/gateway/GatewayStores';
import type { OutboxRecoveryService } from '../src/core/conversation/OutboxRecoveryService';
import type { ConversationApprovalItem } from '../src/core/approval/ConversationApprovalContract';
import type { RealtimeTransportPort } from '../src/core/realtime/RealtimeClient';
import { ApprovalCard } from '../src/presentation/zones/conversations/ApprovalCard';
import { ActiveConversation } from '../src/presentation/zones/conversations/ActiveConversation';
import { ConversationsShell } from '../src/presentation/zones/conversations/ConversationsShell';
import { WorkspaceConversationsView } from '../src/presentation/zones/conversations/WorkspaceConversationsView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let activeRoot: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(element: React.ReactElement, locale: ZavorthLocale = 'en'): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  activeRoot = createRoot(container);
  act(() => {
    activeRoot!.render(<I18nProvider locale={locale}>{element}</I18nProvider>);
  });
  return container;
}

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount();
    });
    activeRoot = null;
  }
  container?.remove();
  container = null;
  clearConversationSelection();
  approvalsStore.set([]);
  botsStore.set([]);
  gatewayGroupsStore.set([]);
});

const orgId = 'org-team' as OrgId;

function makeChannel(id: string, kind: 'channel' | 'dm', name: string): Channel {
  return {
    id: id as ConversationId,
    orgId,
    backend: 'gateway',
    kind,
    name,
    visibility: kind === 'dm' ? 'private' : 'public',
    audienceRoleIds: [],
    memberSessionIds: kind === 'dm' ? [id as SessionId] : [],
    ...(kind === 'dm' ? { sessionId: id as SessionId } : {}),
    createdByUserId: 'alice' as UserId,
    createdAt: 1,
    updatedAt: 1,
  };
}

function clickButtonByText(root: HTMLElement, text: string): void {
  const buttons = Array.from(root.querySelectorAll('button'));
  const target = buttons.find((b) => b.textContent?.includes(text));
  if (!target) throw new Error(`Button containing "${text}" not found.`);
  act(() => {
    target.click();
  });
}

describe('Phases 6-10 — ConversationsShell, UnifiedComposer, Realtime UI, Threads, and Approvals', () => {
  it.each(['Bash', 'applypatch', 'shell.exec: deploy'])(
    'uses the localized approval title for the internal action identifier %s',
    (action) => {
      const approval: ConversationApprovalItem = {
        id: 'apr-internal-action',
        orgId,
        conversationId: 'chan-internal-action' as ConversationId,
        messageId: 'm-internal-action' as MessageId,
        action,
        requestedBy: 'agent-ops',
        requestedTo: 'alice' as UserId,
        status: 'pending',
        humanWaiting: true,
        expiresAt: null,
        createdAt: 1,
        decidedAt: null,
        decidedBy: null,
      };

      const rootEl = mount(
        <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />,
      );

      expect(rootEl.querySelector('h4')?.textContent).toBe('Approval required');
      expect(rootEl.querySelector('section')?.getAttribute('aria-label')).toBe('Approval required');
      expect(rootEl.textContent).not.toContain(action);
    },
  );

  it('keeps structured uncertain status concise without approval wording or duplicate guidance', () => {
    const approval: ConversationApprovalItem = {
      id: 'apr-structured-uncertain',
      orgId,
      conversationId: 'chan-structured-uncertain' as ConversationId,
      messageId: 'm-structured-uncertain' as MessageId,
      action: 'rollout.execute',
      purpose: 'rollout',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'approved',
      humanWaiting: false,
      expiresAt: null,
      createdAt: 1,
      decidedAt: 2,
      decidedBy: 'alice' as UserId,
      executionStatus: 'unknown',
      questions: [{
        id: 'rollout',
        question: 'Choose a rollout',
        isMultiSelect: false,
        options: [
          { id: 'canary', label: 'Canary' },
          { id: 'full', label: 'Full' },
        ],
        allowWriteIn: false,
      }],
    };

    const rootEl = mount(
      <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />,
    );

    expect(rootEl.querySelector('[data-testid="approval-status-apr-structured-uncertain"]')?.textContent)
      .toBe('Execution outcome unconfirmed');
    expect(rootEl.querySelector('[data-testid="approval-execution-warning-apr-structured-uncertain"]'))
      .toBeNull();
    expect(rootEl.textContent).not.toContain('Approved');
  });

  it('shows a card action error globally when its approval is no longer rendered', () => {
    const channel = makeChannel('chan-error-fallback', 'channel', 'error-fallback');
    const rootEl = mount(
      <ActiveConversation
        channel={channel}
        target={{
          id: channel.id,
          orgId,
          backend: 'gateway',
          kind: 'channel',
          groupId: 'group-error-fallback' as GroupId,
          memberSessionIds: [],
        }}
        messages={[]}
        approvals={[]}
        service={{ send: vi.fn() }}
        error="The action could not be completed"
        errorApprovalId="apr-removed"
      />,
    );

    const alerts = rootEl.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.textContent).toContain('The action could not be completed');
  });

  it('masks secret tokens in conversation transcript messages', () => {
    const channel = makeChannel('chan-secret-transcript', 'channel', 'secret-transcript');
    const secret = 'sk-1234567890abcdef';
    const message: Message = {
      id: 'message-secret' as MessageId,
      orgId,
      channelId: channel.id,
      author: { type: 'person', id: 'alice' },
      role: 'user',
      body: `Use ${secret} for this request`,
      createdAt: 1,
      updatedAt: 1,
    };
    const rootEl = mount(
      <ActiveConversation
        channel={channel}
        target={{
          id: channel.id,
          orgId,
          backend: 'gateway',
          kind: 'channel',
          groupId: 'group-secret-transcript' as GroupId,
          memberSessionIds: [],
        }}
        messages={[message]}
        service={{ send: vi.fn() }}
      />,
    );

    expect(rootEl.textContent).toContain('Use');
    expect(rootEl.textContent).toContain('for this request');
    expect(rootEl.textContent).not.toContain(secret);
    expect(rootEl.querySelector('[data-testid="secret-text-masked"]')).not.toBeNull();
  });

  it('rejects a foreign surface projection without hiding the safe localized binary actions', () => {
    const approval: ConversationApprovalItem = {
      id: 'apr-text-projection',
      orgId,
      conversationId: 'chan-text-projection' as ConversationId,
      messageId: 'm-text-projection' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'pending',
      humanWaiting: true,
      expiresAt: null,
      createdAt: 1,
      decidedAt: null,
      decidedBy: null,
      surfaceProjection: {
        profileId: 'plain',
        usedNativeButtons: false,
        text: 'Use /decide apr-text-projection approval approve',
      },
    };

    const rootEl = mount(
      <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />,
    );

    expect(rootEl.textContent).not.toContain('/decide');
    expect(rootEl.querySelector('[data-testid="approval-text-fallback-apr-text-projection"]')).toBeNull();
    expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-text-projection"]')).toBeTruthy();
    expect(rootEl.querySelector('[data-testid="approval-projection-degraded-apr-text-projection"]')?.textContent)
      .toContain('You can still approve or reject');
    expect(rootEl.querySelector('h4')?.textContent).toBe('Approval required');
    expect(rootEl.querySelector('section')?.getAttribute('aria-label')).toBe('Approval required');
    expect(rootEl.textContent).not.toContain('deploy.prod');
  });

  it('keeps execution copy localized and does not expose host state labels or raw execution errors', () => {
    const approval: ConversationApprovalItem = {
      id: 'apr-safe-error',
      orgId,
      conversationId: 'chan-safe-error' as ConversationId,
      messageId: 'm-safe-error' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'approved',
      humanWaiting: false,
      expiresAt: null,
      createdAt: 1,
      decidedAt: 2,
      decidedBy: 'alice' as UserId,
      executionStatus: 'failed',
      executionError: 'ETIMEDOUT C:\\private\\deploy.log',
      stateLabel: 'Completed',
    };

    const rootEl = mount(
      <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />,
    );

    expect(rootEl.querySelector('[data-testid="approval-status-apr-safe-error"]')?.textContent)
      .toBe('Execution failed');
    expect(rootEl.querySelector('[data-testid="approval-execution-warning-apr-safe-error"]')?.textContent)
      .toBe('Approved — execution failed');
    expect(rootEl.textContent).not.toContain('Completed');
    expect(rootEl.textContent).not.toContain('ETIMEDOUT');
    expect(rootEl.textContent).not.toContain('C:\\private\\deploy.log');
  });

  it('follows the provider locale and text direction instead of navigator.language', () => {
    const approval: ConversationApprovalItem = {
      id: 'apr-localized',
      orgId,
      conversationId: 'chan-localized' as ConversationId,
      messageId: 'm-localized' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'pending',
      humanWaiting: true,
      expiresAt: null,
      createdAt: 1,
      decidedAt: null,
      decidedBy: null,
    };

    const rootEl = mount(
      <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />,
      'pt',
    );
    expect(rootEl.textContent).toContain('Decisão pendente');
    expect(rootEl.textContent).toContain('Aprovar');
    expect(rootEl.textContent).toContain('Rejeitar');

    act(() => {
      activeRoot!.render(
        <I18nProvider locale="ar">
          <ApprovalCard approval={approval} onApprove={vi.fn()} onReject={vi.fn()} />
        </I18nProvider>,
      );
    });

    const card = rootEl.querySelector('[data-testid="approval-card-apr-localized"]');
    expect(card?.textContent).toContain('قرار معلق');
    expect(card?.getAttribute('dir')).toBe('rtl');
    expect(Array.from(card?.querySelectorAll('button') ?? []).map((button) => button.textContent?.trim()))
      .toEqual(['موافقة', 'رفض']);
    const requesterArrow = Array.from(card?.querySelectorAll('span') ?? [])
      .find((span) => span.textContent === '→');
    expect(requesterArrow?.classList.contains('rtl:rotate-180')).toBe(true);
  });

  it('announces the decided state and moves focus to it when the decision actions leave the DOM', () => {
    const pending: ConversationApprovalItem = {
      id: 'apr-focus',
      orgId,
      conversationId: 'chan-focus' as ConversationId,
      messageId: 'm-focus' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'pending',
      humanWaiting: true,
      expiresAt: null,
      createdAt: 1,
      decidedAt: null,
      decidedBy: null,
    };
    const Fixture = (): React.ReactElement => {
      const [approval, setApproval] = React.useState(pending);
      return (
        <ApprovalCard
          approval={approval}
          onApprove={() => setApproval({
            ...approval,
            status: 'approved',
            humanWaiting: false,
            decidedAt: 2,
            executionStatus: 'succeeded',
          })}
          onReject={vi.fn()}
        />
      );
    };

    const rootEl = mount(<Fixture />);
    const approve = Array.from(rootEl.querySelectorAll('button')).find(
      (button) => button.textContent === 'Approve',
    );
    expect(approve).toBeTruthy();
    approve!.focus();
    act(() => {
      approve!.click();
    });

    const status = rootEl.querySelector('[data-testid="approval-status-apr-focus"]');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.getAttribute('aria-atomic')).toBe('true');
    expect(document.activeElement).toBe(status);
  });

  it('restores focus to the authoritative status after uncertain execution is reconciled', () => {
    const uncertain: ConversationApprovalItem = {
      id: 'apr-reconcile-focus',
      orgId,
      conversationId: 'chan-focus' as ConversationId,
      messageId: 'm-focus' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: 'alice' as UserId,
      status: 'approved',
      humanWaiting: false,
      expiresAt: null,
      createdAt: 1,
      decidedAt: 2,
      decidedBy: 'alice' as UserId,
      executionStatus: 'unknown',
    };
    const Fixture = (): React.ReactElement => {
      const [approval, setApproval] = React.useState(uncertain);
      return (
        <ApprovalCard
          approval={approval}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onReconcile={(_id, outcome) => setApproval({
            ...approval,
            executionStatus: outcome,
          })}
        />
      );
    };

    const rootEl = mount(<Fixture />);
    const reconcile = rootEl.querySelector(
      '[data-testid="approval-reconcile-succeeded-apr-reconcile-focus"]',
    ) as HTMLButtonElement;
    reconcile.focus();
    act(() => {
      reconcile.click();
    });

    expect(document.activeElement).toBe(
      rootEl.querySelector('[data-testid="approval-status-apr-reconcile-focus"]'),
    );
    expect(rootEl.querySelector('[data-testid="approval-reconcile-succeeded-apr-reconcile-focus"]')).toBeNull();
  });

  it('renders 3-column shell, selects via ConversationStore, differentiates human vs agent, and renders realtime indicators', () => {
    const ch = makeChannel('chan-eng', 'channel', 'engineering');
    const dm = makeChannel('dm-agent', 'dm', 'Agent Coder');
    const messages: Message[] = [
      {
        id: 'm-1' as MessageId,
        orgId,
        channelId: ch.id,
        author: { type: 'person', id: 'alice' },
        role: 'user',
        body: 'Hello team',
        createdAt: 100,
        updatedAt: 100,
      },
      {
        id: 'm-2' as MessageId,
        orgId,
        channelId: ch.id,
        author: { type: 'agent', id: 'agent-coder' },
        role: 'assistant',
        body: 'Ready to help',
        createdAt: 101,
        updatedAt: 101,
      },
    ];
    const members: ConversationMember[] = [
      {
        conversationId: ch.id,
        orgId,
        memberType: 'person',
        memberId: 'alice',
        role: 'owner',
        joinedAt: 1,
      },
      {
        conversationId: ch.id,
        orgId,
        memberType: 'agent',
        memberId: 'agent-coder',
        role: 'member',
        autoReply: true,
        joinedAt: 1,
      },
    ];

    const rootEl = mount(
      <ConversationsShell
        channels={[ch, dm]}
        members={members}
        messages={messages}
        followedThreads={[{ conversationId: ch.id, threadId: 'm-1' as MessageId, title: 'Hello team', unreadCount: 2 }]}
        unreadByConversation={new Map([[ch.id, 3]])}
        presenceBySubject={new Map<string, PresenceStatus>([['agent:dm-agent', 'online'], ['person:alice', 'online']])}
        typers={['agent-coder']}
        service={{ send: vi.fn(async () => ({}) as ConversationServiceSendResult) }}
      />,
    );

    expect(rootEl.querySelector('[data-testid="conversation-list"]')).toBeTruthy();
    expect(rootEl.querySelector('[data-testid="active-conversation"]')).toBeTruthy();

    clickButtonByText(rootEl, '# engineering');
    expect(rootEl.querySelector('[data-testid="access-context-panel"]')).toBeTruthy();
    expect(rootEl.querySelector('[data-testid="typing-indicator"]')?.textContent).toContain('agent-coder');
    expect(rootEl.querySelectorAll('[data-testid="unread-counter"]').length).toBeGreaterThanOrEqual(1);
    expect(rootEl.textContent).toContain('Hello team');
    expect(rootEl.textContent).toContain('Ready to help');
  });

  it('routes UnifiedComposer through ConversationService and reuses the exact same clientId on retry', async () => {
    const ch = makeChannel('chan-send', 'channel', 'general');
    const seenClientIds: string[] = [];
    let attempt = 0;

    const send = vi.fn(async (input) => {
      seenClientIds.push(input.clientId ?? '');
      attempt += 1;
      if (attempt === 1) {
        throw new ConversationServiceError('idempotency_unresolved', 'Temporary failure');
      }
      return {
        conversation: input.target!,
        conversationId: ch.id,
        clientId: input.clientId!,
        backend: 'gateway',
        kind: 'channel',
        status: 'accepted',
        raw: { ok: true, sessionId: ch.id },
        mentionDeliveries: [],
      } satisfies ConversationServiceSendResult;
    });

    const rootEl = mount(
      <ConversationsShell
        channels={[ch]}
        members={[]}
        messages={[]}
        mentionOptions={[{ id: 'agent-1', handle: 'coder', label: 'Coder Agent', type: 'agent' }]}
        service={{ send }}
      />,
    );

    clickButtonByText(rootEl, '# general');
    const textarea = rootEl.querySelector('textarea')!;
    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;

    act(() => {
      setNativeValue.call(textarea, 'Deploy @cod');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Mention autocomplete selects @coder.
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(textarea.value).toBe('Deploy @coder ');

    // First send fails -> shows retry button.
    await act(async () => {
      clickButtonByText(rootEl, 'Send');
    });
    expect(rootEl.textContent).toContain('Retry send');

    // Retry reuses the exact same clientId.
    await act(async () => {
      clickButtonByText(rootEl, 'Retry send');
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(seenClientIds[0]).toBeTruthy();
    expect(seenClientIds[0]).toBe(seenClientIds[1]);
  });

  it('renders ApprovalCard, HumanWaitIndicator, PinButton, and ThreadPanel actions', () => {
    const ch = makeChannel('chan-ops', 'channel', 'ops');
    const rootMsg: Message = {
      id: 'm-root' as MessageId,
      orgId,
      channelId: ch.id,
      author: { type: 'person', id: 'alice' },
      role: 'user',
      body: 'Approve release?',
      createdAt: 10,
      updatedAt: 10,
    };

    const onApprove = vi.fn();
    const onReject = vi.fn();
    const onTogglePin = vi.fn();
    const onToggleFollowThread = vi.fn();

    const rootEl = mount(
      <ConversationsShell
        channels={[ch]}
        members={[]}
        messages={[rootMsg]}
        pinnedMessageIds={new Set(['m-root' as MessageId])}
        approvals={[
          {
            id: 'apr-1',
            orgId,
            conversationId: ch.id,
            messageId: rootMsg.id,
            action: 'deploy.prod',
            requestedBy: 'agent-ops',
            requestedTo: 'alice' as UserId,
            status: 'pending',
            humanWaiting: true,
            expiresAt: null,
            createdAt: 20,
            decidedAt: null,
            decidedBy: null,
          },
        ]}
        activeThread={{
          rootMessage: rootMsg,
          replies: [],
          followed: false,
          unreadCount: 1,
        }}
        service={{ send: vi.fn() }}
        onApprove={onApprove}
        onReject={onReject}
        onTogglePin={onTogglePin}
        onToggleFollowThread={onToggleFollowThread}
      />,
    );

    clickButtonByText(rootEl, '# ops');
    expect(rootEl.querySelectorAll('[data-testid="human-wait-indicator"]').length).toBeGreaterThanOrEqual(1);
    expect(rootEl.querySelector('[data-testid="approval-card-apr-1"]')).toBeTruthy();
    expect(rootEl.querySelector('[data-testid="thread-panel"]')).toBeTruthy();

    clickButtonByText(rootEl, 'Approve');
    expect(onApprove).toHaveBeenCalledWith('apr-1');

    clickButtonByText(rootEl, 'Follow thread');
    expect(onToggleFollowThread).toHaveBeenCalledWith('m-root');

    clickButtonByText(rootEl, 'Pinned');
    expect(onTogglePin).toHaveBeenCalledWith('m-root');
  });

  it('exposes accessible ARIA landmarks and supports keyboard navigation on mention autocomplete', () => {
    const ch = makeChannel('chan-a11y', 'channel', 'a11y');
    const rootEl = mount(
      <ConversationsShell
        channels={[ch]}
        members={[]}
        messages={[]}
        mentionOptions={[
          { id: 'agent-1', handle: 'alpha', label: 'Alpha Agent', type: 'agent' },
          { id: 'agent-2', handle: 'beta', label: 'Beta Agent', type: 'agent' },
        ]}
        service={{ send: vi.fn(async () => ({}) as ConversationServiceSendResult) }}
      />,
    );

    const nav = rootEl.querySelector('nav');
    const main = rootEl.querySelector('main');
    expect(nav?.getAttribute('aria-label')).toBeTruthy();
    expect(main).toBeTruthy();

    clickButtonByText(rootEl, '# a11y');
    expect(rootEl.querySelector('aside[aria-label]')).toBeTruthy();

    const textarea = rootEl.querySelector('textarea')!;
    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setNativeValue.call(textarea, '@');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(rootEl.querySelector('[role="listbox"]')).toBeTruthy();

    act(() => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(textarea.value).toBe('@beta ');
  });

  it('syncs scheduler orgId on ready without reconnecting and surfaces unknown approval execution warnings', async () => {
    const chanId = 'chan-rt-approval' as ConversationId;
    gatewayGroupsStore.set([
      { id: chanId, name: 'ops', kind: 'room', memberIds: [], createdAt: 1, updatedAt: 1 } as never,
    ]);
    botsStore.set([{ id: 'agent-host', name: 'Operations Agent' } as never]);
    approvalsStore.set([{ toolName: 'session.permission', requestedBy: 'session-agent' }]);
    selectRoomConversation({ id: chanId, memberSessionIds: [] });

    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    let connectCount = 0;
    const transport: RealtimeTransportPort = {
      connect: (h) => {
        connectCount += 1;
        handlers = h;
      },
      disconnect: vi.fn(),
      send: vi.fn(),
    };

    const recoverPending = vi.fn(async () => []);
    const outboxRecovery = {
      recoverPending,
      findEarliestRecoverableAt: vi.fn(async () => null),
    } as unknown as OutboxRecoveryService;

    let rejectHostDecision!: (error: Error) => void;
    const hostDecision = new Promise<never>((_resolve, reject) => {
      rejectHostDecision = reject;
    });

    const rpcClient = {
      state: 'connected' as const,
      listConversations: vi.fn(async () => ({ conversations: [] })),
      createConversation: vi.fn(async (p: { id?: string; name: string; visibility: 'public' | 'private' | 'role_restricted' | 'user_only' }) => ({
        conversation: {
          id: (p.id ?? chanId) as ConversationId,
          orgId: 'org-acme' as OrgId,
          backend: 'gateway' as const,
          kind: 'channel' as const,
          name: p.name,
          visibility: p.visibility,
          audienceRoleIds: [],
          memberSessionIds: [],
          createdByUserId: 'alice' as UserId,
          createdAt: 1,
          updatedAt: 1,
        },
      })),
      listPins: vi.fn(async () => ({ pins: [] })),
      listFollows: vi.fn(async () => ({ threads: [] })),
      listConversationApprovals: vi.fn(async () => {
        return {
          approvals: [{
            id: 'apr-host-projected',
            orgId: 'org-acme',
            conversationId: chanId,
            messageId: 'm-host-projected',
            action: 'deploy.host',
            requestedBy: 'agent-host',
            requestedTo: 'alice',
            status: 'pending',
            humanWaiting: true,
            expiresAt: null,
            createdAt: 1,
          }],
          presentations: [{
            approvalId: 'apr-host-projected',
            card: { id: 'apr-host-projected' },
            projection: {
              profileId: 'desktop',
              usedNativeButtons: true,
              text: 'Use /decide apr-host-projected approval approve',
            },
          }],
        };
      }),
      reconcileConversationApproval: vi.fn(async ({ approvalId, outcome }: { approvalId: string; outcome: 'succeeded' | 'failed' }) => ({
        approval: {
          id: approvalId,
          status: 'approved',
          executionStatus: outcome,
          executionError: null,
          humanWaiting: false,
        },
      })),
      listThreadMessages: vi.fn(async () => ({ messages: [] })),
      replyInThread: vi.fn(async () => ({}) as never),
      pinConversationMessage: vi.fn(async () => ({}) as never),
      unpinConversationMessage: vi.fn(async () => ({}) as never),
      setConversationFollow: vi.fn(async () => ({}) as never),
      decideConversationApproval: vi.fn(() => hostDecision),
      reconcileConversationSubmission: vi.fn(async () => ({ status: 'definitely_absent' as const })),
      sendRoomMessage: vi.fn(async () => ({}) as never),
      sendMessage: vi.fn(async () => ({}) as never),
    };

    const rootEl = mount(
      <WorkspaceConversationsView
        rpcClient={rpcClient}
        realtimeTransport={transport}
        outboxRecovery={outboxRecovery}
      />,
    );

    await act(async () => {
      handlers.onOpen();
      handlers.onReady?.({ orgId: 'org-acme' as OrgId, userId: 'alice' as UserId });
    });

    await act(async () => {
      handlers.onClose();
    });
    expect(rootEl.textContent).toContain('Reconnecting and reconciling messages...');
    await act(async () => {
      handlers.onOpen();
    });
    expect(rootEl.textContent).not.toContain('Reconnecting and reconciling messages...');

    // Scheduler synced to authenticated org-acme without reconnecting realtime.
    expect(connectCount).toBe(1);
    expect(recoverPending).toHaveBeenCalledWith('org-acme');
    expect(rootEl.querySelector('[data-testid="approval-text-fallback-apr-host-projected"]')).toBeNull();
    expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-host-projected"]')).toBeTruthy();
    expect(rootEl.textContent).not.toContain('/decide');
    expect(rootEl.textContent).not.toContain('session.permission');
    expect(rootEl.querySelector('[data-testid="approval-card-apr-0"]')).toBeNull();
    expect(rootEl.textContent).toContain('Operations Agent');

    const approveButton = Array.from(rootEl.querySelectorAll('button')).find(
      (button) => button.textContent === 'Approve',
    ) as HTMLButtonElement;
    act(() => {
      approveButton.click();
      approveButton.click();
    });
    expect(rpcClient.decideConversationApproval).toHaveBeenCalledTimes(1);
    expect(rpcClient.decideConversationApproval).toHaveBeenCalledWith({
      approvalId: 'apr-host-projected',
      decision: 'approve',
      idempotencyKey: 'approval:org-acme:apr-host-projected',
    });

    await act(async () => {
      rejectHostDecision(new Error('RPC Error -32603: canonical backend owner C:\\private\\ops.log'));
      try {
        await hostDecision;
      } catch {
        // The workspace handles the rejection and renders a safe operator message.
      }
    });
    expect(rootEl.textContent).toContain('The action could not be completed');
    expect(rootEl.textContent).not.toContain('canonical backend owner');
    expect(rootEl.textContent).not.toContain('C:\\private\\ops.log');

    await act(async () => {
      handlers.onEvent({
        id: 'evt-apr-1',
        seq: 1,
        orgId: 'org-acme' as OrgId,
        conversationId: chanId,
        type: 'approval.requested',
        payload: {
          approvalId: 'apr-unknown-1',
          messageId: 'm-1',
          action: 'shell.exec: deploy',
          requestedBy: 'agent-ops',
          requestedTo: 'alice',
          humanWaiting: true,
        },
        createdAt: 100,
      });
      handlers.onEvent({
        id: 'evt-apr-2',
        seq: 2,
        orgId: 'org-acme' as OrgId,
        conversationId: chanId,
        type: 'approval.decided',
        payload: {
          approvalId: 'apr-unknown-1',
          status: 'approved',
          executionStatus: 'unknown',
          executionError: 'ETIMEDOUT',
          humanWaiting: false,
        },
        createdAt: 101,
      });
    });

    const warning = rootEl.querySelector('[data-testid="approval-execution-warning-apr-unknown-1"]');
    expect(warning).toBeTruthy();
    expect(warning?.textContent).toContain('verify before retrying');
    expect(warning?.textContent).not.toContain('ETIMEDOUT');

    // Reconcile button is rendered for unknown/uncertain state and invokes conversation.approval.reconcile.
    const reconcileBtn = rootEl.querySelector(
      '[data-testid="approval-reconcile-succeeded-apr-unknown-1"]',
    ) as HTMLButtonElement | null;
    expect(reconcileBtn).toBeTruthy();
    await act(async () => {
      reconcileBtn?.click();
    });
    expect(rpcClient.reconcileConversationApproval).toHaveBeenCalledWith({
      approvalId: 'apr-unknown-1',
      outcome: 'succeeded',
    });
    expect(rpcClient.listConversationApprovals).toHaveBeenCalledWith({
      conversationId: chanId,
      surface: 'desktop',
    });

    gatewayGroupsStore.set([]);
  });

  it('renders all ApprovalCard states with zv-* tokens, non-color indicators, RTL support, and focus restoration', () => {
    const baseApproval: ConversationApprovalItem = {
      id: 'apr-ds-1',
      orgId,
      conversationId: 'chan-ds' as ConversationId,
      messageId: 'm-ds' as MessageId,
      action: 'deploy.prod.canary',
      requestedBy: 'agent-ops',
      requestedByDisplayName: 'Ops Agent',
      requestedTo: 'alice' as UserId,
      requestedToDisplayName: 'Alice',
      status: 'pending',
      humanWaiting: true,
      expiresAt: null,
      createdAt: 1,
      decidedAt: null,
      decidedBy: null,
    };

    const onApprove = vi.fn();
    const onReject = vi.fn();
    const onReconcile = vi.fn();

    const rootEl = mount(
      <ApprovalCard
        approval={baseApproval}
        onApprove={onApprove}
        onReject={onReject}
        onReconcile={onReconcile}
      />,
    );

    const card = rootEl.querySelector('[data-testid="approval-card-apr-ds-1"]') as HTMLElement | null;
    expect(card).toBeTruthy();
    expect(card?.getAttribute('dir')).toBe('ltr');
    expect(card?.innerHTML).not.toMatch(/\b(bg-zinc-|border-amber-|bg-emerald-|bg-rose-|bg-amber-)\b/);
    const statusEl = rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]') as HTMLElement | null;
    expect(statusEl?.innerHTML).toContain('--zv-alias-accent-solid');
    expect(statusEl?.getAttribute('role')).toBe('status');
    expect(statusEl?.getAttribute('aria-live')).toBe('polite');
    expect(statusEl?.getAttribute('aria-atomic')).toBe('true');

    const decisionActions = rootEl.querySelector('[data-testid="approval-native-actions-apr-ds-1"]');
    expect(Array.from(decisionActions?.querySelectorAll('button') ?? []).map((button) => button.textContent))
      .toEqual(['Approve', 'Reject']);

    // Keyboard decision moves focus to status element when status transitions from pending
    const approveBtn = Array.from(decisionActions?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent === 'Approve',
    ) as HTMLButtonElement | undefined;
    expect(approveBtn).toBeTruthy();
    act(() => {
      approveBtn?.focus();
      approveBtn?.click();
    });
    expect(onApprove).toHaveBeenCalledWith('apr-ds-1');

    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en">
          <ApprovalCard
            approval={{ ...baseApproval, status: 'approved', humanWaiting: false, executionStatus: 'succeeded' }}
            onApprove={onApprove}
            onReject={onReject}
            onReconcile={onReconcile}
          />
        </I18nProvider>,
      );
    });
    expect(document.activeElement).toBe(
      rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]'),
    );
    expect(rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]')?.innerHTML).toContain(
      '--zv-alias-success-solid',
    );
    expect(rootEl.querySelector('[data-testid="approval-native-actions-apr-ds-1"]')).toBeNull();

    // Failed execution
    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en">
          <ApprovalCard
            approval={{ ...baseApproval, status: 'approved', humanWaiting: false, executionStatus: 'failed' }}
            onApprove={onApprove}
            onReject={onReject}
            onReconcile={onReconcile}
          />
        </I18nProvider>,
      );
    });
    expect(rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]')?.innerHTML).toContain(
      '--zv-alias-danger-solid',
    );
    expect(rootEl.querySelector('[data-testid="approval-execution-warning-apr-ds-1"]')).toBeTruthy();

    // Uncertain execution + reconcile buttons + busy disabled
    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en">
          <ApprovalCard
            approval={{ ...baseApproval, status: 'approved', humanWaiting: false, executionStatus: 'unknown' }}
            busy={true}
            error="Network timeout"
            onApprove={onApprove}
            onReject={onReject}
            onReconcile={onReconcile}
          />
        </I18nProvider>,
      );
    });
    expect(rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]')?.innerHTML).toContain(
      '--zv-alias-warning-solid',
    );
    expect(rootEl.querySelector('[role="alert"]')?.textContent).toContain('Network timeout');
    const reconcileOk = rootEl.querySelector(
      '[data-testid="approval-reconcile-succeeded-apr-ds-1"]',
    ) as HTMLButtonElement | null;
    const reconcileFail = rootEl.querySelector(
      '[data-testid="approval-reconcile-failed-apr-ds-1"]',
    ) as HTMLButtonElement | null;
    expect(reconcileOk?.nextElementSibling).toBe(reconcileFail);
    expect(reconcileOk?.disabled).toBe(true);
    expect(reconcileFail?.disabled).toBe(true);
    expect(rootEl.querySelector('[data-testid="approval-card-apr-ds-1"]')?.getAttribute('aria-busy')).toBe('true');

    // Rejected & expired
    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en">
          <ApprovalCard
            approval={{ ...baseApproval, status: 'rejected', humanWaiting: false }}
            onApprove={onApprove}
            onReject={onReject}
          />
        </I18nProvider>,
      );
    });
    expect(rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]')?.innerHTML).toContain(
      '--zv-alias-danger-solid',
    );

    act(() => {
      activeRoot!.render(
        <I18nProvider locale="en">
          <ApprovalCard
            approval={{ ...baseApproval, status: 'expired', humanWaiting: false }}
            onApprove={onApprove}
            onReject={onReject}
          />
        </I18nProvider>,
      );
    });
    expect(rootEl.querySelector('[data-testid="approval-status-apr-ds-1"]')?.innerHTML).toContain(
      '--zv-alias-text-muted',
    );

    // Arabic RTL
    act(() => {
      activeRoot!.render(
        <I18nProvider locale="ar">
          <ApprovalCard
            approval={baseApproval}
            onApprove={onApprove}
            onReject={onReject}
          />
        </I18nProvider>,
      );
    });
    expect(
      rootEl.querySelector('[data-testid="approval-card-apr-ds-1"]')?.getAttribute('dir'),
    ).toBe('rtl');
  });

  it('renders dynamic agent options with KeyBadges and custom write-in message, submitting structured decision answers', () => {
    const onAnswerDecision = vi.fn();
    const dynamicDecision: ConversationApprovalItem = {
      id: 'dec-dyn-1',
      orgId,
      conversationId: 'chan-ds' as ConversationId,
      messageId: 'm-dyn' as MessageId,
      action: 'Choose deployment strategy',
      description: 'Staging checks passed with 1 optional migration.',
      purpose: 'solution_picker',
      revision: 2,
      questions: [
        {
          id: 'q-strategy',
          question: 'Choose deployment strategy',
          isMultiSelect: false,
          options: [
            { id: 'opt-canary', label: 'Canary 25%', description: 'Roll out to 1 cluster first', isRecommended: true },
            { id: 'opt-full', label: 'Full rollout', description: 'Deploy to all regions immediately' },
          ],
          allowWriteIn: true,
          writeInPlaceholder: 'Add deployment note or custom target...',
        },
      ],
      requestedBy: 'agent-ops',
      requestedByDisplayName: 'Release Agent',
      requestedTo: 'alice' as UserId,
      status: 'pending',
      humanWaiting: true,
      expiresAt: null,
      createdAt: 1,
      decidedAt: null,
      decidedBy: null,
    };

    const rootEl = mount(
      <ApprovalCard
        approval={dynamicDecision}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onAnswerDecision={onAnswerDecision}
      />,
    );

    expect(rootEl.textContent).toContain('Canary 25%');
    expect(rootEl.textContent).toContain('(Recommended)');
    expect(rootEl.textContent).toContain('Full rollout');

    const canaryBtn = Array.from(rootEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Canary 25%'),
    );
    expect(canaryBtn).toBeTruthy();
    act(() => {
      canaryBtn?.click();
    });

    // Option 3 (specific request) is collapsed until chosen
    expect(rootEl.querySelector('textarea')).toBeNull();
    const customBtn = Array.from(rootEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add deployment note or custom target'),
    );
    expect(customBtn).toBeTruthy();
    act(() => {
      customBtn?.click();
    });

    const textarea = rootEl.querySelector('textarea') as HTMLTextAreaElement | null;
    expect(textarea).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, 'Monitor p99 latency for 10m');
      textarea?.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const confirmBtn = Array.from(rootEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm'),
    );
    expect(confirmBtn).toBeTruthy();
    act(() => {
      confirmBtn?.click();
    });

    expect(onAnswerDecision).toHaveBeenCalledWith(
      'dec-dyn-1',
      [
        {
          questionId: 'q-strategy',
          selectedOptionIds: [],
          writeInText: 'Monitor p99 latency for 10m',
        },
      ],
      false,
    );
  });
});
