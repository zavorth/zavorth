import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { SandboxProcessRuntime } from '../../../domain/governance/infrastructure/sandbox/SandboxProcessRuntime.js';
import { logger } from '../../../logger.js';

let defaultRuntimeInstance: SandboxProcessRuntime | null = null;

export function getDefaultSandboxProcessRuntime(): SandboxProcessRuntime {
  if (!defaultRuntimeInstance) {
    defaultRuntimeInstance = new SandboxProcessRuntime();
  }
  return defaultRuntimeInstance;
}

export type SandboxApprovalValidator = (context: {
  sessionId: string;
  command: string;
  port: number;
  args?: string[];
  userApproved?: boolean;
}) => boolean | Promise<boolean>;

export class SandboxServeTool extends BaseTool {
  public readonly name = 'zavorth_sandbox_serve';

  public readonly description =
    'Starts, inspects, stops, or lists long-lived sandboxed application servers for Zavorth Studio with strict 127.0.0.1 binding, port allowlists, approval gating, and 30-min TTL.';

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
        description: 'Explicit operator approval verification flag. Must be true and confirmed through governed policy/approval gate to escalate beyond StaticHtmlRuntime to SandboxProcessRuntime.',
      },
      ttl_minutes: {
        type: 'number',
        description: 'Session TTL in minutes before automated teardown (default: 30 minutes).',
      },
    },
    required: ['action'],
  };

  private readonly runtime: SandboxProcessRuntime;
  private readonly approvalValidator?: SandboxApprovalValidator;

  public constructor(options?: {
    runtime?: SandboxProcessRuntime;
    approvalValidator?: SandboxApprovalValidator;
  }) {
    super();
    this.runtime = options?.runtime || getDefaultSandboxProcessRuntime();
    this.approvalValidator = options?.approvalValidator;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'status';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    try {
      if (action === 'start') {
        if (!sessionId) {
          return JSON.stringify({ ok: false, error: 'session_id is required for action "start".' });
        }
        const command = typeof args.command === 'string' ? args.command.trim() : '';
        if (!command) {
          return JSON.stringify({ ok: false, error: 'command is required for action "start".' });
        }
        const port = typeof args.port === 'number' ? args.port : Number(args.port);
        if (Number.isNaN(port)) {
          return JSON.stringify({ ok: false, error: 'A valid port number is required for action "start".' });
        }
        const userApproved = args.user_approved === true;
        if (!userApproved) {
          return JSON.stringify({
            ok: false,
            error: 'Explicit user approval is required to escalate beyond StaticHtmlRuntime to SandboxProcessRuntime.',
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

        const processInfo = await this.runtime.serve({
          sessionId,
          command,
          args: cmdArgs,
          port,
          host: '127.0.0.1',
          workspaceDir,
          userApproved,
          ttlMs,
        });

        return JSON.stringify({
          ok: true,
          action: 'start',
          process: processInfo,
        }, null, 2);
      }

      if (action === 'stop') {
        if (!sessionId) {
          return JSON.stringify({ ok: false, error: 'session_id is required for action "stop".' });
        }
        const stopped = await this.runtime.stopServe(sessionId);
        return JSON.stringify({
          ok: true,
          action: 'stop',
          sessionId,
          stopped,
        }, null, 2);
      }

      if (action === 'status') {
        if (!sessionId) {
          return JSON.stringify({ ok: false, error: 'session_id is required for action "status".' });
        }
        const processInfo = this.runtime.getServer(sessionId);
        return JSON.stringify({
          ok: true,
          action: 'status',
          sessionId,
          found: Boolean(processInfo),
          process: processInfo,
        }, null, 2);
      }

      if (action === 'list') {
        const servers = this.runtime.listActiveServers();
        return JSON.stringify({
          ok: true,
          action: 'list',
          count: servers.length,
          servers,
        }, null, 2);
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
}
