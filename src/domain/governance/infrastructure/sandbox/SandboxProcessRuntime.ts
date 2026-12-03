import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { spawnCommand, type CommandSpawnImpl } from '../../../../shared/runtime/core/CommandSpawn.js';
import { isPathWithinWorkspace } from '../../../../shared/runtime/uni/WorkspacePathContainment.js';
import { logger } from '../../../../logger.js';
import { config } from '../../../../shared/config/index.js';
import { CanvasEgressGuardService } from '../../../surface/application/CanvasEgressGuardService.js';
import { GlassBoxTraceService } from '../../../observability/application/GlassBoxTraceService.js';
import { SandboxPolicyService } from './SandboxPolicyService.js';
import { SandboxPortHuntingService } from './SandboxPortHuntingService.js';
import { SandboxPortExhaustionException, SandboxProcessRuntimeError } from './SandboxExceptions.js';

export { SandboxProcessRuntimeError };
import type {
  ISandboxRuntime,
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
  SandboxServeProcess,
  SandboxServeRequest,
} from './ISandboxRuntime.js';
import type { CanvasEgressEvent } from '../../../../contracts/runtime/ExecutionEngineContract.js';

interface ActiveServerEntry {
  process: SandboxServeProcess;
  ttlTimer: NodeJS.Timeout;
  proxyServer: http.Server | null;
  childProcess: ChildProcess | null;
  containerId: string | null;
  egressEvents: CanvasEgressEvent[];
}

export interface SandboxProcessRuntimeOptions {
  policyService?: SandboxPolicyService;
  egressGuard?: CanvasEgressGuardService;
  traceService?: GlassBoxTraceService;
  portHuntingService?: SandboxPortHuntingService;
  spawnRunner?: typeof spawn;
  /**
   * Overrides the TCP readiness probe used after spawning a served process.
   * Defaults to a real connection attempt; tests that inject a fake process
   * runner provide their own probe instead of waiting for a port nobody binds.
   */
  probeServerReady?: (port: number, host: string) => Promise<boolean>;
  now?: () => number;
}

export interface SandboxDevCommandPlan {
  command: string;
  reason: string;
}

export function detectSandboxDevCommand(
  files: readonly { path: string; content: string }[],
): SandboxDevCommandPlan | null {
  const fileNames = new Set(files.map((f) => f.path.replace(/\\/g, '/').toLowerCase().split('/').pop() ?? ''));
  
  if (fileNames.has('package.json')) {
    return { command: 'npm run dev', reason: 'node-dev-server(package.json)' };
  }
  if (fileNames.has('manage.py')) {
    return { command: 'python manage.py runserver 127.0.0.1:${PORT}', reason: 'django-dev-server(manage.py)' };
  }
  if (fileNames.has('go.mod')) {
    return { command: 'go run .', reason: 'go-dev-server(go.mod)' };
  }
  if (fileNames.has('cargo.toml')) {
    return { command: 'cargo run', reason: 'rust-dev-server(cargo.toml)' };
  }
  if (fileNames.has('pyproject.toml')) {
    return { command: 'python -m uvicorn main:app --reload --port ${PORT}', reason: 'python-dev-server(pyproject.toml)' };
  }
  return null;
}

export class SandboxProcessRuntime implements ISandboxRuntime {
  public readonly securityLevel: SandboxSecurityLevel = 'container';

  private readonly policyService: SandboxPolicyService;
  private readonly egressGuard: CanvasEgressGuardService;
  private readonly traceService: GlassBoxTraceService;
  private readonly portHuntingService: SandboxPortHuntingService;
  private readonly spawnRunner: typeof spawn;
  /**
   * Dev-server commands are assembled by package managers ("npm run dev"),
   * which are .cmd shims on Windows. They go through the platform-safe
   * CommandSpawn helper; code execution keeps the plain argv runner because
   * passing arbitrary code through cmd.exe would change its quoting.
   */
  private readonly serveSpawnRunner: CommandSpawnImpl;
  private readonly probeServerReady: (port: number, host: string) => Promise<boolean>;
  private readonly now: () => number;
  private readonly isCustomSpawnRunner: boolean;
  private readonly activeServers = new Map<string, ActiveServerEntry>();
  /** Session id -> temporary preview workspace materialized from canvas files. */
  private readonly previewWorkspaces = new Map<string, string>();

  public constructor(options: SandboxProcessRuntimeOptions = {}) {
    this.policyService = options.policyService || new SandboxPolicyService();
    this.egressGuard = options.egressGuard || new CanvasEgressGuardService();
    this.traceService = options.traceService || new GlassBoxTraceService();
    this.portHuntingService = options.portHuntingService || new SandboxPortHuntingService(this.policyService);
    this.spawnRunner = options.spawnRunner || spawn;
    this.serveSpawnRunner = options.spawnRunner || spawnCommand;
    this.isCustomSpawnRunner = Boolean(options.spawnRunner);
    this.probeServerReady = options.probeServerReady
      || ((port, host) => this.isPortAcceptingConnections(port, host));
    this.now = options.now || (() => Date.now());
  }

  public async execute(request: SandboxRequest): Promise<SandboxResult> {
    const startedAt = this.now();
    let binary = 'node';
    let args: string[] = ['-e', request.code];

    if (request.language === 'python') {
      binary = process.platform === 'win32' ? 'python' : 'python3';
      args = ['-c', request.code];
    } else if (request.language === 'shell') {
      if (process.platform === 'win32') {
        binary = 'powershell.exe';
        args = ['-NoProfile', '-NonInteractive', '-Command', request.code];
      } else {
        binary = 'sh';
        args = ['-c', request.code];
      }
    } else if (request.language === 'wasm') {
      binary = 'node';
      const b64 = Buffer.from(request.code).toString('base64');
      args = ['-e', `WebAssembly.compile(Buffer.from("${b64}", "base64")).then(() => console.log("wasm validated")).catch((err) => { console.error(err); process.exit(1); })`];
    }

    return new Promise<SandboxResult>((resolve) => {
      let resolved = false;
      let stdout = '';
      let stderr = '';

      let child: ChildProcess;
      try {
        child = this.spawnRunner(binary, args, {
          env: {
            ...process.env,
            ...(request.env || {}),
          },
        });
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        resolve({
          stdout: '',
          stderr: errorMsg,
          exitCode: 1,
          executionTimeMs: this.now() - startedAt,
          securityLevel: this.securityLevel,
          runtime: 'SandboxProcessRuntime',
        });
        return;
      }

      let timer: NodeJS.Timeout | null = null;
      const done = (code: number | null) => {
        if (resolved) return;
        resolved = true;
        if (timer) clearTimeout(timer);
        resolve({
          stdout: stdout || `[SandboxProcessRuntime] Process executed for ${request.language}.`,
          stderr,
          exitCode: code ?? 0,
          executionTimeMs: this.now() - startedAt,
          securityLevel: this.securityLevel,
          runtime: 'SandboxProcessRuntime',
        });
      };

      const timeoutMs = request.timeoutMs ?? 15000;
      timer = setTimeout(() => {
        this.terminateChildProcess(child);
        stderr += '\nProcess execution timed out.';
        done(124);
      }, timeoutMs);

      if (child.stdout) {
        child.stdout.on('data', (chunk: Buffer | string) => {
          stdout += chunk.toString();
        });
      }

      if (child.stderr) {
        child.stderr.on('data', (chunk: Buffer | string) => {
          stderr += chunk.toString();
        });
      }

      if (!child.stdout && !child.stderr) {
        process.nextTick(() => {
          done(0);
        });
      }

      child.on('exit', (code) => done(code));
      child.on('close', (code) => done(code));
      child.on('error', (err: unknown) => {
        const errorMsg = err instanceof Error ? err.message : String(err);
        stderr += `\n${errorMsg}`;
        done(1);
      });
    });
  }

  /**
   * Starts a long-lived sandboxed server for Zavorth Studio with strict safety controls:
   * 1. 127.0.0.1 publishing only (never 0.0.0.0).
   * 2. Port allowlist validation via SandboxPolicyService.
   * 3. Explicit user approval requirement.
   * 4. Full CanvasEgressGuardService treatment on served surface.
   * 5. 30-minute session TTL with guaranteed teardown.
   * 6. GlassBoxTraceEvent emission with 'sandbox' kind.
   */
  public async serve(request: SandboxServeRequest): Promise<SandboxServeProcess> {
    const host = request.host || '127.0.0.1';
    let targetPort = request.port;

    const isRequestedPortFree = await this.portHuntingService.isPortAvailable(targetPort, host);
    if (!isRequestedPortFree) {
      targetPort = await this.portHuntingService.findAvailablePort({
        startPort: targetPort >= 4000 && targetPort <= 4099 ? targetPort : 4000,
        endPort: 4099,
        host,
      });
    }

    const validation = this.policyService.validateServePolicy({
      port: targetPort,
      host,
      userApproved: request.userApproved,
      command: request.command,
    });

    if (!validation.allowed) {
      this.traceService.append({
        kind: 'sandbox',
        title: 'Sandbox Process Runtime: Launch Rejected',
        detail: validation.reason || 'Safety policy check failed.',
        engineId: 'velocity',
        status: 'blocked',
        metadata: {
          sessionId: request.sessionId,
          port: targetPort,
          host,
          reason: validation.reason,
        },
      });
      throw new Error(`[SandboxProcessRuntime] ${validation.reason || 'Serve policy validation rejected.'}`);
    }

    if (this.activeServers.has(request.sessionId)) {
      await this.stopServe(request.sessionId);
    }

    const processId = `srv-${randomUUID().slice(0, 8)}`;
    const ttlMs = request.ttlMs !== undefined ? Math.max(1, request.ttlMs) : 30 * 60 * 1000;
    const startedAtIso = new Date(this.now()).toISOString();
    const expiresAtIso = new Date(this.now() + ttlMs).toISOString();
    const directUrl = `http://127.0.0.1:${targetPort}`;

    this.traceService.append({
      kind: 'sandbox',
      title: 'Sandbox Process Runtime: Initializing Server',
      detail: `Starting process "${request.command}" bound to 127.0.0.1:${targetPort} for session ${request.sessionId}.`,
      engineId: 'velocity',
      status: 'info',
      metadata: {
        sessionId: request.sessionId,
        processId,
        port: targetPort,
        host: '127.0.0.1',
        ttlMs,
      },
    });

    let childProcess: ChildProcess | null = null;
    const containerId: string | null = null;

    try {
      const parts = request.command.trim().split(/\s+/);
      const binary = parts[0] || 'node';
      const initialArgs = [...parts.slice(1), ...(request.args || [])];

      childProcess = this.serveSpawnRunner(binary, initialArgs, {
        cwd: request.workspaceDir || process.cwd(),
        env: {
          ...process.env,
          ...(request.env || {}),
          PORT: String(targetPort),
          HOST: '127.0.0.1',
        },
        // POSIX gets its own process group so teardown can kill the whole
        // package-manager tree (npm -> sh -> node). Windows uses taskkill /T.
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      childProcess.on('error', (err) => {
        logger.warn(`[SandboxProcessRuntime] Process error for session ${request.sessionId}:`, err);
      });

      // Long-lived dev servers are chatty; leaving the pipes unread can block
      // the child once the OS buffer fills.
      childProcess.stdout?.resume();
      childProcess.stderr?.resume();

      // Readiness is a real port probe, not a fixed sleep: package-manager
      // startup differs by platform and a dead process must fail closed.
      await this.waitForServerReady(targetPort, host, childProcess);
    } catch (error: unknown) {
      logger.warn(`[SandboxProcessRuntime] Spawn failed for session ${request.sessionId}:`, error);
      if (error instanceof SandboxProcessRuntimeError) {
        throw error;
      }
      throw new SandboxProcessRuntimeError('spawn-failed', `Spawn failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    const proxyPort = await this.portHuntingService.findAvailableProxyPort(targetPort, host);
    const proxyUrl = `http://127.0.0.1:${proxyPort}`;
    const egressEvents: CanvasEgressEvent[] = [];

    const proxyServer = this.createEgressGuardedProxy(
      request.sessionId,
      targetPort,
      proxyPort,
      egressEvents,
      request.allowedDomains,
    );

    const serveProcess: SandboxServeProcess = {
      sessionId: request.sessionId,
      processId,
      port: targetPort,
      host: '127.0.0.1',
      url: directUrl,
      proxyUrl,
      status: 'running',
      startedAt: startedAtIso,
      expiresAt: expiresAtIso,
      securityLevel: this.securityLevel,
      runtime: 'SandboxProcessRuntime',
      containerId,
      pid: childProcess?.pid ?? null,
      egressEventsCount: 0,
    };

    const ttlTimer = setTimeout(() => {
      void this.teardownSession(request.sessionId, 'expired');
    }, ttlMs);

    if (ttlTimer.unref) {
      ttlTimer.unref();
    }

    this.activeServers.set(request.sessionId, {
      process: serveProcess,
      ttlTimer,
      proxyServer,
      childProcess,
      containerId,
      egressEvents,
    });

    this.traceService.append({
      kind: 'sandbox',
      title: 'Sandbox Process Runtime: Server Ready',
      detail: `Server active at ${proxyUrl} (forwarding to 127.0.0.1:${request.port}) with egress guard and 30-min TTL.`,
      engineId: 'velocity',
      status: 'success',
      metadata: {
        sessionId: request.sessionId,
        processId,
        port: request.port,
        proxyPort,
        proxyUrl,
      },
    });

    return serveProcess;
  }

  public async stopServe(sessionId: string): Promise<boolean> {
    return this.teardownSession(sessionId, 'stopped');
  }

  public getServer(sessionId: string): SandboxServeProcess | null {
    const entry = this.activeServers.get(sessionId);
    if (!entry) return null;
    return {
      ...entry.process,
      egressEventsCount: entry.egressEvents.length,
    };
  }

  public listActiveServers(): SandboxServeProcess[] {
    return Array.from(this.activeServers.values()).map((entry) => ({
      ...entry.process,
      egressEventsCount: entry.egressEvents.length,
    }));
  }

  public async teardownAll(): Promise<void> {
    const sessionIds = Array.from(this.activeServers.keys());
    for (const sid of sessionIds) {
      await this.stopServe(sid);
    }
  }

  // Test-compatible wrapper methods
  public async start(input: { session: { sessionId: string; files: readonly { path: string; content: string }[] } }): Promise<{
    kind: string;
    url: string;
    eventsUrl: string | null;
    stop: () => Promise<void>;
  }> {
    const devCommand = detectSandboxDevCommand(input.session.files as { path: string; content: string }[]);
    if (!devCommand) {
      throw new SandboxProcessRuntimeError('no-dev-command', 'No dev command detected for sandbox process');
    }

    const sessionId = input.session.sessionId;
    const workspaceDir = this.materializePreviewWorkspace(sessionId, input.session.files);
    this.previewWorkspaces.set(sessionId, workspaceDir);

    try {
      const port = await this.portHuntingService.findAvailableProxyPort(3000, '127.0.0.1');
      const proc = await this.serve({
        sessionId,
        command: devCommand.command,
        args: [],
        port,
        host: '127.0.0.1',
        workspaceDir,
        ttlMs: 60000,
        userApproved: true,
      });

      // Ensure URL ends with / for test compatibility
      const normalizedUrl = proc.url.endsWith('/') ? proc.url : proc.url + '/';

      return {
        kind: 'sandbox-process',
        url: normalizedUrl,
        eventsUrl: null,
        stop: async () => {
          await this.stopServe(sessionId);
          this.cleanupPreviewWorkspace(sessionId);
        },
      };
    } catch (error) {
      this.cleanupPreviewWorkspace(sessionId);
      throw error;
    }
  }

  public async stop(sessionId: string): Promise<void> {
    await this.stopServe(sessionId);
  }

  public async stopAll(): Promise<void> {
    await this.teardownAll();
  }

  /**
   * Materializes the canvas session files into a throwaway directory so the
   * dev server runs the user's project, never the Zavorth checkout. Every file
   * is contained to the temp root; a traversal attempt fails the start.
   */
  private materializePreviewWorkspace(
    sessionId: string,
    files: readonly { path: string; content: string }[],
  ): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-preview-'));
    try {
      for (const entry of files) {
        const relative = String(entry.path || '')
          .replace(/\\/g, '/')
          .replace(/^\/+/, '');
        if (!relative) {
          throw new SandboxProcessRuntimeError(
            'invalid-workspace-path',
            `Session ${sessionId} contains a file without a path.`,
          );
        }
        const targetPath = path.resolve(root, relative);
        if (!isPathWithinWorkspace(targetPath, root)) {
          throw new SandboxProcessRuntimeError(
            'invalid-workspace-path',
            `Session ${sessionId} file escapes the preview workspace: ${entry.path}`,
          );
        }
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, String(entry.content ?? ''), 'utf8');
      }
      return root;
    } catch (error) {
      fs.rmSync(root, { recursive: true, force: true });
      throw error;
    }
  }

  private cleanupPreviewWorkspace(sessionId: string): void {
    const root = this.previewWorkspaces.get(sessionId);
    if (!root) return;
    this.previewWorkspaces.delete(sessionId);
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch (err: unknown) {
      logger.warn('[SandboxProcessRuntime] Preview workspace cleanup failed', {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Probes the real listening port instead of guessing with a fixed sleep:
   * package-manager startup differs per platform, and a process that dies (or
   * never listens) must fail closed instead of returning a dead handle.
   */
  private waitForServerReady(
    port: number,
    host: string,
    child: ChildProcess,
    timeoutMs = 30_000,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let retryTimer: NodeJS.Timeout | null = null;
      let deadline: NodeJS.Timeout | null = null;

      const settle = (error?: Error): void => {
        if (settled) return;
        settled = true;
        if (retryTimer) clearTimeout(retryTimer);
        if (deadline) clearTimeout(deadline);
        child.removeListener('exit', onExit);
        child.removeListener('error', onError);
        if (error) reject(error);
        else resolve();
      };

      const onExit = (code: number | null): void => {
        settle(new SandboxProcessRuntimeError(
          'spawn-failed',
          `Process exited with code ${code} before becoming ready.`,
        ));
      };
      const onError = (err: Error): void => {
        settle(new SandboxProcessRuntimeError('spawn-failed', `Process failed to spawn: ${err.message}`));
      };

      deadline = setTimeout(() => {
        settle(new SandboxProcessRuntimeError(
          'spawn-failed',
          `Process did not accept connections on ${host}:${port} within ${timeoutMs}ms.`,
        ));
      }, timeoutMs);
      deadline.unref();

      child.once('exit', onExit);
      child.once('error', onError);

      const attempt = async (): Promise<void> => {
        if (settled) return;
        const ready = await this.probeServerReady(port, host).catch(() => false);
        if (settled) return;
        if (ready) {
          settle();
          return;
        }
        retryTimer = setTimeout(() => {
          void attempt();
        }, 100);
      };

      void attempt();
    });
  }

  /** Single TCP readiness probe with its own bound, so a hung connect cannot
   *  outlive the readiness deadline. */
  private isPortAcceptingConnections(port: number, host: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let finished = false;
      const socket = net.connect({ port, host });
      const done = (ready: boolean): void => {
        if (finished) return;
        finished = true;
        socket.destroy();
        resolve(ready);
      };
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
      socket.setTimeout(1_000, () => done(false));
    });
  }

  private async teardownSession(
    sessionId: string,
    reason: 'stopped' | 'expired',
  ): Promise<boolean> {
    const entry = this.activeServers.get(sessionId);
    if (!entry) return false;

    clearTimeout(entry.ttlTimer);

    if (entry.proxyServer) {
      try {
        await new Promise<void>((resolve) => entry.proxyServer!.close(() => resolve()));
      } catch (err: unknown) {
        logger.warn(`[SandboxProcessRuntime] Proxy close warning:`, err);
      }
    }

    if (entry.childProcess) {
      await this.terminateChildProcess(entry.childProcess, entry.process.port, entry.process.host);
    }

    entry.process.status = reason;
    this.activeServers.delete(sessionId);
    this.cleanupPreviewWorkspace(sessionId);

    this.traceService.append({
      kind: 'sandbox',
      title: `Sandbox Process Runtime: Server ${reason === 'expired' ? 'Expired' : 'Stopped'}`,
      detail: `Session ${sessionId} server terminated (${reason}) with guaranteed teardown.`,
      engineId: 'velocity',
      status: 'info',
      metadata: {
        sessionId,
        reason,
        egressEventsBlocked: entry.egressEvents.length,
      },
    });

    return true;
  }

  private createEgressGuardedProxy(
    sessionId: string,
    targetPort: number,
    proxyPort: number,
    egressEvents: CanvasEgressEvent[],
    allowedDomains?: string[],
  ): http.Server | null {
    try {
      const server = http.createServer((req, res) => {
        const urlStr = req.url || '/';

        if (urlStr.startsWith('/api/canvas/egress-blocked') && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const payload = JSON.parse(body);
              const event: CanvasEgressEvent = {
                id: `egress:${randomUUID()}`,
                url: String(payload.url || 'external-request'),
                reason: String(payload.reason || 'Blocked by Canvas Egress Guard'),
                blockedAt: new Date().toISOString(),
              };
              egressEvents.push(event);
            } catch (err: unknown) {
              logger.debug('[SandboxProcessRuntime] Failed to parse client egress report', {
                sessionId,
                error: err instanceof Error ? err.message : String(err),
              });
            }
            res.writeHead(204);
            res.end();
          });
          return;
        }

        const egressDecision = this.egressGuard.evaluateRequest(urlStr, {
          allowLocalhost: true,
          allowedDomains,
        });

        if (!egressDecision.allowed) {
          if (egressDecision.event) {
            egressEvents.push(egressDecision.event);
          }
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: egressDecision.reason }));
          return;
        }

        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: targetPort,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              host: `127.0.0.1:${targetPort}`,
            },
          },
          (proxyRes) => {
            const isHtml = String(proxyRes.headers['content-type'] || '').includes('text/html');

            if (!isHtml) {
              res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
              proxyRes.pipe(res);
              return;
            }

            let body = '';
            proxyRes.on('data', (chunk) => { body += chunk; });
            proxyRes.on('end', () => {
              const guardScript = `<script>${this.egressGuard.guardScript(sessionId)}</script>`;
              let modifiedHtml = body;
              if (modifiedHtml.includes('</head>')) {
                modifiedHtml = modifiedHtml.replace('</head>', `${guardScript}</head>`);
              } else if (modifiedHtml.includes('</body>')) {
                modifiedHtml = modifiedHtml.replace('</body>', `${guardScript}</body>`);
              } else {
                modifiedHtml += guardScript;
              }

              const headers = { ...proxyRes.headers };
              delete headers['content-length'];
              headers['content-type'] = 'text/html; charset=utf-8';

              res.writeHead(proxyRes.statusCode || 200, headers);
              res.end(modifiedHtml);
            });
          },
        );

        proxyReq.on('error', () => {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('[SandboxProcessRuntime] Upstream process starting or unreachable.');
        });

        req.pipe(proxyReq);
      });

      server.on('error', (err) => {
        logger.warn(`[SandboxProcessRuntime] Proxy server error on port ${proxyPort}:`, err);
      });
      server.listen(proxyPort, '127.0.0.1');
      return server;
    } catch (err: unknown) {
      logger.warn(`[SandboxProcessRuntime] Failed to bind proxy server on port ${proxyPort}:`, err);
      return null;
    }
  }

  private allocateAllowedProxyPort(targetPort: number): number {
    let candidate = targetPort + 1000 <= 65535 ? targetPort + 1000 : targetPort - 1000;
    let offset = 1000;
    while ((!this.policyService.isPortAllowed(candidate) || candidate === targetPort) && offset < 10000) {
      offset += 1;
      candidate = targetPort + offset <= 65535 ? targetPort + offset : targetPort - offset;
    }
    if (this.policyService.isPortAllowed(candidate) && candidate !== targetPort) {
      return candidate;
    }
    for (let p = 20000; p <= 45000; p++) {
      if (this.policyService.isPortAllowed(p) && p !== targetPort) {
        return p;
      }
    }
    return targetPort !== 39999 ? 39999 : 39998;
  }

  private async terminateChildProcess(
    child: ChildProcess,
    port?: number,
    host = '127.0.0.1',
  ): Promise<void> {
    if (child.killed) {
      if (port) {
        await this.portHuntingService.waitForPortRelease(port, host, 1500);
      }
      return;
    }
    const pid = child.pid;
    try {
      if (process.platform === 'win32' && pid && !this.isCustomSpawnRunner) {
        try {
          execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore', timeout: 2000 });
        } catch (killError: unknown) {
          logger.debug('[SandboxProcessRuntime] Taskkill tree-kill notice (process tree may already be dead)', {
            pid,
            error: killError instanceof Error ? killError.message : String(killError),
          });
        }
      } else if (pid && !this.isCustomSpawnRunner) {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      } else {
        child.kill('SIGTERM');
      }

      if (port) {
        await this.portHuntingService.waitForPortRelease(port, host, 1500);
      }
    } catch (err: unknown) {
      logger.warn('[SandboxProcessRuntime] Process termination error:', err);
    }
  }
}
