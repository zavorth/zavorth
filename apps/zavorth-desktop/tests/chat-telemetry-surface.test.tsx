// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  normalizeLifecycleSnapshot,
  orderStatusStackGroups,
  type CheckpointRecord,
  type CompactionNoticeState,
  type GatewayLifecycleSnapshot,
  type StatusStackGroup,
} from '@zavorth/core';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  statusStackGroupsStore,
  compactionNoticeStore,
  checkpointsStore,
  setStatusStackGroups,
  updateStatusStackGroup,
  dismissStatusStackItem,
  applyGatewayLifecycle,
  resetSessionTelemetryAndLifecycle,
} from '../src/core/shell/LayoutBus';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  chatMessagesStore,
  chatStreamingStore,
  closeChatSession,
  openChatSession,
  openGroupChatSession,
  sessionUsageTelemetryStore,
  setupChatEventHandlers,
} from '../src/core/gateway/GatewayStores';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('R1 & R2 Real Gateway Session Telemetry, Lifecycle & Composer Undo Screen Double', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSessionTelemetryAndLifecycle();
    activeGroupIdStore.set(null);
    activeGroupMembersStore.set(null);
    chatMessagesStore.set([]);
    chatStreamingStore.set(false);
    sessionUsageTelemetryStore.set(null);
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    document.body.innerHTML = '';
  });

  it('asserts group, notice, and checkpoint on screen derived from real gateway lifecycle telemetry', () => {
    // 1. Gateway sends lifecycle snapshot
    const rawGatewaySnapshot: GatewayLifecycleSnapshot = {
      checkpoints: [
        { id: 'cp-alpha', turnIndex: 1, createdAt: Date.now() - 5000, label: 'Initial Checkpoint' },
        { id: 'cp-beta', turnIndex: 3, createdAt: Date.now() - 1000, label: 'Pre-refactor Checkpoint' },
      ],
      compaction: {
        active: true,
        tokensSummarized: 8450,
      },
    };

    // Derived via normalizeLifecycleSnapshot
    applyGatewayLifecycle(rawGatewaySnapshot);

    // 2. Gateway sends session telemetry with status groups (including an empty group)
    const telemetryGroups: readonly StatusStackGroup[] = [
      {
        kind: 'todos',
        title: 'Active Tasks',
        items: [
          { id: 't1', label: 'Verify architectural boundaries', status: 'done', depth: 0 },
          { id: 't2', label: 'Implement legacy draft undo stack', status: 'running', depth: 1 },
        ],
      },
      {
        kind: 'queue',
        title: 'Empty Queue',
        items: [], // Empty group: MUST NOT RENDER
      },
      {
        kind: 'error',
        title: 'Gateway Alert',
        items: [
          { id: 'e1', label: 'Upstream rate limit warning', status: 'error' },
        ],
      },
    ];

    setStatusStackGroups(telemetryGroups);

    // Render the TwoLineComposer
    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="Testing telemetry prompt" />
      </I18nProvider>,
    );

    // Verify Status Stack is rendered
    const stack = view.container.querySelector('[data-testid="composer-status-stack"]');
    expect(stack).not.toBeNull();

    // Verify Active Tasks group is on screen
    const todosGroup = view.container.querySelector('[data-testid="status-stack-group-todos"]');
    expect(todosGroup).not.toBeNull();
    expect(todosGroup?.textContent).toContain('Active Tasks');

    // Verify Error group is on screen
    const errorGroup = view.container.querySelector('[data-testid="status-stack-group-error"]');
    expect(errorGroup).not.toBeNull();
    expect(errorGroup?.textContent).toContain('Gateway Alert');

    // Verify Empty Queue group is NOT on screen (R1 requirement)
    const emptyQueueGroup = view.container.querySelector('[data-testid="status-stack-group-queue"]');
    expect(emptyQueueGroup).toBeNull();

    // Verify Compaction Notice is on screen with correct token count
    const compactionNotice = view.container.querySelector('[data-testid="context-compaction-notice"]');
    expect(compactionNotice).not.toBeNull();
    expect(compactionNotice?.textContent).toContain('8450');

    // Verify Checkpoint Badges are on screen
    const cpAlpha = view.container.querySelector('[data-testid="checkpoint-badge-cp-alpha"]');
    const cpBeta = view.container.querySelector('[data-testid="checkpoint-badge-cp-beta"]');
    expect(cpAlpha).not.toBeNull();
    expect(cpBeta).not.toBeNull();
    expect(cpBeta?.textContent).toContain('Pre-refactor Checkpoint');

    view.unmount();
  });

  it('dismisses a status stack item and suppresses the group when its last item is dismissed', () => {
    setStatusStackGroups([
      {
        kind: 'error',
        title: 'Error Group',
        items: [{ id: 'err-dismiss', label: 'Transient network failure' }],
      },
    ]);

    expect(statusStackGroupsStore.get()).toHaveLength(1);

    act(() => {
      dismissStatusStackItem('error', 'err-dismiss');
    });

    // Group should be removed because it now has 0 items
    expect(statusStackGroupsStore.get()).toHaveLength(0);
  });

  it('supports draft undo/redo burst h->he->hel->hell->hello, caret, attachments, pickedElement symmetry, and native undo preservation on real TwoLineComposer', async () => {
    const { attachPickedElement, pickedElementStore } = await import('../src/core/session/SessionBus');
    pickedElementStore.set(null);

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="" />
      </I18nProvider>,
    );

    const input = view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe('');

    // Empty stack -> native Ctrl+Z must remain available (defaultPrevented === false)
    const emptyUndoEvent = new KeyboardEvent('keydown', {
      key: 'z',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      input.dispatchEvent(emptyUndoEvent);
    });
    expect(emptyUndoEvent.defaultPrevented).toBe(false);

    const nativeValueSetter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      'value',
    )?.set;
    const typeStep = (nextText: string) => {
      act(() => {
        nativeValueSetter?.call(input, nextText);
        input.setSelectionRange(nextText.length, nextText.length);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    // Realistic burst h -> he -> hel -> hell -> hello
    for (const step of ['h', 'he', 'hel', 'hell', 'hello']) {
      typeStep(step);
    }
    expect(input.value).toBe('hello');
    expect(input.selectionStart).toBe(5);

    // Attach pickedElement + verify symmetric attachment chip
    act(() => {
      attachPickedElement({ selector: '#submit-cta', text: 'Submit CTA' });
    });
    expect(view.container.querySelector('[data-testid="composer-attachments"]')?.textContent).toContain('#submit-cta');
    expect(pickedElementStore.get()?.selector).toBe('#submit-cta');

    // Remove attachment -> pickedElement clears symmetrically
    const removeBtn = view.container.querySelector('[data-testid="composer-picked-remove"]') as HTMLButtonElement;
    expect(removeBtn).not.toBeNull();
    act(() => {
      removeBtn.click();
    });
    expect(pickedElementStore.get()).toBeNull();
    expect(view.container.querySelector('[data-testid="composer-attachments"]')).toBeNull();

    // Ctrl+Z restores attachment + pickedElement symmetrically
    const undoRemoveEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(undoRemoveEvent);
    });
    expect(undoRemoveEvent.defaultPrevented).toBe(true);
    expect(pickedElementStore.get()?.selector).toBe('#submit-cta');
    expect(view.container.querySelector('[data-testid="composer-attachments"]')?.textContent).toContain('#submit-cta');

    // Ctrl+Z undoes the attach step, then undoes the entire burst back to empty baseline ''
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(pickedElementStore.get()).toBeNull();

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe('');

    // Stack is now empty -> Ctrl+Z must NOT call preventDefault() (native undo preserved)
    const exhaustedUndoEvent = new KeyboardEvent('keydown', {
      key: 'z',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      input.dispatchEvent(exhaustedUndoEvent);
    });
    expect(exhaustedUndoEvent.defaultPrevented).toBe(false);

    // Ctrl+Y restores 'hello' and caret position 5 (wait a frame for setSelectionRange)
    const redoEvent = new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      input.dispatchEvent(redoEvent);
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(redoEvent.defaultPrevented).toBe(true);
    expect(input.value).toBe('hello');
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(5);

    pickedElementStore.set(null);
    view.unmount();
  });

  it('R1 productive integration: subscribes session through GatewayClient events (status.update, todo.updated, task.update, subagent.start/complete, session.snapshot, session.usage) without circular dependency', async () => {
    const {
      setupChatEventHandlers,
      openChatSession,
      setRendererGatewayClient,
      chatSessionIdStore,
      sessionUsageTelemetryStore,
    } = await import('../src/core/gateway');

    const listeners = new Map<string, Set<(payload: unknown) => void>>();
    const subscribedCalls: unknown[] = [];
    let state: 'disconnected' | 'connected' = 'disconnected';

    const fakeClient = {
      get state() {
        return state;
      },
      on: (name: string, fn: (payload: unknown) => void) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(fn);
        return () => listeners.get(name)?.delete(fn);
      },
      subscribeSession: async (params: unknown) => {
        subscribedCalls.push(params);
        return {};
      },
      listAgents: async () => ({ agents: [] }),
      listSessions: async () => ({ sessions: [] }),
      listGroups: async () => ({ groups: [] }),
      listApprovals: async () => ({ approvals: [] }),
    };

    const emit = (name: string, payload: unknown) => {
      listeners.get(name)?.forEach((fn) => fn(payload));
    };

    setRendererGatewayClient(fakeClient as unknown as import('@zavorth/gateway-client-core').GatewayClient);
    const cleanup = setupChatEventHandlers();

    // Select session BEFORE gateway connects -> no circular gate blocks openChatSession
    openChatSession('sess-prod-1');
    expect(chatSessionIdStore.get()).toBe('sess-prod-1');
    expect(subscribedCalls).toHaveLength(0);

    // Gateway connects later -> gateway.ready subscribes the selected session automatically
    state = 'connected';
    emit('gateway.ready', { sessionId: 'sess-prod-1', profile: 'default' });
    expect(subscribedCalls).toEqual([{ sessionId: 'sess-prod-1', replayMode: 'full' }]);

    // Productive event path: todo.updated, task.update, subagent.start, status.update, session.usage
    emit('todo.updated', {
      sessionId: 'sess-prod-1',
      todos: [{ id: 'td-1', text: 'Verify gateway integration', status: 'running' }],
    });
    emit('subagent.start', {
      sessionId: 'sess-prod-1',
      subagentId: 'sub-1',
      name: 'Verifier Agent',
    });
    emit('status.update', {
      sessionId: 'sess-prod-1',
      kind: 'compacting',
      message: 'Compacting context',
      progress: 4096,
    });
    emit('session.usage', {
      sessionId: 'sess-prod-1',
      inputTokens: 1000,
      outputTokens: 200,
      totalTokens: 1200,
      tokensPerSecond: 38.4,
      cacheHitRate: 65,
    });

    expect(statusStackGroupsStore.get().some((g) => g.kind === 'todos')).toBe(true);
    expect(statusStackGroupsStore.get().some((g) => g.kind === 'subagents')).toBe(true);
    expect(compactionNoticeStore.get().active).toBe(true);
    expect(compactionNoticeStore.get().tokensSummarized).toBe(4096);
    expect(sessionUsageTelemetryStore.get()?.cacheHitRate).toBe(65);
    expect(sessionUsageTelemetryStore.get()?.tokensPerSecond).toBe(38.4);

    cleanup();
    setRendererGatewayClient(null);
  });

  it('R1 local & gateway sendMessage return real session metadata without circularity, and reconnection avoids duplicate handlers or cross-session leaks', async () => {
    const { useUnifiedChat } = await import('../src/core/gateway/useUnifiedChat');
    const { setFeatureFlag } = await import('../src/core/gateway/FeatureFlags');
    const {
      activeSessionIdStore,
      sessionsStore,
    } = await import('../src/core/session/SessionBus');
    const {
      chatMessagesStore,
      setupChatEventHandlers,
      openChatSession,
    } = await import('../src/core/gateway/GatewayStores');
    const { setRendererGatewayClient } = await import('../src/core/gateway/RendererGatewayClient');
    const { desktopBridge } = await import('../src/core/bridge/DesktopBridge');
    const electronBridge = vi.spyOn(desktopBridge, 'isElectron', 'get').mockReturnValue(true);
    const dispatchReceipt = vi.spyOn(desktopBridge, 'sendIpc').mockResolvedValue({ ok: true });

    // 1. Local send path (FEAT_REAL_CHAT = false) -> returns real local session metadata
    setFeatureFlag('FEAT_REAL_CHAT', false);
    sessionsStore.set([
      {
        id: 'local-sess-1',
        title: 'Local Session',
        isPinned: false,
        workspaceId: 'ws-1',
        workspaceName: 'DEV WORKSPACE',
        statusIndicator: 'none',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [],
        subagents: [],
        activeTasks: [],
      },
    ]);
    activeSessionIdStore.set('local-sess-1');

    let latestHook: ReturnType<typeof useUnifiedChat> | null = null;
    function UnifiedHarness({ targetId }: { readonly targetId?: string }) {
      latestHook = useUnifiedChat(targetId);
      return <div data-testid="unified-count">{latestHook.messages.length}</div>;
    }

    const localView = renderNode(
      <I18nProvider locale="en">
        <UnifiedHarness />
      </I18nProvider>,
    );
    const localResult = await act(async () => {
      return await latestHook!.sendMessage('hello local');
    });
    electronBridge.mockRestore();
    dispatchReceipt.mockRestore();
    expect(localResult.mode).toBe('local');
    expect(localResult.sessionId).toBe('local-sess-1');
    expect(localResult.status).toBe('dispatched');
    expect(localResult.messageId).toBeTruthy();
    localView.unmount();

    // 2. Gateway send + reconnection + cross-session isolation
    setFeatureFlag('FEAT_REAL_CHAT', true);
    const listeners = new Map<string, Set<(p: unknown) => void>>();
    const emit = (ev: string, p: unknown) => {
      for (const fn of listeners.get(ev) ?? []) fn(p);
    };
    const gwClient = {
      state: 'connected' as const,
      on: (ev: string, fn: (p: unknown) => void) => {
        const set = listeners.get(ev) ?? new Set();
        set.add(fn);
        listeners.set(ev, set);
        return () => set.delete(fn);
      },
      subscribeSession: async () => {},
      sendMessage: async ({ sessionId, message }: { sessionId: string; message: string }) => ({
        sessionId,
        messageId: `gw-msg-${message}`,
        status: 'accepted',
      }),
    };
    setRendererGatewayClient(gwClient as unknown as import('@zavorth/gateway-client-core').GatewayClient);

    // Calling setupChatEventHandlers twice must not duplicate handlers
    setupChatEventHandlers();
    const cleanup2 = setupChatEventHandlers();
    openChatSession('gw-sess-A');
    emit('message.delta', { sessionId: 'gw-sess-B', rowId: 'row-b', text: 'wrong session' });
    emit('message.delta', { sessionId: 'gw-sess-A', rowId: 'row-a', text: 'ok' });
    expect(chatMessagesStore.get()).toHaveLength(1);
    expect(chatMessagesStore.get()[0]?.content).toBe('ok');

    const gwView = renderNode(
      <I18nProvider locale="en">
        <UnifiedHarness targetId="gw-sess-A" />
      </I18nProvider>,
    );
    const gwResult = await act(async () => {
      return await latestHook!.sendMessage('hello gateway');
    });
    expect(gwResult.mode).toBe('gateway');
    expect(gwResult.sessionId).toBe('gw-sess-A');
    expect(gwResult.messageId).toBe('gw-msg-hello gateway');
    expect(gwResult.status).toBe('accepted');

    gwView.unmount();
    cleanup2();
    setRendererGatewayClient(null);
    setFeatureFlag('FEAT_REAL_CHAT', false);
  });

  it('clears stale usage, task, and subagent telemetry when a room replaces a session', () => {
    const listeners = new Map<string, Set<(payload: unknown) => void>>();
    const fakeClient = {
      state: 'connected' as const,
      on: (name: string, fn: (payload: unknown) => void) => {
        const handlers = listeners.get(name) ?? new Set<(payload: unknown) => void>();
        handlers.add(fn);
        listeners.set(name, handlers);
        return () => handlers.delete(fn);
      },
      subscribeSession: async () => {},
      listAgents: async () => ({ agents: [] }),
      listSessions: async () => ({ sessions: [] }),
      listGroups: async () => ({ groups: [] }),
      listApprovals: async () => ({ approvals: [] }),
    };
    setRendererGatewayClient(fakeClient as unknown as import('@zavorth/gateway-client-core').GatewayClient);
    const cleanup = setupChatEventHandlers();
    const emit = (name: string, payload: unknown) => {
      for (const handler of listeners.get(name) ?? []) handler(payload);
    };

    openChatSession('old-session');
    emit('task.update', {
      sessionId: 'old-session',
      task: { id: 'old-task', title: 'Old task from the previous session' },
    });
    emit('subagent.start', {
      sessionId: 'old-session',
      subagentId: 'old-subagent',
      name: 'Old subagent from the previous session',
    });
    emit('session.usage', {
      sessionId: 'old-session',
      inputTokens: 900,
      outputTokens: 100,
      totalTokens: 1000,
    });

    expect(sessionUsageTelemetryStore.get()?.totalTokens).toBe(1000);
    expect(statusStackGroupsStore.get().flatMap((group) => group.items).map((item) => item.label)).toEqual(
      expect.arrayContaining([
        'Old task from the previous session',
        'Old subagent from the previous session',
      ]),
    );

    openGroupChatSession('room-1', ['member-session']);

    expect(sessionUsageTelemetryStore.get()).toBeNull();
    expect(statusStackGroupsStore.get()).toEqual([]);

    emit('task.update', {
      sessionId: 'member-session',
      task: { id: 'new-task', title: 'New room task' },
    });
    emit('subagent.start', {
      sessionId: 'member-session',
      subagentId: 'new-subagent',
      name: 'New room subagent',
    });

    const visibleLabels = statusStackGroupsStore.get()
      .flatMap((group) => group.items)
      .map((item) => item.label);
    expect(visibleLabels).toEqual(
      expect.arrayContaining(['New room task', 'New room subagent']),
    );
    expect(visibleLabels).not.toContain('Old task from the previous session');
    expect(visibleLabels).not.toContain('Old subagent from the previous session');

    cleanup();
  });

  it('keeps a failed room message undelivered and shows unavailable feedback', async () => {
    const sendRoomMessage = vi.fn(async () => {
      throw new Error('room transport unavailable');
    });
    const fakeClient = {
      state: 'connected' as const,
      on: () => () => {},
      sendRoomMessage,
      sendMessage: vi.fn(),
      listAgents: async () => ({ agents: [] }),
      listSessions: async () => ({ sessions: [] }),
      listGroups: async () => ({ groups: [] }),
      listApprovals: async () => ({ approvals: [] }),
    };
    setRendererGatewayClient(fakeClient as unknown as import('@zavorth/gateway-client-core').GatewayClient);
    activeGroupIdStore.set('room-1');
    activeGroupMembersStore.set(['member-session']);

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="room request" />
      </I18nProvider>,
    );
    const input = view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
    const send = view.container.querySelector('[data-testid="composer-send"]') as HTMLButtonElement;

    expect(input.value).toBe('room request');
    expect(send.disabled).toBe(false);
    await act(async () => {
      send.click();
      await Promise.resolve();
    });

    expect(sendRoomMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: 'room-1',
        message: 'room request',
      }),
    );
    expect(input.value).toBe('room request');
    expect(chatMessagesStore.get()).toEqual([]);
    expect(view.container.querySelector('[data-testid="group-composer-unavailable"]')?.textContent).toBe(
      'Unavailable',
    );
    expect(view.container.querySelector('[data-testid="composer-session-controls"]')).toBeNull();

    view.unmount();
  });

  it('R2 attachment undo/redo and native undo preservation when stack cannot handle Ctrl+Z', async () => {
    const { TwoLineComposer } = await import('../src/presentation/zones/composer/TwoLineComposer');
    const { attachPickedElement, pickedElementStore } = await import('../src/core/session/SessionBus');

    pickedElementStore.set(null);
    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer />
      </I18nProvider>,
    );

    const input = view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
    // Empty stack -> Ctrl+Z must NOT call preventDefault()
    const emptyUndoEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(emptyUndoEvent);
    });
    expect(emptyUndoEvent.defaultPrevented).toBe(false);

    // Attach element -> renders attachment chip, Ctrl+Z removes it, Ctrl+Y restores it
    act(() => {
      attachPickedElement({ selector: '#hero-btn', text: 'Hero Button' });
    });
    expect(view.container.querySelector('[data-testid="composer-attachments"]')?.textContent).toContain('#hero-btn');

    const undoAttachEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(undoAttachEvent);
    });
    expect(undoAttachEvent.defaultPrevented).toBe(true);
    expect(view.container.querySelector('[data-testid="composer-attachments"]')).toBeNull();

    const redoAttachEvent = new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(redoAttachEvent);
    });
    expect(redoAttachEvent.defaultPrevented).toBe(true);
    expect(view.container.querySelector('[data-testid="composer-attachments"]')?.textContent).toContain('#hero-btn');

    act(() => {
      pickedElementStore.set(null);
    });
    view.unmount();
  });
});
