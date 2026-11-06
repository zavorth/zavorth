import { CentralChannelRuntimeService } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { type CanonicalChannelEvent } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { type CentralAgentOrchestratorPort } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { defaultChannelDeliveryLedgerService } from '../../../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { WebAppConversationService } from '../../../../../src/domain/surface/application/WebAppConversationService.js';
import { WebRealtimeService } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import { createSurfaceResponse } from '../../../../../src/contracts/surface/SurfaceResponseContract.js';

function createMockRealtimeService(): WebRealtimeService {
  return new WebRealtimeService(
    {
      getRecentTasksByChat: jest.fn(() => []),
    } as never,
    {
      listRequests: jest.fn(async () => []),
    } as never,
    () => 'Permissao pendente',
    'web-user-operator',
    {
      sessionReadModelService: {
        buildSnapshotFast: jest.fn(() => ({
          tasks: [],
          permissions: [],
          continuity: null,
          replay: null,
          handoff: null,
          workflowRuns: [],
          toolRuns: [],
        })),
        buildSnapshot: jest.fn(async () => ({
          tasks: [],
          permissions: [],
          continuity: null,
          replay: null,
          handoff: null,
          workflowRuns: [],
          toolRuns: [],
        })),
      } as never,
    },
  );
}

describe('Frente 2: Canonical Central Channel Ingress for Web/Studio Chat', () => {
  it('dispatches web canonical event through CentralChannelRuntimeService to orchestrator', async () => {
    let capturedContext: unknown = null;
    const orchestratorMock: CentralAgentOrchestratorPort = {
      processMessage: async (context) => {
        capturedContext = context;
        return {
          text: 'Hello from central agent orchestrator!',
          actions: ['explore', 'help'],
          surfaceResponse: createSurfaceResponse({
            id: 'resp-web-1',
            intent: 'generic',
            title: 'Web Central Card',
            blocks: [{ kind: 'text', text: 'Rendered for Web Studio' }],
          }),
        };
      },
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: orchestratorMock,
    });

    const canonicalEvent: CanonicalChannelEvent = {
      eventId: 'evt-web-test-1',
      channelId: 'web',
      surface: 'web',
      chatId: 'session-web-123',
      sessionAffinity: 'session-web-123',
      profileId: 'default',
      actor: {
        actorId: 'web-user-alpha',
        channelUserId: 'web-user-alpha',
        surface: 'web',
        roles: ['operator', 'admin'],
      },
      message: {
        text: 'Hello Zavorth Central',
        attachments: [
          {
            mimeType: 'text/markdown',
            data: '# Title\nDocument content',
            fileName: 'doc.md',
          },
        ],
      },
      timestamp: new Date().toISOString(),
      metadata: {
        locale: 'en-US',
      },
    };

    const result = await runtime.receiveCanonicalEvent(canonicalEvent);

    expect(result.handled).toBe(true);
    expect(result.status).toBe('success');
    expect(result.response).toBeDefined();
    expect(result.response?.text).toBe('Hello from central agent orchestrator!');
    expect(result.response?.surfaceResponse).toBeDefined();
    expect(result.response?.surfaceResponse?.id).toBe('resp-web-1');

    // Verify orchestrator received context
    expect(capturedContext).toMatchObject({
      sessionId: 'session-web-123',
      channelId: 'web',
      userId: 'web-user-alpha',
      text: 'Hello Zavorth Central',
    });

    // Verify delivery ledger recorded receipt with transport web-realtime
    expect(result.receipt).toBeDefined();
    expect(result.receipt?.channelId).toBe('web');
    expect(result.receipt?.status).toBe('delivered');
    expect(result.receipt?.transport).toBe('web-realtime');

    const history = defaultChannelDeliveryLedgerService.getEntries();
    const webEntry = history.find((h) => h.messageId === result.response?.responseId);
    expect(webEntry).toBeDefined();
    expect(webEntry?.channel).toBe('web');
    expect(webEntry?.transport).toBe('web-realtime');
    expect(webEntry?.status).toBe('sent');
  });

  it('connects WebAppConversationService seamlessly to CentralChannelRuntimeContract', async () => {
    const realtime = createMockRealtimeService();
    const sessionId = realtime.createSession();

    let capturedEvent: CanonicalChannelEvent | null = null;
    const centralRuntimeMock = {
      receiveCanonicalEvent: jest.fn(async (event: CanonicalChannelEvent) => {
        capturedEvent = event;
        return {
          handled: true,
          status: 'success' as const,
          response: {
            responseId: 'resp-canonical-42',
            text: 'Canonical reply via central runtime',
            requiresConfirmation: false,
            surfaceResponse: createSurfaceResponse({
              id: 'prism-widget-42',
              intent: 'generic',
              title: 'PrismUI Studio Widget',
              blocks: [{ kind: 'text', text: 'Live widget content' }],
            }),
          },
          receipt: {
            ok: true,
            channelId: 'web',
            status: 'delivered' as const,
            transport: 'web-realtime',
            timestamp: new Date().toISOString(),
          },
        };
      }),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const mockRuntime = {
      projectRoot: '',
      webUserId: 'web-user-operator',
      taskManager: {} as never,
      permissionService: {} as never,
    };

    const conversationService = new WebAppConversationService({
      runtime: mockRuntime as never,
      realtime,
      getGatewaySessionTools: () => ({} as never),
      centralChannelRuntime: centralRuntimeMock,
    });

    const response = await conversationService.processChatSend({
      sessionId,
      message: 'Analyze repository architecture',
      attachments: [
        {
          name: 'spec.md',
          type: 'text/markdown',
          text: 'Architecture specifications',
        },
      ],
    });

    expect(centralRuntimeMock.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(capturedEvent).toBeDefined();
    expect(capturedEvent?.surface).toBe('web');
    expect(capturedEvent?.channelId).toBe('web');
    expect(capturedEvent?.chatId).toBe(sessionId);
    expect(capturedEvent?.actor.actorId).toBe('web-user-operator');
    expect(capturedEvent?.message.text).toBe('Analyze repository architecture');
    expect(capturedEvent?.message.attachments).toEqual([
      {
        mimeType: 'text/markdown',
        data: 'Architecture specifications',
        fileName: 'spec.md',
      },
    ]);

    // Verify response format
    expect(response.sessionId).toBe(sessionId);
    expect(response.responseDecision?.responsePath).toBe('central-channel-runtime');

    // Verify realtime session messages received the assistant response
    const snapshot = await realtime.getResolvedSnapshot(sessionId);
    const assistantMsg = snapshot.messages.find((m) => m.role === 'assistant');
    expect(assistantMsg).toBeDefined();
    expect(assistantMsg?.content).toBe('Canonical reply via central runtime');
  });

  it('falls back gracefully if central channel runtime does not handle the turn', async () => {
    const realtime = createMockRealtimeService();
    const sessionId = realtime.createSession();

    const centralRuntimeUnmock = {
      receiveCanonicalEvent: jest.fn(async () => ({
        handled: false,
        status: 'skipped' as const,
      })),
      dispatchToAgent: jest.fn(),
      sendReply: jest.fn(),
      resolveActor: jest.fn(),
      resolveApproval: jest.fn(),
    };

    const mockRuntime = {
      projectRoot: '',
      webUserId: 'web-user-operator',
      taskManager: {} as never,
      permissionService: {} as never,
    };

    const conversationService = new WebAppConversationService({
      runtime: mockRuntime as never,
      realtime,
      getGatewaySessionTools: () => ({
        sendToSession: jest.fn(async () => ({ taskId: 'task-fallback-99' })),
      } as never),
      centralChannelRuntime: centralRuntimeUnmock,
    });

    const response = await conversationService.processChatSend({
      sessionId,
      message: 'Fallback prompt',
    });

    expect(centralRuntimeUnmock.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    expect(response.sessionId).toBe(sessionId);
    expect(response.taskId).toBe('task-fallback-99');
  });
});
