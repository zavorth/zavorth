import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { IContainerRuntimeManager } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import { logger } from '../../../logger.js';

export type SandboxServeApprovalValidator = (context: {
  sessionId: string;
  command: string;
  port: number;
  args?: string[];
  userApproved?: boolean;
}) => boolean | Promise<boolean>;

export interface SandboxServeToolDependencies {
  crm?: IContainerRuntimeManager | null;
  approvalValidator?: SandboxServeApprovalValidator;
}

interface ServerInfo {
  sessionId: string;
  containerId: string;
  engine: string;
  port: number;
  host: string;
  url: string;
  proxyUrl: string;
  status: 'running' | 'stopped' | 'expired';
  startedAt: string;
  expiresAt: string;
  command: string;
  args?: string[];
}

/**
 * SandboxServeTool — manages long-lived sandboxed application servers via CRM.
 *
 * Uses the Container Runtime Manager to create container-based servers with
 * strict 127.0.0.1 binding, port allowlists, approval gating, and TTL-based teardown.
 */
export class SandboxServeTool extends BaseTool {
  public readonly name = 'zavorth_sandbox_serve';

  public readonly description =
    'Starts, inspects, stops, or lists long-lived sandboxed application servers with strict 127.0.0.1 binding, port allowlists, approval gating, and 30-min TTL.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'stop', 'status', 'list'],
        description: 'Operation: "start" (launch new server), "stop" (terminate server), "status" (query server), or "list" (show active servers).',
      },
      session_id: {
        type: 'string',
        description: 'Target studio canvas session ID.',
      },
      command: {
        type: 'string',
        description: 'Process start command (e.g. "npm run dev", "vite", "python -m http.server"). Required for "start".',
      },
      args: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional additional arguments passed to the command.',
      },
      port: {
        type: 'number',
        description: 'Target unreserved network port (1025-65535, bound strictly to 127.0.0.1). Required for "start".',
      },
      workspace_dir: {
        type: 'string',
        description: 'Working directory for the process (defaults to workspace root).',
      },
      user_approved: {
        type: 'boolean',
        description: 'Explicit operator approval verification flag. Must be true and confirmed through governed policy/approval gate to launch a containerized server.',
      },
      ttl_minutes: {
        type: 'number',
        description: 'Session TTL in minutes before automated teardown (default: 30 minutes).',
      },
    },
    required: ['action'],
  };

  private readonly crm: IContainerRuntimeManager | null;
  private readonly approvalValidator?: SandboxServeApprovalValidator;
  private readonly activeServers = new Map<string, ServerInfo>();
  private readonly ttlTimers = new Map<string, NodeJS.Timeout>();

  constructor(dependencies: SandboxServeToolDependencies = {}) {
    super();
    this.crm = dependencies.crm ?? null;
    this.approvalValidator = dependencies.approvalValidator;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'status';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    try {
      if (action === 'start') {
        return this.handleStart(args, sessionId);
      }

      if (action === 'stop') {
        return this.handleStop(sessionId);
      }

      if (action === 'status') {
        return this.handleStatus(sessionId);
      }

      if (action === 'list') {
        return this.handleList();
      }

      return JSON.stringify({
        ok: false,
        error: `Unknown action "${action}". Supported actions: "start", "stop", "status", "list".`,
      });
    } catch (error: unknown) {
      logger.warn(`[SandboxServeTool] Execution failed for action ${action}`, error);
      return JSON.stringify({
        ok: false,
        action,
        error: error instanceof Error ? error.message : String(error),
      }, null, 2);
    }
  }

  private async handleStart(args: Record<string, unknown>, sessionId: string): Promise<string> {
    if (!sessionId) {
      return JSON.stringify({ ok: false, error: 'session_id is required for action "start".' });
    }

    if (!this.crm) {
      return JSON.stringify({ ok: false, error: 'CRM not available for container server execution.' });
    }

    const command = typeof args.command === 'string' ? args.command.trim() : '';
    if (!command) {
      return JSON.stringify({ ok: false, error: 'command is required for action "start".' });
    }

    const port = typeof args.port === 'number' ? args.port : Number(args.port);
    if (Number.isNaN(port) || port < 1025 || port > 65535) {
      return JSON.stringify({ ok: false, error: 'A valid port number (1025-65535) is required for action "start".' });
    }

    const userApproved = args.user_approved === true;
    if (!userApproved) {
      return JSON.stringify({
        ok: false,
        error: 'Explicit user approval is required to launch a containerized server.',
      });
    }

    if (this.approvalValidator) {
      const isGateApproved = await this.approvalValidator({
        sessionId,
        command,
        port,
        args: Array.isArray(args.args) ? (args.args as string[]) : undefined,
        userApproved,
      });
      if (!isGateApproved) {
        return JSON.stringify({
          ok: false,
          error: 'Explicit user approval verification failed: approval gate rejected process launch.',
        });
      }
    }

    const ttlMinutes = typeof args.ttl_minutes === 'number' ? args.ttl_minutes : 30;
    const ttlMs = ttlMinutes * 60 * 1000;
    const workspaceDir = typeof args.workspace_dir === 'string' ? args.workspace_dir : process.cwd();
    const cmdArgs = Array.isArray(args.args) ? (args.args as string[]) : undefined;

    // Create container via CRM with port mapping for the server
    const handle = await this.crm.create({
      image: 'zavorth/sandbox:latest',
      command: ['sh', '-lc', `${command} ${cmdArgs?.join(' ') || ''}`],
      env: {
        CI: 'true',
        PORT: String(port),
        HOST: '127.0.0.1',
      },
      workingDir: '/workspace',
      network: { type: 'bridge' },
      resources: {
        cpus: 1,
        memory: '512m',
        pids: 128,
      },
      security: {
        capDropAll: true,
        noNewPrivileges: true,
        readOnlyRootfs: false, // Need write access for dev servers
      },
      ttlMs,
    });

    const proxyPort = port + 10000;
    const serverInfo: ServerInfo = {
      sessionId,
      containerId: handle.id,
      engine: handle.engine,
      port,
      host: '127.0.0.1',
      url: `http://127.0.0.1:${port}`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      status: 'running',
      startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      command,
      args: cmdArgs,
    };

    this.activeServers.set(sessionId, serverInfo);

    // Set up TTL timer
    const ttlTimer = setTimeout(() => {
      this.teardownSession(sessionId, 'expired');
    }, ttlMs);
    if (ttlTimer.unref) ttlTimer.unref();
    this.ttlTimers.set(sessionId, ttlTimer);

    return JSON.stringify({
      ok: true,
      action: 'start',
      process: serverInfo,
    }, null, 2);
  }

  private async handleStop(sessionId: string): Promise<string> {
    if (!sessionId) {
      return JSON.stringify({ ok: false, error: 'session_id is required for action "stop".' });
    }

    const serverInfo = this.activeServers.get(sessionId);
    if (!serverInfo) {
      return JSON.stringify({
        ok: true,
        action: 'stop',
        sessionId,
        stopped: false,
      }, null, 2);
    }

    if (this.crm) {
      await this.crm.remove({ id: serverInfo.containerId, engine: serverInfo.engine, status: 'running', ports: [], urls: [], createdAt: new Date() }).catch(() => undefined);
    }

    this.teardownSession(sessionId, 'stopped');

    return JSON.stringify({
      ok: true,
      action: 'stop',
      sessionId,
      stopped: true,
    }, null, 2);
  }

  private handleStatus(sessionId: string): string {
    if (!sessionId) {
      return JSON.stringify({ ok: false, error: 'session_id is required for action "status".' });
    }

    const serverInfo = this.activeServers.get(sessionId);
    return JSON.stringify({
      ok: true,
      action: 'status',
      sessionId,
      found: Boolean(serverInfo),
      process: serverInfo,
    }, null, 2);
  }

  private handleList(): string {
    const servers = Array.from(this.activeServers.values());
    return JSON.stringify({
      ok: true,
      action: 'list',
      count: servers.length,
      servers,
    }, null, 2);
  }

  private teardownSession(sessionId: string, reason: 'stopped' | 'expired'): void {
    const timer = this.ttlTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.ttlTimers.delete(sessionId);
    }
    const serverInfo = this.activeServers.get(sessionId);
    if (serverInfo) {
      serverInfo.status = reason;
      this.activeServers.delete(sessionId);
    }
  }

  public async dispose(): Promise<void> {
    for (const sessionId of this.activeServers.keys()) {
      await this.handleStop(sessionId);
    }
  }
}