import { SharedSurfaceSessionNodeCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceSessionNodeCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceSessionNodeCommandPack', () => {
  it('routes /sessionsend through the extracted pack', async () => {
    const sessionPlaneService = {
      renderOverviewReport: jest.fn(),
      renderHistoryReport: jest.fn(),
      sendToSession: jest.fn(async () => ({
        platform: 'web',
        chatId: 'web:session-2',
        sessionId: 'session-2',
        taskId: 'task-123',
        snapshot: {
          handoff: {
            operatorSummary: 'Handoff pronto para continuar.',
          },
        },
      })),
      spawnSession: jest.fn(),
    };
    const pack = new SharedSurfaceSessionNodeCommandPack({
      sessionPlaneService: asPartial(sessionPlaneService),
      nodeMeshService: asPartial({ buildSnapshot: jest.fn() }),
      nodeDeviceProfiles: asPartial({
        listProfiles: jest.fn(),
        describeProfile: jest.fn(),
        resolveProfile: jest.fn(),
        normalizeProfileId: jest.fn(),
      }),
      nodeCapabilities: asPartial({ listCatalog: jest.fn() }),
      nodePairingService: asPartial({ createPairingDraft: jest.fn() }),
      nodeInvokeService: asPartial({ invoke: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/sessionsend web:session-2 -- continue o plano',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/sessionsend', 'web:session-2 -- continue o plano');

    expect(handled).toBe(true);
    expect(sessionPlaneService.sendToSession).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'web',
        chatId: 'web:session-2',
        sessionId: 'session-2',
        text: 'continue o plano',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Message dispatched to the session.'));
  });

  it('accepts natural sessionsend without -- separator', async () => {
    const sessionPlaneService = {
      renderOverviewReport: jest.fn(),
      renderHistoryReport: jest.fn(),
      sendToSession: jest.fn(async () => ({
        platform: 'web',
        chatId: 'web:session-2',
        sessionId: 'session-2',
        taskId: 'task-456',
        snapshot: null,
      })),
      spawnSession: jest.fn(),
    };
    const pack = new SharedSurfaceSessionNodeCommandPack({
      sessionPlaneService: asPartial(sessionPlaneService),
      nodeMeshService: asPartial({ buildSnapshot: jest.fn() }),
      nodeDeviceProfiles: asPartial({
        listProfiles: jest.fn(),
        describeProfile: jest.fn(),
        resolveProfile: jest.fn(),
        normalizeProfileId: jest.fn(),
      }),
      nodeCapabilities: asPartial({ listCatalog: jest.fn() }),
      nodePairingService: asPartial({ createPairingDraft: jest.fn() }),
      nodeInvokeService: asPartial({ invoke: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/sessionsend web:session-2 continue o plano',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    await pack.maybeHandle(asPartial(ctx), '/sessionsend', 'web:session-2 continue o plano');

    expect(sessionPlaneService.sendToSession).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'continue o plano',
        chatId: 'web:session-2',
      }),
    );
  });

  it('accepts free-text sessionsend without -- separator', async () => {
    const sessionPlaneService = {
      renderOverviewReport: jest.fn(),
      renderHistoryReport: jest.fn(),
      sendToSession: jest.fn(async () => ({
        platform: 'web',
        chatId: 'web:session-2',
        sessionId: 'session-2',
        taskId: 'task-123',
        snapshot: { handoff: { operatorSummary: 'ok' } },
      })),
      spawnSession: jest.fn(),
    };
    const pack = new SharedSurfaceSessionNodeCommandPack({
      sessionPlaneService: asPartial(sessionPlaneService),
      nodeMeshService: asPartial({ buildSnapshot: jest.fn() }),
      nodeDeviceProfiles: asPartial({
        listProfiles: jest.fn(),
        describeProfile: jest.fn(),
        resolveProfile: jest.fn(),
        normalizeProfileId: jest.fn(),
      }),
      nodeCapabilities: asPartial({ listCatalog: jest.fn() }),
      nodePairingService: asPartial({ createPairingDraft: jest.fn() }),
      nodeInvokeService: asPartial({ invoke: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/sessionsend web:session-2 continue o plano',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    await pack.maybeHandle(asPartial(ctx), '/sessionsend', 'web:session-2 continue o plano');

    expect(sessionPlaneService.sendToSession).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'continue o plano',
        chatId: 'web:session-2',
      }),
    );
  });

  it('spawns a session from free platform text', async () => {
    const spawnSession = jest.fn(async () => ({
      ok: true,
      platform: 'telegram',
      sessionId: 'spawn-1',
      chatId: 'telegram:spawn-1',
      runtimeUserId: 'telegram-user',
      handoffCommand: '/sessions telegram:spawn-1',
    }));
    const pack = new SharedSurfaceSessionNodeCommandPack({
      sessionPlaneService: asPartial({
        renderOverviewReport: jest.fn(),
        renderHistoryReport: jest.fn(),
        sendToSession: jest.fn(),
        spawnSession,
      }),
      nodeMeshService: asPartial({ buildSnapshot: jest.fn() }),
      nodeDeviceProfiles: asPartial({
        listProfiles: jest.fn(),
        describeProfile: jest.fn(),
        resolveProfile: jest.fn(),
        normalizeProfileId: jest.fn(),
      }),
      nodeCapabilities: asPartial({ listCatalog: jest.fn() }),
      nodePairingService: asPartial({ createPairingDraft: jest.fn() }),
      nodeInvokeService: asPartial({ invoke: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/sessionspawn telegram',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    await pack.maybeHandle(asPartial(ctx), '/sessionspawn', 'telegram');

    expect(spawnSession).toHaveBeenCalledWith({ userId: 'telegram-user', platform: 'telegram' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Derived session opened'));
  });

  it('renders /nodes queue using the extracted pack', async () => {
    const pack = new SharedSurfaceSessionNodeCommandPack({
      sessionPlaneService: null,
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          narrative: {
            headline: 'Node Mesh ativo',
            operatorSummary: 'Dois nodes pareados.',
          },
          summary: {
            total: 2,
            paired: 2,
            pending: 0,
            online: 1,
          },
          selected: {
            label: 'Oracle Node',
          },
          selectedActivity: {
            nodeId: 'oracle-node',
            narrative: {
              headline: 'Fila com uma invocacao.',
              operatorSummary: 'Uma invocacao aguardando claim.',
            },
            summary: {
              pending: 1,
              claimed: 0,
              recent: 0,
              completedRecently: 0,
            },
            activeInvocations: [
              {
                capabilityId: 'system.run',
                status: 'pending',
                resultSummary: 'aguardando agente',
              },
            ],
            recentInvocations: [],
          },
          suggestedActions: [],
        })),
      }),
      nodeDeviceProfiles: asPartial({
        listProfiles: jest.fn(),
        describeProfile: jest.fn(),
        resolveProfile: jest.fn(),
        normalizeProfileId: jest.fn(),
      }),
      nodeCapabilities: asPartial({ listCatalog: jest.fn() }),
      nodePairingService: asPartial({ createPairingDraft: jest.fn() }),
      nodeInvokeService: asPartial({ invoke: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/nodes queue oracle-node',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/nodes', 'queue oracle-node');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Node Mesh queue'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('system.run (pending) :: aguardando agente'));
  });
});
