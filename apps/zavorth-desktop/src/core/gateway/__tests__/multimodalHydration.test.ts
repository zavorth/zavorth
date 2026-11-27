import { beforeEach, describe, expect, it } from 'vitest';
import type { ChatAttachment } from '@zavorth/ui';
import type {
  GatewayClient,
  GatewayEventName,
  RoomHistoryResult,
  RoomSendResult,
  SessionSendResult,
} from '@zavorth/gateway-client-core';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  chatMessagesStore,
  chatSessionIdStore,
  closeChatSession,
  closeRoomChatSession,
  extractAndRegisterPrismWidgets,
  loadRoomHistory,
  normalizeIncomingAttachments,
  openChatSession,
  roomMessagesStore,
  sendChatMessage,
  sendMessageToGateway,
  sendRoomMessageToGateway,
  setupChatEventHandlers,
} from '../GatewayStores.js';
import {
  createWorkspaceGatewayAdapter,
  setWorkspaceGatewayPortForTests,
  type IWorkspaceGatewayPort,
} from '../IWorkspaceGatewayPort.js';
import { $desktopWidgets, getDesktopWidget } from '../../prism/widgetsStore.js';
import {
  $sessionSlices,
  createInitialSessionSlice,
  getSessionSlice,
  publishSessionSlice,
} from '../../session/sessionSliceStore.js';
import {
  activeSessionIdStore,
  dispatchPromptToSession,
  resetSessionBusForTests,
  sessionsStore,
} from '../../session/SessionBus.js';

interface MockEventBusClient {
  readonly client: GatewayClient;
  readonly emit: (event: GatewayEventName, payload: unknown) => void;
  readonly sentMessages: Array<{
    readonly sessionId: string;
    readonly message: string;
    readonly attachments?: readonly ChatAttachment[];
  }>;
  readonly sentRoomMessages: Array<{
    readonly groupId: string;
    readonly message: string;
    readonly attachments?: readonly ChatAttachment[];
  }>;
}

function createMockEventBusClient(): MockEventBusClient {
  const listeners = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  const sentMessages: MockEventBusClient['sentMessages'] = [];
  const sentRoomMessages: MockEventBusClient['sentRoomMessages'] = [];

  const client = {
    state: 'connected' as const,
    on(name: GatewayEventName, handler: (payload: unknown) => void): () => void {
      if (!listeners.has(name)) {
        listeners.set(name, new Set());
      }
      listeners.get(name)!.add(handler);
      return () => {
        listeners.get(name)?.delete(handler);
      };
    },
    async sendMessage(params: {
      readonly sessionId: string;
      readonly message: string;
      readonly attachments?: readonly ChatAttachment[];
    }): Promise<SessionSendResult> {
      sentMessages.push(params);
      return { ok: true, sessionId: params.sessionId };
    },
    async sendRoomMessage(params: {
      readonly groupId: string;
      readonly message: string;
      readonly attachments?: readonly ChatAttachment[];
    }): Promise<RoomSendResult> {
      sentRoomMessages.push(params);
      return {
        groupId: params.groupId as never,
        turnId: 'turn-room-1',
        policy: 'everyone',
        reason: 'broadcast',
        recipients: [],
        assignments: [],
      };
    },
    async subscribeSession(params: { readonly sessionId: string }) {
      return { sessionId: params.sessionId, replayMode: 'full' };
    },
  } as unknown as GatewayClient;

  return {
    client,
    emit(event: GatewayEventName, payload: unknown): void {
      for (const handler of listeners.get(event) ?? []) {
        handler(payload);
      }
    },
    sentMessages,
    sentRoomMessages,
  };
}

describe('Multimodal Attachment & Inline PrismUI Hydration Pipeline', () => {
  beforeEach(() => {
    resetSessionBusForTests();
    closeChatSession();
    closeRoomChatSession();
    $desktopWidgets.set({});
    $sessionSlices.set({});
    setWorkspaceGatewayPortForTests(null);
  });

  describe('normalizeIncomingAttachments', () => {
    it('normalizes structured attachments and infers kind/mimeType from extensions and data URLs', () => {
      const normalized = normalizeIncomingAttachments(
        [
          {
            id: 'att-img-1',
            name: 'architecture.png',
            url: 'https://cdn.example.com/assets/architecture.png',
            sizeBytes: 42_000,
            width: 1280,
            height: 720,
            origin: 'upload',
          },
          {
            name: 'voice-note.mp3',
            url: 'https://cdn.example.com/audio/voice-note.mp3',
            durationMs: 12_500,
          },
          {
            name: 'demo.mp4',
            mimeType: 'video/mp4',
            url: 'https://cdn.example.com/video/demo.mp4',
          },
          {
            name: 'report.pdf',
            filePath: '/workspace/docs/report.pdf',
            size: 108_000,
          },
        ],
        [
          'https://cdn.example.com/assets/architecture.png', // Duplicate URL should be deduplicated
          'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        ],
        'msg-1',
      );

      expect(normalized).toHaveLength(5);
      expect(normalized[0]).toEqual({
        id: 'att-img-1',
        kind: 'image',
        name: 'architecture.png',
        mimeType: 'image/png',
        url: 'https://cdn.example.com/assets/architecture.png',
        sizeBytes: 42_000,
        width: 1280,
        height: 720,
        origin: 'upload',
      });
      expect(normalized[1]?.kind).toBe('audio');
      expect(normalized[1]?.mimeType).toBe('audio/mpeg');
      expect(normalized[1]?.durationMs).toBe(12_500);
      expect(normalized[2]?.kind).toBe('video');
      expect(normalized[2]?.mimeType).toBe('video/mp4');
      expect(normalized[3]?.kind).toBe('file');
      expect(normalized[3]?.mimeType).toBe('application/pdf');
      expect(normalized[3]?.sizeBytes).toBe(108_000);
      expect(normalized[4]?.kind).toBe('image');
      expect(normalized[4]?.mimeType).toBe('image/webp');
      expect(normalized[4]?.dataUrl).toContain('data:image/webp;base64,');
    });
  });

  describe('extractAndRegisterPrismWidgets', () => {
    it('registers Prism widgets from prism_render, create_widget, render_widget, living_surface, and __prismWidget tool payloads', () => {
      const ids = extractAndRegisterPrismWidgets({
        sessionId: 'sess-prism-1',
        messageId: 'msg-prism-1',
        toolName: 'prism_render',
        toolArgs: {
          id: 'widget-latency-chart',
          title: 'Gateway Latency Telemetry',
          template: 'chart-view',
          report: { p50: 14, p99: 42 },
        },
        toolResult: {
          ok: true,
        },
      });

      expect(ids).toEqual(['widget-latency-chart']);
      const registered = getDesktopWidget('widget-latency-chart');
      expect(registered).not.toBeNull();
      expect(registered?.title).toBe('Gateway Latency Telemetry');
      expect(registered?.template).toBe('chart-view');
      expect(registered?.report).toEqual({ p50: 14, p99: 42 });
      expect(registered?.sessionId).toBe('sess-prism-1');

      const fromMarkerIds = extractAndRegisterPrismWidgets({
        sessionId: 'sess-prism-1',
        messageId: 'msg-prism-2',
        toolName: 'custom_analytics_tool',
        toolResult: JSON.stringify({
          __prismWidget: true,
          id: 'widget-custom-table',
          title: 'Active Sessions Matrix',
          template: 'data-table',
          report: { rows: [{ id: 1, status: 'healthy' }] },
        }),
      });

      expect(fromMarkerIds).toEqual(['widget-custom-table']);
      expect(getDesktopWidget('widget-custom-table')?.template).toBe('data-table');

      const fromShowWidgetIds = extractAndRegisterPrismWidgets({
        sessionId: 'sess-prism-1',
        messageId: 'msg-prism-3',
        toolName: 'zavorth_show_widget',
        toolArgs: {
          title: 'Interactive Quiz',
          template: 'quiz',
          report: {
            questions: [
              { id: 'q1', question: 'Ready?', options: ['Yes', 'No'], correctId: 'Yes' },
            ],
          },
        },
        toolResult: {
          status: 'success',
          widgetId: 'widget-show-quiz',
          title: 'Interactive Quiz',
          template: 'quiz',
        },
      });

      expect(fromShowWidgetIds).toEqual(['widget-show-quiz']);
      expect(getDesktopWidget('widget-show-quiz')?.template).toBe('quiz');
    });
  });

  describe('GatewayStores Live Event & Snapshot Hydration', () => {
    it('hydrates attachments, mediaUrls, and Prism tool calls across tool.complete and message.complete', () => {
      const bus = createMockEventBusClient();
      const cleanup = setupChatEventHandlers(bus.client);
      chatSessionIdStore.set('sess-live-1');

      bus.emit('message.start', { sessionId: 'sess-live-1' });

      bus.emit('tool.start', {
        sessionId: 'sess-live-1',
        callId: 'call-prism-1',
        name: 'living_surface',
        args: {
          id: 'widget-live-sim',
          title: 'Queue Throughput Simulator',
          template: 'simulator',
          report: { workers: 8 },
        },
      });

      bus.emit('tool.complete', {
        sessionId: 'sess-live-1',
        callId: 'call-prism-1',
        name: 'living_surface',
        result: {
          status: 'rendered',
          mediaUrls: ['https://cdn.example.com/snapshots/sim-preview.png'],
        },
      });

      expect(getDesktopWidget('widget-live-sim')?.title).toBe('Queue Throughput Simulator');

      bus.emit('message.complete', {
        sessionId: 'sess-live-1',
        rowId: 'row-asst-1',
        role: 'assistant',
        text: 'Here is the interactive throughput simulator and diagram.',
        outcome: 'success',
        attachments: [
          {
            id: 'att-diag-1',
            kind: 'image',
            name: 'topology.svg',
            mimeType: 'image/svg+xml',
            url: 'https://cdn.example.com/snapshots/topology.svg',
          },
        ],
      });

      const chatMessages = chatMessagesStore.get();
      const assistantMsg = chatMessages.find((m) => m.id === 'row-asst-1');
      expect(assistantMsg).toBeDefined();
      expect(assistantMsg?.widgetIds).toEqual(['widget-live-sim']);
      expect(assistantMsg?.attachments).toHaveLength(2);
      expect(assistantMsg?.attachments?.map((a) => a.name)).toEqual([
        'sim-preview.png',
        'topology.svg',
      ]);

      const slice = getSessionSlice('sess-live-1');
      const sliceMsg = slice?.messages.find((m) => m.id === 'row-asst-1');
      expect(sliceMsg?.widgetIds).toEqual(['widget-live-sim']);
      expect(sliceMsg?.attachments).toHaveLength(2);

      cleanup();
    });

    it('hydrates attachments, mediaUrls, widgetSpec, and toolCalls from session.snapshot and openChatSession', () => {
      const bus = createMockEventBusClient();
      const adapter = createWorkspaceGatewayAdapter({ getClient: () => bus.client });
      setWorkspaceGatewayPortForTests(adapter);
      const cleanup = setupChatEventHandlers(bus.client);
      chatSessionIdStore.set('sess-snap-1');

      bus.emit('session.snapshot', {
        sessionId: 'sess-snap-1',
        snapshot: {
          messages: [
            {
              id: 'm-user-1',
              role: 'user',
              content: 'Analyze this screenshot',
              attachments: [
                {
                  id: 'att-paste-1',
                  kind: 'image',
                  name: 'clipboard.png',
                  mimeType: 'image/png',
                  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                  origin: 'paste',
                },
              ],
            },
            {
              id: 'm-asst-1',
              role: 'assistant',
              content: 'Rendered metrics surface.',
              mediaUrls: ['https://cdn.example.com/audio/summary.ogg'],
              toolCalls: [
                {
                  id: 'tc-snap-1',
                  toolName: 'create_widget',
                  args: {
                    id: 'widget-snap-quiz',
                    title: 'Architecture Review Quiz',
                    template: 'quiz',
                    report: { questions: 3 },
                  },
                  result: '{"ok":true}',
                },
              ],
            },
          ],
        },
      });

      const messages = chatMessagesStore.get();
      expect(messages).toHaveLength(2);
      expect(messages[0]?.attachments?.[0]?.origin).toBe('paste');
      expect(messages[0]?.attachments?.[0]?.kind).toBe('image');
      expect(messages[1]?.attachments?.[0]?.kind).toBe('audio');
      expect(messages[1]?.widgetIds).toEqual(['widget-snap-quiz']);
      expect(getDesktopWidget('widget-snap-quiz')?.title).toBe('Architecture Review Quiz');

      // Re-opening the session from slice state preserves attachments & widgetIds
      openChatSession('sess-snap-1');
      const reopened = chatMessagesStore.get();
      expect(reopened[0]?.attachments?.[0]?.id).toBe('att-paste-1');
      expect(reopened[1]?.widgetIds).toEqual(['widget-snap-quiz']);

      cleanup();
    });

    it('hydrates room.message and loadRoomHistory with attachments and widgetIds', async () => {
      const bus = createMockEventBusClient();
      const mockPort: IWorkspaceGatewayPort = {
        ...createWorkspaceGatewayAdapter({ getClient: () => bus.client }),
        async loadRoomHistory(groupId: string): Promise<RoomHistoryResult> {
          return {
            groupId: groupId as never,
            hasMore: false,
            nextBefore: null,
            entries: [
              {
                id: 'room-hist-1',
                groupId: groupId as never,
                turnId: 'turn-1',
                sessionId: 'bot-alpha' as never,
                role: 'assistant',
                content: 'Historical room chart',
                at: new Date(1700000000000).toISOString(),
                mediaUrls: ['https://cdn.example.com/room/chart.png'],
                widgetSpec: {
                  id: 'widget-room-hist',
                  title: 'Room Consensus Table',
                  template: 'data-table',
                  report: { consensus: true },
                },
              },
            ],
          };
        },
      };
      setWorkspaceGatewayPortForTests(mockPort);

      const cleanup = setupChatEventHandlers(bus.client);
      activeGroupIdStore.set('group-eng');
      activeGroupMembersStore.set(['bot-alpha', 'bot-beta']);

      await loadRoomHistory('group-eng');
      expect(roomMessagesStore.get()).toHaveLength(1);
      expect(roomMessagesStore.get()[0]?.attachments?.[0]?.kind).toBe('image');
      expect(roomMessagesStore.get()[0]?.widgetIds).toEqual(['widget-room-hist']);
      expect(getDesktopWidget('widget-room-hist')?.title).toBe('Room Consensus Table');

      bus.emit('room.message', {
        groupId: 'group-eng',
        turnId: 'turn-2',
        messageId: 'room-live-2',
        sessionId: 'bot-beta',
        role: 'assistant',
        content: 'Live room response with widget',
        at: new Date(1700000005000).toISOString(),
        widgetSpec: {
          id: 'widget-room-live',
          title: 'Live Deployment Timeline',
          template: 'timeline-view',
          report: { steps: 4 },
        },
      });

      const allRoomMsgs = roomMessagesStore.get();
      expect(allRoomMsgs).toHaveLength(2);
      expect(allRoomMsgs[1]?.widgetIds).toEqual(['widget-room-live']);
      expect(getDesktopWidget('widget-room-live')?.template).toBe('timeline-view');

      cleanup();
    });
  });

  describe('Outbound Multimodal Attachment Dispatch', () => {
    it('sends real ChatAttachment[] payloads through SessionBus and GatewayStores without turning them into [Attachments: ...] text', async () => {
      const bus = createMockEventBusClient();
      const adapter = createWorkspaceGatewayAdapter({ getClient: () => bus.client });
      setWorkspaceGatewayPortForTests(adapter);

      const sessionId = 'sess-outbound-1';
      sessionsStore.set([
        {
          id: sessionId,
          title: 'Multimodal Session',
          isPinned: false,
          createdAt: 1000,
          updatedAt: 1000,
          messages: [],
          subagents: [],
          activeTasks: [],
        },
      ]);
      publishSessionSlice(sessionId, createInitialSessionSlice(sessionId));
      activeSessionIdStore.set(sessionId);
      chatSessionIdStore.set(sessionId);

      const imageAttachment: ChatAttachment = {
        id: 'att-outbound-img',
        kind: 'image',
        name: 'mockup.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        sizeBytes: 1024,
        origin: 'paste',
      };

      await dispatchPromptToSession(
        sessionId,
        'Implement this UI layout',
        undefined,
        [imageAttachment],
      );

      expect(bus.sentMessages).toHaveLength(1);
      expect(bus.sentMessages[0]).toEqual({
        sessionId,
        message: 'Implement this UI layout',
        attachments: [imageAttachment],
      });
      expect(bus.sentMessages[0]?.message).not.toContain('[Attachments:');

      const session = sessionsStore.get().find((s) => s.id === sessionId);
      expect(session?.messages).toHaveLength(1);
      expect(session?.messages[0]?.content).toBe('Implement this UI layout');
      expect(session?.messages[0]?.attachments).toEqual([imageAttachment]);

      await sendRoomMessageToGateway('group-design', 'Review this mockup', [imageAttachment]);
      expect(bus.sentRoomMessages).toHaveLength(1);
      expect(bus.sentRoomMessages[0]).toEqual({
        groupId: 'group-design',
        message: 'Review this mockup',
        attachments: [imageAttachment],
      });

      await sendMessageToGateway(sessionId, 'Direct gateway attachment send', [imageAttachment]);
      expect(bus.sentMessages).toHaveLength(2);
      expect(bus.sentMessages[1]?.attachments).toEqual([imageAttachment]);

      activeGroupIdStore.set(null);
      await sendChatMessage('Unified chat send with attachment', [imageAttachment]);
      expect(bus.sentMessages).toHaveLength(3);
      expect(bus.sentMessages[2]?.attachments).toEqual([imageAttachment]);
    });
  });
});
