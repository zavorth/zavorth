import { ZavorthGatewayControlSocketService } from '../../../../src/domain/gateway/application/ZavorthGatewayControlSocketService.js';
import { SchedulerService } from '../../../../src/domain/execution/application/services/SchedulerService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Minimal WebSocket double: records every frame sent through it. */
function buildClient(readyState = 1) {
  return {
    readyState,
    OPEN: 1,
    sent: [] as string[],
    send: jest.fn(function (this: { sent: string[] }, text: string) {
      this.sent.push(text);
    }),
    close: jest.fn(),
  };
}

describe('ZavorthGatewayControlSocketService.broadcastGatewayEvent', () => {
  it('broadcasts a cron.changed signal in the JSON-RPC wire the desktop parses', () => {
    const service = new ZavorthGatewayControlSocketService();
    // Prime the WebSocketServer so broadcastGatewayEvent has clients.
    const client1 = buildClient();
    const client2 = buildClient();
    const closedClient = buildClient(3); // CLOSING
    // Inject the wss mock via the public API surface: handleUpgrade primes
    // the server instance, then we seed clients directly.
    (asPartial(service)).ensureNoServerInstance();
    const wss = (asPartial(service)).wss as unknown as { clients: Set<unknown> };
    wss.clients = new Set([client1, client2, closedClient]);

    service.broadcastGatewayEvent({ type: 'cron.changed' });

    // Every OPEN client receives the JSON-RPC notification frame â€” the
    // exact wire format JsonRpcRequestChannel.handleFrame dispatches to the
    // desktop's event hub (method: 'event' â†’ onEvent â†’ lifecycle.ts).
    expect(client1.send).toHaveBeenCalledTimes(1);
    const frame = JSON.parse(client1.sent[0]) as { method: string; params: { type: string } };
    expect(frame.method).toBe('event');
    expect(frame.params.type).toBe('cron.changed');

    expect(client2.send).toHaveBeenCalledTimes(1);
    // A closing client is never written to.
    expect(closedClient.send).not.toHaveBeenCalled();
  });

  it('does nothing when no WebSocket server exists', () => {
    const service = new ZavorthGatewayControlSocketService();
    // No handleUpgrade was called, so wss is null â€” broadcast is a no-op.
    expect(() => service.broadcastGatewayEvent({ type: 'cron.changed' })).not.toThrow();
  });
});

describe('engine change signal wiring', () => {
  it('a task mutation fires the change listener the composition broadcasts on', () => {
    const stored = new Map<string, Record<string, unknown>>();
    const repo = asPartial({
      listActiveTasks: jest.fn().mockReturnValue([]),
      getTask: jest.fn().mockImplementation((id: string) => stored.get(id) ?? null),
      listTasks: jest.fn().mockReturnValue([]),
      updateLastRun: jest.fn(),
      createTask: jest.fn().mockImplementation((task: Record<string, unknown>) => {
        stored.set(String(task.id), task);
      }),
      updateStatus: jest.fn(),
      deleteTask: jest.fn().mockImplementation((id: string) => stored.delete(id)),
    });
    const service = new SchedulerService(repo, {});
    const changes: number[] = [];
    service.registerChangeListener(() => changes.push(changes.length));

    const task = service.scheduleTask(
      'check the deploy',
      JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
      'u1',
      {},
    );
    expect(changes).toHaveLength(1);

    service.removeTask(task.id);
    expect(changes).toHaveLength(2);
  });
});
