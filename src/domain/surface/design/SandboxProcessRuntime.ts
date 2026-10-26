import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CanvasFileSnapshot, CanvasSessionSnapshot } from '../../../contracts/runtime/ExecutionEngineContract.js';
import type {
  PreviewRuntimeAdapter,
  PreviewRuntimeHandle,
  PreviewRuntimeStartInput,
} from '../../../contracts/design/PreviewRuntimeContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export type DevCommandPlan = {
  readonly command: string;
  readonly reason: string;
};

/**
 * Detects the dev-server command for a session from its file paths.
 * The command is always an internal constant — never user-supplied — so the
 * shell-based spawn below is not an injection surface.
 */
export function detectSandboxDevCommand(files: readonly CanvasFileSnapshot[]): DevCommandPlan | null {
  const paths = files.map((file) => file.path.replace(/\\/g, '/').toLowerCase());
  const hasVite = paths.some((p) => p.includes('vite.config.'));
  const hasPackageJson = paths.some((p) => p === 'package.json' || p.endsWith('/package.json'));
  if (hasVite || hasPackageJson) {
    return { command: 'npm run dev', reason: 'node-dev-server(package.json)' };
  }
  const hasManagePy = paths.some((p) => p === 'manage.py' || p.endsWith('/manage.py'));
  if (hasManagePy) {
    return { command: 'python manage.py runserver 127.0.0.1:${PORT}', reason: 'django-dev-server(manage.py)' };
  }
  const hasGoMod = paths.some((p) => p === 'go.mod' || p.endsWith('/go.mod'));
  if (hasGoMod) {
    return { command: 'go run .', reason: 'go-dev-server(go.mod)' };
  }
  return null;
}

export class SandboxProcessRuntimeError extends Error {
  public constructor(
    public readonly code: 'no-dev-command' | 'spawn-failed' | 'readiness-timeout',
    message: string,
  ) {
    super(message);
    this.name = 'SandboxProcessRuntimeError';
  }
}

type RunningProcess = {
  readonly child: ChildProcess;
  readonly port: number;
  readonly workspaceDir: string;
  readonly ownsWorkspace: boolean;
};

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Tier-2 preview runtime: serves a canvas session from a real dev-server
 * process bound to an ephemeral 127.0.0.1 port. When the session attempt
 * carries a sandbox workspace, the process runs there; otherwise the
 * session files are materialized into a per-session temporary workspace.
 *
 * Teardown contract: handle.stop() always terminates the process tree
 * (SIGTERM, escalating to a hard platform kill) and removes any
 * workspace this runtime created, leaving zero zombies and zero bound
 * ports behind.
 */
export class SandboxProcessRuntime implements PreviewRuntimeAdapter {
  public readonly kind = 'sandbox-process' as const;

  private readonly runningBySession = new Map<string, RunningProcess>();
  private readonly readinessTimeoutMs: number;

  public constructor(options?: { readinessTimeoutMs?: number }) {
    this.readinessTimeoutMs = options?.readinessTimeoutMs ?? 15_000;
  }

  public async start(input: PreviewRuntimeStartInput): Promise<PreviewRuntimeHandle> {
    const session = input.session;
    await this.stop(session.sessionId);

    const activeAttempt =
      session.attempts.find((attempt) => attempt.id === session.activeAttemptId) ?? session.attempts[0];
    const sandboxWorkspace = activeAttempt?.sandboxWorkspace ?? null;

    let workspaceDir: string;
    let ownsWorkspace = false;
    if (sandboxWorkspace && fs.existsSync(sandboxWorkspace)) {
      workspaceDir = sandboxWorkspace;
    } else {
      workspaceDir = this.materializeWorkspace(session);
      ownsWorkspace = true;
    }

    const plan = detectSandboxDevCommand(session.files);
    if (!plan) {
      if (ownsWorkspace) {
        fs.rmSync(workspaceDir, { recursive: true, force: true });
      }
      throw new SandboxProcessRuntimeError(
        'no-dev-command',
        `No dev-server command detected for canvas session ${session.sessionId}.`,
      );
    }

    const port = await allocateEphemeralPort();
    const command = plan.command.replace('${PORT}', String(port));
    const child = spawn(command, {
      cwd: workspaceDir,
      shell: true,
      env: { ...process.env, PORT: String(port) },
      windowsHide: true,
    });
    const running: RunningProcess = { child, port, workspaceDir, ownsWorkspace };
    this.runningBySession.set(session.sessionId, running);

    let exitedEarly: string | null = null;
    child.once('error', (err) => {
      exitedEarly = `spawn error: ${err.message}`;
    });
    child.once('exit', (code) => {
      exitedEarly = `process exited before readiness (code ${code})`;
    });

    try {
      await this.waitForReadiness(port, () => exitedEarly);
    } catch (err) {
      await this.killTree(running);
      this.runningBySession.delete(session.sessionId);
      throw err;
    }

    return {
      kind: this.kind,
      url: `http://127.0.0.1:${port}/`,
      // The SSE patch channel belongs to the static tier; sandbox sessions
      // stream through their own dev-server hot reload.
      eventsUrl: null,
      stop: async () => {
        await this.stop(session.sessionId);
      },
    };
  }

  public async stop(sessionId: string): Promise<void> {
    const running = this.runningBySession.get(sessionId);
    if (!running) return;
    this.runningBySession.delete(sessionId);
    await this.killTree(running);
  }

  /** Stops every live process; used by the session service disposal path. */
  public async stopAll(): Promise<void> {
    const ids = [...this.runningBySession.keys()];
    for (const id of ids) {
      await this.stop(id);
    }
  }

  private async waitForReadiness(port: number, earlyExit: () => string | null): Promise<void> {
    const deadline = Date.now() + this.readinessTimeoutMs;
    while (Date.now() < deadline) {
      const failure = earlyExit();
      if (failure) {
        throw new SandboxProcessRuntimeError('spawn-failed', failure);
      }
      if (await canConnect(port)) return;
      await delay(150);
    }
    throw new SandboxProcessRuntimeError(
      'readiness-timeout',
      `Dev server did not accept connections on 127.0.0.1:${port} within ${this.readinessTimeoutMs}ms.`,
    );
  }

  private async killTree(running: RunningProcess): Promise<void> {
    const { child, workspaceDir, ownsWorkspace } = running;
    if (child.exitCode === null && !child.killed) {
      if (process.platform === 'win32') {
        // Windows has no POSIX tree-signal semantics: killing the npm
        // wrapper alone orphans its node child holding the port. taskkill
        // /T /F is the reliable whole-tree termination.
        if (child.pid) {
          try {
            spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
          } catch (killErr) {
            logger.warn('SandboxProcessRuntime taskkill failed', { killErr });
            child.kill('SIGKILL');
          }
        }
        await Promise.race([onceExit(child), delay(3_000)]);
      } else {
        child.kill('SIGTERM');
        const exited = await Promise.race([onceExit(child), delay(3_000).then(() => false)]);
        if (!exited) {
          child.kill('SIGKILL');
          await Promise.race([onceExit(child), delay(2_000)]);
        }
      }
    }
    if (ownsWorkspace) {
      try {
        fs.rmSync(workspaceDir, { recursive: true, force: true });
      } catch (rmErr) {
        logger.warn('SandboxProcessRuntime workspace cleanup failed', { workspaceDir, rmErr });
      }
    }
  }

  private materializeWorkspace(session: CanvasSessionSnapshot): string {
    const workspaceDir = path.join(os.tmpdir(), 'zavorth-canvas-runtime', session.sessionId.replace(/[^a-zA-Z0-9_-]/g, '_'));
    fs.rmSync(workspaceDir, { recursive: true, force: true });
    fs.mkdirSync(workspaceDir, { recursive: true });
    for (const file of session.files) {
      const normalized = file.path.replace(/\\/g, '/');
      const target = path.resolve(workspaceDir, normalized);
      if (!isInside(workspaceDir, target)) {
        logger.warn('SandboxProcessRuntime skipped path-escaping artifact', { sessionId: session.sessionId, path: file.path });
        continue;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content);
    }
    return workspaceDir;
  }
}

function onceExit(child: ChildProcess): Promise<boolean> {
  return new Promise((resolve) => {
    child.once('exit', () => resolve(true));
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => (port ? resolve(port) : reject(new Error('Failed to allocate an ephemeral port.'))));
    });
  });
}
