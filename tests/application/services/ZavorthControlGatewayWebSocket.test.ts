import { once } from 'events';
import { WebSocket } from 'ws';
import { config } from '../../../src/shared/config/index.js';
import { ZavorthControlService } from '../../../src/application/services/ZavorthControlService.js';
import { createTestLogRepo } from '../../helpers/testLogRepoUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



async function waitForZavorthControlSocketMessage(
  messages: Array<Record<string, unknown>>,
  matcher: (payload: Record<string, unknown>) => boolean,
  timeoutMs: number = 45_000,
): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const match = messages.find(matcher);
    if (match) {
      return match;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Mensagem esperada nao chegou a tempo na zavorthControl WebSocket.');
}

// Real HTTP servers boot in these suites; give them room beyond the 5s default.
jest.setTimeout(60_000);

describe('ZavorthControlService gateway websocket', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
  });

  it('upgrades the zavorthControl to the canonical gateway websocket control plane', async () => {
    config.zavorthWebAuthToken = 'zavorthControl-gateway-secret';
    const service = new ZavorthControlService(createTestLogRepo());
    const messages: Array<Record<string, unknown>> = [];
    let client: WebSocket | null = null;

    try {
      service.attachChatRuntime(asPartial({
        permissionService: asPartial({
          listRequests: jest.fn().mockResolvedValue([]),
        }),
        taskManager: asPartial({
          getRecentTasks: jest.fn(() => []),
          getRecentTasksByChat: jest.fn(() => []),
          getTask: jest.fn(() => null),
        }),
        parser: asPartial({
          parse: jest.fn(),
        }),
        taskOrchestrationController: asPartial({
          handleTaskMessage: jest.fn(),
        }),
        permissionController: asPartial({
          resolvePermissionReference: jest.fn(),
          shortPermissionId: jest.fn(),
          handlePermissionCallback: jest.fn(),
          handleApproval: jest.fn(),
          handleRejection: jest.fn(),
          formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
        }),
        hostIdentityService: asPartial({
          getStatus: jest.fn(() => ({
            authorized: true,
            firstRun: false,
            currentFingerprint: 'host-current',
            storedFingerprint: 'host-current',
          })),
        }),
        webUserId: 'zavorthControl-web-user',
      }));
      await service.start();
      const query = new URLSearchParams({
        token: 'zavorthControl-gateway-secret',
        sessionId: 'zavorthControl-ws-1',
        replay: 'state',
      });
      const websocketUrl = `${service.getUrl().replace(/^http/i, 'ws')}/api/domain/surface/web/gateway/ws?${query.toString()}`;
      client = new WebSocket(websocketUrl, { headers: { 'x-zavorth-token': 'zavorthControl-gateway-secret' } });
      client.on('message', (payload) => {
        messages.push(JSON.parse(payload.toString()));
      });

      await once(client, 'open');

      const ready = await waitForZavorthControlSocketMessage(messages, (payload) => payload.type === 'ready');
      const runtime = await waitForZavorthControlSocketMessage(messages, (payload) => payload.type === 'runtime');
      const hydrate = await waitForZavorthControlSocketMessage(messages, (payload) => payload.type === 'hydrate');

      expect(ready).toEqual(
        expect.objectContaining({
          sessionId: 'zavorthControl-ws-1',
          controlPlane: expect.objectContaining({
            preferredTransport: 'ws',
            websocketPath: '/api/domain/surface/web/gateway/ws',
          }),
        }),
      );
      expect(runtime).toEqual(
        expect.objectContaining({
          payload: expect.objectContaining({
            controlPlane: expect.objectContaining({
              preferredTransport: 'ws',
            }),
          }),
        }),
      );
      expect(hydrate).toEqual(
        expect.objectContaining({
          replayMode: 'state',
          state: expect.objectContaining({
            snapshot: expect.objectContaining({
              sessionId: 'zavorthControl-ws-1',
            }),
          }),
        }),
      );

      client.send(JSON.stringify({ id: 'state-1', method: 'session.state' }));
      const stateResponse = await waitForZavorthControlSocketMessage(
        messages,
        (payload) => payload.type === 'response' && payload.id === 'state-1',
      );
      expect(stateResponse).toEqual(
        expect.objectContaining({
          ok: true,
          result: expect.objectContaining({
            snapshot: expect.objectContaining({
              sessionId: 'zavorthControl-ws-1',
            }),
          }),
        }),
      );
    } finally {
      if (client) {
        const closePromise = client.readyState === WebSocket.CLOSED
          ? Promise.resolve()
          : once(client, 'close').then(() => undefined).catch(() => undefined);
        client.close();
        await closePromise;
      }
      await service.stopAsync();
    }
  }, 120000);
});
