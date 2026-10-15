import childProcess from 'child_process';
import { EventEmitter } from 'events';
import net from 'net';
import {
  ZavorthNetworkDiagnosticsTool,
  normalizeProbeHost,
  probeTcpPort,
  probeTcpPorts,
} from '../../../../src/domain/ecosystem/tools/ZavorthNetworkDiagnosticsTool.js';
import { parseSerializedToolFailure } from '../../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';

/**
 * P0 security regression suite: the former port_scan/tcp_check implementation
 * interpolated LLM-controlled hosts into a `powershell -Command "..."` script
 * (command injection, HIGH). Both actions now use native net sockets only,
 * and every payload below must fail validation and return the canonical
 * failure payload without touching any subprocess.
 */
const ADVERSARIAL_HOSTS = [
  'localhost; calc.exe',
  '127.0.0.1 | whoami',
  '$(whoami)',
  '8.8.8.8" ; start calc',
  'host\nnewline',
];

/** All probes use short deadlines (<= 500ms) against 127.0.0.1 only. */
const PROBE_TIMEOUT_MS = 400;

/** Upper bound of the probe worker pool in the tool source. */
const PORT_SCAN_CONCURRENCY = 16;

type ChildProcessGuard = {
  spies: Array<ReturnType<typeof jest.spyOn>>;
  assertNoChildProcess: () => void;
};

/**
 * Install spies on every child_process spawn entry point. Any invocation
 * throws, so a regression to subprocess-based probing fails the test loudly
 * and can never launch a real shell.
 */
function installChildProcessGuards(): ChildProcessGuard {
  const forbidden = (): never => {
    throw new Error('Unexpected child_process invocation during a native network probe.');
  };
  const spies = [
    jest.spyOn(childProcess, 'exec').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'execFile').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'spawn').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'execSync').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'execFileSync').mockImplementation(forbidden),
    jest.spyOn(childProcess, 'spawnSync').mockImplementation(forbidden),
  ];
  return {
    spies,
    assertNoChildProcess: () => {
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    },
  };
}

/** Bind a throwaway TCP server on an OS-assigned ephemeral 127.0.0.1 port. */
async function listenEphemeralServer(): Promise<{ server: net.Server; port: number }> {
  const server = net.createServer(socket => {
    socket.destroy();
  });
  await new Promise<void>(resolve => {
    server.once('listening', () => resolve());
    server.listen(0, '127.0.0.1');
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Ephemeral server did not expose a numeric port.');
  }
  return { server, port: address.port };
}

/** Close the server and return its (now released) port for refused-connection probes. */
async function releaseEphemeralPort(server: net.Server): Promise<number> {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Ephemeral server did not expose a numeric port.');
  }
  const port = address.port;
  await new Promise<void>(resolve => {
    server.close(() => resolve());
  });
  return port;
}

type FakeSocketHarness = {
  socket: net.Socket;
  destroy: jest.Mock;
  setTimeoutSpy: jest.Mock;
  emitEvent: (event: string) => void;
  emitError: (code: string) => void;
};

/**
 * Deterministic socket double: no OS socket, no DNS, no network. Lets the
 * suite assert timeout/refusal/hard-failure classification and that destroy()
 * (no handle leak) runs on every settlement path.
 */
function createFakeSocket(): FakeSocketHarness {
  const emitter = new EventEmitter();
  const destroy = jest.fn();
  const setTimeoutSpy = jest.fn();
  const socket = Object.assign(emitter, { setTimeout: setTimeoutSpy, destroy }) as unknown as net.Socket;
  return {
    socket,
    destroy,
    setTimeoutSpy,
    emitEvent: (event: string) => {
      emitter.emit(event);
    },
    emitError: (code: string) => {
      emitter.emit('error', Object.assign(new Error('socket failure'), { code }));
    },
  };
}

describe('ZavorthNetworkDiagnosticsTool security (native TCP probes)', () => {
  let tool: ZavorthNetworkDiagnosticsTool;

  beforeEach(() => {
    tool = new ZavorthNetworkDiagnosticsTool();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('boundary host validation (normalizeProbeHost)', () => {
    it('accepts and trims valid hostnames and IPs', () => {
      expect(normalizeProbeHost('  127.0.0.1 ')).toBe('127.0.0.1');
      expect(normalizeProbeHost('localhost')).toBe('localhost');
      expect(normalizeProbeHost('example.com')).toBe('example.com');
      expect(normalizeProbeHost('sub.domain-1.example.com')).toBe('sub.domain-1.example.com');
      expect(normalizeProbeHost('[::1]')).toBe('::1');
      expect(normalizeProbeHost('::ffff:127.0.0.1')).toBe('::ffff:127.0.0.1');
    });

    it('rejects every shell-injection payload before any socket or shell is touched', () => {
      for (const payload of ADVERSARIAL_HOSTS) {
        expect(normalizeProbeHost(payload)).toBeNull();
      }
      expect(normalizeProbeHost('')).toBeNull();
      expect(normalizeProbeHost('   ')).toBeNull();
      expect(normalizeProbeHost('local host')).toBeNull();
    });
  });

  describe('probeTcpPort (real sockets on 127.0.0.1)', () => {
    it("detects a real open ephemeral port as 'open'", async () => {
      const { server, port } = await listenEphemeralServer();
      try {
        await expect(probeTcpPort('127.0.0.1', port, PROBE_TIMEOUT_MS)).resolves.toBe('open');
      } finally {
        server.close();
      }
    });

    it("classifies an immediate ECONNREFUSED on 127.0.0.1 as 'closed'", async () => {
      const { server } = await listenEphemeralServer();
      const closedPort = await releaseEphemeralPort(server);
      await expect(probeTcpPort('127.0.0.1', closedPort, PROBE_TIMEOUT_MS)).resolves.toBe('closed');
    });
  });

  describe('probeTcpPort (deterministic socket doubles)', () => {
    it("resolves 'timeout' and destroys the socket", async () => {
      const harness = createFakeSocket();
      const createConnectionSpy = jest.spyOn(net, 'createConnection').mockReturnValue(harness.socket);

      const pending = probeTcpPort('10.255.255.1', 9999, PROBE_TIMEOUT_MS);
      harness.emitEvent('timeout');

      await expect(pending).resolves.toBe('timeout');
      expect(harness.destroy).toHaveBeenCalledTimes(1);
      expect(harness.setTimeoutSpy).toHaveBeenCalledWith(PROBE_TIMEOUT_MS);
      expect(createConnectionSpy).toHaveBeenCalledTimes(1);
    });

    it("classifies ECONNREFUSED as 'closed' without leaking the handle", async () => {
      const harness = createFakeSocket();
      jest.spyOn(net, 'createConnection').mockReturnValue(harness.socket);

      const pending = probeTcpPort('127.0.0.1', 1, PROBE_TIMEOUT_MS);
      harness.emitError('ECONNREFUSED');

      await expect(pending).resolves.toBe('closed');
      expect(harness.destroy).toHaveBeenCalledTimes(1);
    });

    it('rejects hard failures (e.g. DNS) so callers emit the canonical payload', async () => {
      const harness = createFakeSocket();
      jest.spyOn(net, 'createConnection').mockReturnValue(harness.socket);

      const pending = probeTcpPort('nonexistent.invalid.zavorth', 80, PROBE_TIMEOUT_MS);
      harness.emitError('ENOTFOUND');

      await expect(pending).rejects.toMatchObject({ code: 'ENOTFOUND' });
      expect(harness.destroy).toHaveBeenCalledTimes(1);
    });
  });

  describe('probeTcpPorts (bounded worker pool)', () => {
    it('caps simultaneous sockets at 16 and preserves input port order', async () => {
      let active = 0;
      let maxActive = 0;
      let creationIndex = 0;
      const createConnectionSpy = jest.spyOn(net, 'createConnection').mockImplementation(() => {
        const index = creationIndex;
        creationIndex += 1;
        const harness = createFakeSocket();
        active += 1;
        maxActive = Math.max(maxActive, active);
        setImmediate(() => {
          active -= 1;
          if (index % 2 === 0) {
            harness.emitEvent('connect');
          } else {
            harness.emitError('ECONNREFUSED');
          }
        });
        return harness.socket;
      });

      const ports = Array.from({ length: 30 }, (_, i) => 20020 + i);
      const statuses = await probeTcpPorts('127.0.0.1', ports, PROBE_TIMEOUT_MS);

      expect(statuses).toEqual(ports.map((port, index) => (index % 2 === 0 ? 'open' : 'closed')));
      expect(maxActive).toBe(PORT_SCAN_CONCURRENCY);
      expect(createConnectionSpy).toHaveBeenCalledTimes(30);
    });

    it('keeps out-of-range ports in the closed bucket without opening sockets', async () => {
      const createConnectionSpy = jest.spyOn(net, 'createConnection');

      const statuses = await probeTcpPorts('127.0.0.1', [0, -5, 70000], PROBE_TIMEOUT_MS);

      expect(statuses).toEqual(['closed', 'closed', 'closed']);
      expect(createConnectionSpy).not.toHaveBeenCalled();
    });
  });

  describe('port_scan adversarial payloads (P0 hotfix proof)', () => {
    it.each(ADVERSARIAL_HOSTS)('rejects %j with the canonical payload and zero subprocesses', async (payload: string) => {
      const guard = installChildProcessGuards();

      const result = await tool.execute({ action: 'port_scan', host: payload, ports: '80,443', timeout_ms: PROBE_TIMEOUT_MS });

      const failure = parseSerializedToolFailure(result);
      expect(failure).not.toBeNull();
      expect(failure?.success).toBe(false);
      expect(failure?.code).toBe('VALIDATION_ERROR');
      guard.assertNoChildProcess();
    });
  });

  describe('tcp_check adversarial payloads (P0 hotfix proof)', () => {
    it.each(ADVERSARIAL_HOSTS)('rejects %j with the canonical payload and zero subprocesses', async (payload: string) => {
      const guard = installChildProcessGuards();

      const result = await tool.execute({ action: 'tcp_check', host: payload, port: 80, timeout_ms: PROBE_TIMEOUT_MS });

      const failure = parseSerializedToolFailure(result);
      expect(failure).not.toBeNull();
      expect(failure?.success).toBe(false);
      expect(failure?.code).toBe('VALIDATION_ERROR');
      guard.assertNoChildProcess();
    });
  });

  describe('real probe path (valid host, 127.0.0.1 only)', () => {
    it('port_scan reports the ephemeral open port with the preserved output format', async () => {
      const guard = installChildProcessGuards();
      const { server, port } = await listenEphemeralServer();
      const { server: otherServer } = await listenEphemeralServer();
      const closedPort = await releaseEphemeralPort(otherServer);
      try {
        const result = await tool.execute({
          action: 'port_scan',
          host: '127.0.0.1',
          ports: `${port},${closedPort}`,
          timeout_ms: PROBE_TIMEOUT_MS,
        });

        expect(result).toContain('Port scan for 127.0.0.1:');
        expect(result).toContain(`Open ports (1):`);
        expect(result).toContain(`  ${port} `);
        expect(result).toContain(`Closed ports (1):`);
        expect(result).toContain(`  ${closedPort} `);
        guard.assertNoChildProcess();
      } finally {
        server.close();
      }
    });

    it('port_scan closes refused ports without any subprocess', async () => {
      const guard = installChildProcessGuards();
      const { server } = await listenEphemeralServer();
      const closedPort = await releaseEphemeralPort(server);

      const result = await tool.execute({ action: 'port_scan', host: '127.0.0.1', ports: String(closedPort), timeout_ms: PROBE_TIMEOUT_MS });

      expect(result).toContain(`Port scan for 127.0.0.1:`);
      expect(result).toContain(`Open ports (0):`);
      expect(result).toContain(`Closed ports (1):`);
      expect(result).toContain(String(closedPort));
      guard.assertNoChildProcess();
    });

    it('tcp_check detects a real open ephemeral port as OPEN', async () => {
      const guard = installChildProcessGuards();
      const { server, port } = await listenEphemeralServer();
      try {
        const result = await tool.execute({ action: 'tcp_check', host: '127.0.0.1', port, timeout_ms: PROBE_TIMEOUT_MS });
        expect(result).toBe(`TCP 127.0.0.1:${port} is OPEN`);
        guard.assertNoChildProcess();
      } finally {
        server.close();
      }
    });

    it('tcp_check classifies a refused ephemeral port as CLOSED', async () => {
      const guard = installChildProcessGuards();
      const { server } = await listenEphemeralServer();
      const closedPort = await releaseEphemeralPort(server);

      const result = await tool.execute({ action: 'tcp_check', host: '127.0.0.1', port: closedPort, timeout_ms: PROBE_TIMEOUT_MS });

      expect(result).toBe(`TCP 127.0.0.1:${closedPort} is CLOSED`);
      guard.assertNoChildProcess();
    });

    it('tcp_check surfaces hard DNS failure as the canonical NETWORK_ERROR payload', async () => {
      const guard = installChildProcessGuards();
      const harness = createFakeSocket();
      jest.spyOn(net, 'createConnection').mockReturnValue(harness.socket);

      const pending = tool.execute({ action: 'tcp_check', host: 'nonexistent.invalid.zavorth', port: 80, timeout_ms: PROBE_TIMEOUT_MS });
      harness.emitError('ENOTFOUND');
      const result = await pending;

      const failure = parseSerializedToolFailure(result);
      expect(failure).not.toBeNull();
      expect(failure?.success).toBe(false);
      expect(failure?.code).toBe('NETWORK_ERROR');
      guard.assertNoChildProcess();
    });

    it('port_scan surfaces hard DNS failure as the canonical NETWORK_ERROR payload', async () => {
      const guard = installChildProcessGuards();
      const harness = createFakeSocket();
      jest.spyOn(net, 'createConnection').mockReturnValue(harness.socket);

      const pending = tool.execute({ action: 'port_scan', host: 'nonexistent.invalid.zavorth', ports: '80,443', timeout_ms: PROBE_TIMEOUT_MS });
      harness.emitError('ENOTFOUND');
      const result = await pending;

      const failure = parseSerializedToolFailure(result);
      expect(failure).not.toBeNull();
      expect(failure?.success).toBe(false);
      expect(failure?.code).toBe('NETWORK_ERROR');
      guard.assertNoChildProcess();
    });
  });
});
