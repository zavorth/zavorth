import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  computeReconnectDelay,
  withMcpReconnect,
  type McpReconnectPolicy,
} from '../../../../src/domain/ecosystem/mcp/McpTransportFactory.js';
import { McpClientManager, type McpManagerSpec } from '../../../../src/domain/ecosystem/mcp/McpClientManager.js';

const DETERMINISTIC_POLICY: McpReconnectPolicy = {
  enabled: true,
  initialDelayMs: 100,
  maxDelayMs: 5_000,
  maxAttempts: 6,
  jitterRatio: 0,
};

describe('MCP transport resilience (F5-3): backoff math', () => {
  it('grows the delay exponentially and caps it at maxDelayMs', () => {
    expect(computeReconnectDelay(DETERMINISTIC_POLICY, 0)).toBe(100);
    expect(computeReconnectDelay(DETERMINISTIC_POLICY, 1)).toBe(200);
    expect(computeReconnectDelay(DETERMINISTIC_POLICY, 2)).toBe(400);
    expect(computeReconnectDelay(DETERMINISTIC_POLICY, 3)).toBe(800);
    expect(computeReconnectDelay(DETERMINISTIC_POLICY, 10)).toBe(5_000);
  });

  it('keeps jittered delays within the jitter bounds and never negative', () => {
    const policy: McpReconnectPolicy = { ...DETERMINISTIC_POLICY, jitterRatio: 0.3 };
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const delay = computeReconnectDelay(policy, attempt);
      const base = Math.min(policy.maxDelayMs, policy.initialDelayMs * 2 ** attempt);
      expect(delay).toBeGreaterThanOrEqual(Math.max(0, base * 0.7));
      expect(delay).toBeLessThanOrEqual(base * 1.3);
      expect(Number.isFinite(delay)).toBe(true);
    }
  });

  it('honors attempt 0 as the initial delay and clamps at zero floor', () => {
    const zeroFloor: McpReconnectPolicy = { ...DETERMINISTIC_POLICY, initialDelayMs: 0, jitterRatio: 0.5 };
    expect(computeReconnectDelay(zeroFloor, 0)).toBeGreaterThanOrEqual(0);
  });
});

describe('MCP transport resilience (F5-3): reconnect wrapper', () => {
  it('retries transient failures and propagates the first success', async () => {
    let attempts = 0;
    const observed: number[] = [];
    const result = await withMcpReconnect(
      { ...DETERMINISTIC_POLICY, initialDelayMs: 1, maxDelayMs: 2, maxAttempts: 3 },
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error('transient');
        return 'recovered';
      },
      (attempt) => observed.push(attempt),
    );

    expect(result).toBe('recovered');
    expect(attempts).toBe(3);
    expect(observed).toEqual([0, 1]);
  });

  it('exhausts the budget and rethrows the last failure', async () => {
    let attempts = 0;
    await expect(
      withMcpReconnect(
        { ...DETERMINISTIC_POLICY, initialDelayMs: 1, maxDelayMs: 1, maxAttempts: 2 },
        async () => {
          attempts += 1;
          throw new Error(`permanent-${attempts}`);
        },
      ),
    ).rejects.toThrow('permanent-3');
    expect(attempts).toBe(3);
  });
});

/**
 * Counting transport double: records every created instance so the test can
 * prove that every failed pair is destroyed (close called) and that only the
 * live pair survives — zero socket/listener accumulation.
 */
function buildTransportFarm(failuresBeforeSuccess: number): {
  createForSpec: () => Promise<Transport>;
  createdCount: () => number;
  startAttempts: () => number;
  closeAttempts: () => number;
  liveTransports: () => number;
} {
  let created = 0;
  let started = 0;
  let closed = 0;
  let remaining = failuresBeforeSuccess;
  const instances: Array<{ id: number; closeCalls: number }> = [];

  return {
    createForSpec: async () => {
      created += 1;
      const id = created;
      instances.push({ id, closeCalls: 0 });
      const transport = {
        start: async (): Promise<void> => {
          started += 1;
          if (remaining > 0) {
            remaining -= 1;
            throw new Error('connection dropped');
          }
        },
        close: async (): Promise<void> => {
          closed += 1;
          instances[id - 1].closeCalls += 1;
        },
        send: async (): Promise<void> => {
          throw new Error('transport double never completes a protocol exchange');
        },
        onclose: null,
        onerror: null,
        onmessage: null,
      } as unknown as Transport;
      return transport;
    },
    createdCount: () => created,
    startAttempts: () => started,
    closeAttempts: () => closed,
    liveTransports: () => instances.filter((entry) => entry.closeCalls === 0).length,
  };
}

describe('MCP transport resilience (F5-3): manager lifecycle under repeated drops', () => {
  it('rebuilds fresh pairs per attempt and destroys every pair including half-open ones (zero leaks)', async () => {
    const farm = buildTransportFarm(2);
    const spec: McpManagerSpec = {
      id: 'flaky-remote',
      transport: 'streamable-http',
      url: 'https://mcp.example.com/mcp',
    };
    const manager = new McpClientManager(spec, {
      transportFactory: { create: farm.createForSpec },
      reconnectPolicy: { enabled: true, initialDelayMs: 1, maxDelayMs: 2, maxAttempts: 2, jitterRatio: 0 },
    });

    // Attempt 1 and 2 drop during start; attempt 3 starts but its protocol
    // exchange never completes (the double's send throws), so the connect
    // rejects at handshake level. The lifecycle invariants still hold: three
    // fresh pairs were built and EVERY one was destroyed — including the
    // half-open pair whose start succeeded but handshake failed.
    await expect(manager.connect({} as never)).rejects.toThrow(
      'transport double never completes a protocol exchange',
    );

    expect(farm.createdCount()).toBe(3);
    expect(farm.startAttempts()).toBe(3);
    // Failed starts (2) + the half-open handshake failure (1) all destroyed.
    // The half-open pair may be closed twice (SDK internal cleanup + our
    // best-effort teardown — idempotent), so the invariant is ZERO live.
    expect(farm.closeAttempts()).toBeGreaterThanOrEqual(3);
    expect(farm.liveTransports()).toBe(0);

    // No pair is left wired into the manager: the probe reports never-connected.
    const health = await manager.healthCheck();
    expect(health.status).toBe('offline');
    expect(health.error).toBe('never connected');

    // Idempotent disconnect over a dead manager: safe, no new close calls.
    await expect(manager.disconnect()).resolves.toBeUndefined();
    expect(farm.liveTransports()).toBe(0);
  });

  it('leaves no orphan when the very first attempt fails and the budget exhausts', async () => {
    const farm = buildTransportFarm(Number.MAX_SAFE_INTEGER);
    const manager = new McpClientManager(
      { id: 'dead-remote', transport: 'sse', url: 'https://mcp.example.com/sse' },
      {
        transportFactory: { create: farm.createForSpec },
        reconnectPolicy: { enabled: true, initialDelayMs: 1, maxDelayMs: 1, maxAttempts: 2, jitterRatio: 0 },
      },
    );

    await expect(manager.connect({} as never)).rejects.toThrow('connection dropped');

    expect(farm.createdCount()).toBe(3);
    expect(farm.startAttempts()).toBe(3);
    // Every created transport was destroyed: zero leaked sockets.
    expect(farm.closeAttempts()).toBe(3);
    expect(farm.liveTransports()).toBe(0);
  });
});
