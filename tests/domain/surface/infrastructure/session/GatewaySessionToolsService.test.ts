import { GatewaySessionToolsService } from '../../../../../src/domain/surface/infrastructure/session/GatewaySessionToolsService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('GatewaySessionToolsService', () => {
  it('blocks send when the before_send hook vetoes the operation', async () => {
    const sendToSession = jest.fn();
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: event !== 'session.before_send' ? true : false,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 1,
    }));
    const service = new GatewaySessionToolsService(asPartial({}), {
      channelRouterService: asPartial({
        canSendSessions: () => true,
        canSpawn: () => true,
        listSessions: jest.fn(),
        sendToSession,
        spawnSession: jest.fn(),
      }),
      sessionReadModelService: asPartial({
        buildSnapshot: jest.fn(),
      }),
      hookPipelineService: asPartial({
        run,
      }),
    });

    await expect(
      service.sendToSession({
        userId: 'user-1',
        platform: 'web',
        chatId: 'web:session-1',
        sessionId: 'session-1',
        text: 'continue',
      }),
    ).rejects.toThrow('A hook blocked sending to this session.');

    expect(sendToSession).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs after_send with taskId from the router result', async () => {
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: true,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 0,
    }));
    const service = new GatewaySessionToolsService(asPartial({}), {
      channelRouterService: asPartial({
        canSendSessions: () => true,
        canSpawn: () => true,
        listSessions: jest.fn(),
        sendToSession: jest.fn(async () => ({
          ok: true,
          taskId: 'task-321',
          chatId: 'web:session-1',
          sessionId: 'session-1',
          platform: 'web',
          snapshot: null,
        })),
        spawnSession: jest.fn(),
      }),
      sessionReadModelService: asPartial({
        buildSnapshot: jest.fn(),
      }),
      hookPipelineService: asPartial({
        run,
      }),
    });

    const result = await service.sendToSession({
      userId: 'user-1',
      platform: 'web',
      chatId: 'web:session-1',
      sessionId: 'session-1',
      text: 'continue',
    });

    expect(result.taskId).toBe('task-321');
    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        event: 'session.before_send',
        context: expect.objectContaining({
          userId: 'user-1',
          sessionId: 'session-1',
          textLength: 8,
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        event: 'session.after_send',
        context: expect.objectContaining({
          taskId: 'task-321',
          ok: true,
        }),
      }),
    );
  });

  it('runs before and after spawn without changing the router result', async () => {
    const spawnResult = {
      ok: false,
      platform: 'desktop',
      sessionId: null,
      chatId: null,
      sourceUserId: null,
      runtimeUserId: 'user-1',
      handoffCommand: '/task continuar sessao desktop',
    };
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: true,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 0,
    }));
    const service = new GatewaySessionToolsService(asPartial({}), {
      channelRouterService: asPartial({
        canSendSessions: () => true,
        canSpawn: () => true,
        listSessions: jest.fn(),
        sendToSession: jest.fn(),
        spawnSession: jest.fn(async () => spawnResult),
      }),
      sessionReadModelService: asPartial({
        buildSnapshot: jest.fn(),
      }),
      hookPipelineService: asPartial({
        run,
      }),
    });

    const result = await service.spawnSession({
      userId: 'user-1',
      platform: 'desktop',
    });

    expect(result).toEqual(spawnResult);
    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        event: 'session.before_spawn',
        context: expect.objectContaining({
          userId: 'user-1',
          platform: 'desktop',
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        event: 'session.after_spawn',
        context: expect.objectContaining({
          platform: 'desktop',
          sessionId: null,
          ok: false,
        }),
      }),
    );
  });

  it('exposes listSessionsSummary and readHistoryFast through the canonical read model', () => {
    const listSessionsSummary = jest.fn(() => ({
      generatedAt: '2026-04-05T12:00:00.000Z',
      runtimeUserId: 'user-1',
      total: 3,
      visible: 2,
    }));
    const buildSnapshotFast = jest.fn(() => ({
      chatId: 'web:session-1',
      sessionId: 'session-1',
      runtimeUserId: 'user-1',
    }));
    const service = new GatewaySessionToolsService(
      asPartial({
        listSessionsSummary,
      }),
      {
        sessionReadModelService: asPartial({
          buildSnapshotFast,
        }),
        channelRouterService: asPartial({
          canSendSessions: () => true,
          canSpawn: () => true,
          listSessions: jest.fn(),
          sendToSession: jest.fn(),
          spawnSession: jest.fn(),
        }),
      },
    );

    const summary = service.listSessionsSummary({
      userId: 'user-1',
      limit: 5,
    });
    const history = service.readHistoryFast({
      userId: 'user-1',
      sessionId: 'session-1',
      chatId: 'web:session-1',
    });

    expect(listSessionsSummary).toHaveBeenCalledWith({
      userId: 'user-1',
      limit: 5,
    });
    expect(buildSnapshotFast).toHaveBeenCalledWith({
      userId: 'user-1',
      sessionId: 'session-1',
      chatId: 'web:session-1',
    });
    expect(summary).toEqual(
      expect.objectContaining({
        total: 3,
        visible: 2,
      }),
    );
    expect(history).toEqual(
      expect.objectContaining({
        sessionId: 'session-1',
      }),
    );
  });

  it('blocks spawn when the before_spawn hook vetoes the operation', async () => {
    const spawnSession = jest.fn();
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: event !== 'session.before_spawn' ? true : false,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 1,
    }));
    const service = new GatewaySessionToolsService(asPartial({}), {
      channelRouterService: asPartial({
        canSendSessions: () => true,
        canSpawn: () => true,
        listSessions: jest.fn(),
        sendToSession: jest.fn(),
        spawnSession,
      }),
      sessionReadModelService: asPartial({
        buildSnapshot: jest.fn(),
      }),
      hookPipelineService: asPartial({
        run,
      }),
    });

    await expect(
      service.spawnSession({
        userId: 'user-1',
        platform: 'web',
      }),
    ).rejects.toThrow('A hook blocked spawning the derived session.');

    expect(spawnSession).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
