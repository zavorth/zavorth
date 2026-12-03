import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { SandboxProcessRuntime } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxProcessRuntime.js';
import { SandboxPolicyService } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService.js';
import { CanvasEgressGuardService } from '../../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import { GlassBoxTraceService } from '../../../../../src/domain/observability/application/GlassBoxTraceService.js';

class MockChildProcess extends EventEmitter {
  public pid = 12345;
  public killed = false;

  public kill(signal?: NodeJS.Signals | number): boolean {
    this.killed = true;
    this.emit('exit', 0, signal);
    return true;
  }
}

describe('SandboxProcessRuntime Suite (Wave 9 / P8 / G3)', () => {
  let policyService: SandboxPolicyService;
  let egressGuard: CanvasEgressGuardService;
  let traceService: GlassBoxTraceService;
  let mockProcess: MockChildProcess;
  let runtime: SandboxProcessRuntime;

  beforeEach(() => {
    policyService = new SandboxPolicyService();
    egressGuard = new CanvasEgressGuardService();
    traceService = new GlassBoxTraceService();
    mockProcess = new MockChildProcess();

    runtime = new SandboxProcessRuntime({
      policyService,
      egressGuard,
      traceService,
      spawnRunner: (() => mockProcess as unknown as ChildProcess) as never,
      // The mock process never binds a socket; readiness is stubbed while the
      // real default probe stays a fail-closed TCP connection in production.
      probeServerReady: async () => true,
    });
  });

  afterEach(async () => {
    await runtime.teardownAll();
  });

  describe('execute', () => {
    it('executes one-shot requests cleanly with container security level', async () => {
      const result = await runtime.execute({
        code: 'console.log("hello")',
        language: 'javascript',
      });

      expect(result.exitCode).toBe(0);
      expect(result.securityLevel).toBe('container');
      expect(result.runtime).toBe('SandboxProcessRuntime');
    });
  });

  describe('Safety Preconditions & Policy Enforcement', () => {
    it('rejects serve request when user approval is missing', async () => {
      await expect(
        runtime.serve({
          sessionId: 'sess-no-approval',
          command: 'npm run dev',
          port: 5173,
          workspaceDir: process.cwd(),
          userApproved: false,
        }),
      ).rejects.toThrow('Explicit user approval is required');

      const traces = traceService.list();
      expect(traces.some((t) => t.kind === 'sandbox' && t.status === 'blocked')).toBe(true);
    });

    it('rejects serve request on a disallowed or database port', async () => {
      await expect(
        runtime.serve({
          sessionId: 'sess-db-port',
          command: 'npm run dev',
          port: 5432,
          workspaceDir: process.cwd(),
          userApproved: true,
        }),
      ).rejects.toThrow('outside the allowed non-privileged unreserved port range');
    });

    it('rejects serve request attempting to bind to 0.0.0.0', async () => {
      await expect(
        runtime.serve({
          sessionId: 'sess-wildcard',
          command: 'npm run dev',
          port: 5173,
          host: '0.0.0.0' as never,
          workspaceDir: process.cwd(),
          userApproved: true,
        }),
      ).rejects.toThrow('Publish host must be bound to 127.0.0.1 only');
    });
  });

  describe('Server Lifecycle & Governance', () => {
    it('successfully starts a sandboxed server bound strictly to 127.0.0.1 with 30-min TTL', async () => {
      const server = await runtime.serve({
        sessionId: 'sess-app-alpha',
        command: 'node server.js',
        port: 49300,
        workspaceDir: process.cwd(),
        userApproved: true,
      });

      expect(server.sessionId).toBe('sess-app-alpha');
      expect(server.host).toBe('127.0.0.1');
      expect(server.port).toBe(49300);
      expect(server.proxyUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      expect(server.proxyUrl).not.toBe(server.url);
      expect(server.status).toBe('running');
      expect(server.pid).toBe(12345);

      // Verify audit trace emitted with 'sandbox' kind
      const traces = traceService.list();
      const sandboxTraces = traces.filter((t) => t.kind === 'sandbox');
      expect(sandboxTraces.length).toBeGreaterThanOrEqual(2);
      expect(sandboxTraces.some((t) => t.status === 'success')).toBe(true);
    });

    it('allocates allowed proxyPort avoiding sensitive database port collisions (e.g. 5432)', async () => {
      const server = await runtime.serve({
        sessionId: 'sess-app-postgres-edge',
        command: 'node server.js',
        port: 4432, // 4432 + 1000 = 5432 (Postgres, blocked)
        workspaceDir: process.cwd(),
        userApproved: true,
      });

      expect(server.port).toBe(4432);
      expect(server.proxyUrl).not.toBe('http://127.0.0.1:5432');
      const proxyPort = Number(new URL(server.proxyUrl).port);
      expect(policyService.isPortAllowed(proxyPort)).toBe(true);
      expect(proxyPort).not.toBe(4432);
      expect(proxyPort).not.toBe(5432);
    });

    it('manually stops a running server and cleans up resources', async () => {
      await runtime.serve({
        sessionId: 'sess-app-beta',
        command: 'node server.js',
        port: 49310,
        workspaceDir: process.cwd(),
        userApproved: true,
      });

      expect(runtime.getServer('sess-app-beta')?.status).toBe('running');

      const stopped = await runtime.stopServe('sess-app-beta');
      expect(stopped).toBe(true);
      expect(mockProcess.killed).toBe(true);
      expect(runtime.getServer('sess-app-beta')).toBeNull();

      const traces = traceService.list();
      expect(traces.some((t) => t.title.includes('Server Stopped'))).toBe(true);
    });

    it('lists all active sandboxed servers accurately', async () => {
      await runtime.serve({
        sessionId: 'sess-srv-1',
        command: 'node s1.js',
        port: 49320,
        workspaceDir: process.cwd(),
        userApproved: true,
      });

      await runtime.serve({
        sessionId: 'sess-srv-2',
        command: 'node s2.js',
        port: 49330,
        workspaceDir: process.cwd(),
        userApproved: true,
      });

      const list = runtime.listActiveServers();
      expect(list.length).toBe(2);
      expect(list.map((s) => s.sessionId)).toEqual(expect.arrayContaining(['sess-srv-1', 'sess-srv-2']));
    });

    it('automatically tears down server when TTL expires', async () => {
      await runtime.serve({
        sessionId: 'sess-ttl-test',
        command: 'node expire.js',
        port: 49340,
        workspaceDir: process.cwd(),
        userApproved: true,
        ttlMs: 25, // 25ms test TTL
      });

      expect(runtime.getServer('sess-ttl-test')?.status).toBe('running');

      // Wait for TTL expiration
      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(runtime.getServer('sess-ttl-test')).toBeNull();
      expect(mockProcess.killed).toBe(true);

      const traces = traceService.list();
      expect(traces.some((t) => t.title.includes('Server Expired'))).toBe(true);
    });
  });
});
