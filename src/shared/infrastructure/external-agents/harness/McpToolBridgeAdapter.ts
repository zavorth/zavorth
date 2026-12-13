import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import { promisify } from 'node:util';
import type {
  ExternalAgentHarnessAdapter,
  HarnessConnection,
  HarnessProbeResult,
  HarnessSessionEvent,
  HarnessSessionInput,
  HarnessToolDefinition,
} from './ExternalAgentHarnessAdapter.js';
import { ApprovalPostureResolver } from '../../../../domain/governance/posture/ApprovalPostureResolver.js';
import type { ApprovalPostureProfilePolicy } from '../../../../domain/governance/posture/ApprovalPostureContract.js';
import {
  ZavorthMcpClient,
  type McpServerRegistration,
  type McpToolCallResult,
} from '../../../../domain/ecosystem/mcp/ZavorthMcpClient.js';

const execFileAsync = promisify(execFile);
const MCP_CONNECT_TIMEOUT_MS = 30_000;

export type McpBridgeTarget = {
  command?: string;
  args?: string[];
  endpoint?: string;
  url?: string;
  cwd?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  transport?: string;
};

export type McpBridgeToolCallOutcome = {
  readonly allowed: boolean;
  readonly requiresApproval: boolean;
  readonly reason: string;
  readonly result?: McpToolCallResult;
};

type McpBridgeSession = {
  readonly client: ZavorthMcpClient;
  readonly registration: McpServerRegistration;
  tools: HarnessToolDefinition[];
};

/**
 * Model Context Protocol (MCP) Tool Bridge Adapter.
 * Bridges Zavorth's governed tools to connected external agents, speaking
 * real MCP (initialize + tools/list + tools/call) over stdio or HTTP through
 * ZavorthMcpClient, and evaluating every tool call fail-closed against the
 * central ApprovalPostureResolver before it reaches the server.
 */
export class McpToolBridgeAdapter implements ExternalAgentHarnessAdapter {
  public readonly protocolKind = 'mcp';
  private readonly exposedTools = new Map<string, HarnessToolDefinition>();
  private readonly sessions = new Map<string, McpBridgeSession>();

  public async probe(target: { command?: string; endpoint?: string; cwd?: string }): Promise<HarnessProbeResult> {
    const startTime = Date.now();
    try {
      if (!target.endpoint && !target.command) {
        return {
          protocolKind: this.protocolKind,
          reachable: false,
          latencyMs: 0,
          capabilities: [],
          metadata: { reason: 'No command or endpoint for MCP probe.' },
        };
      }

      if (target.endpoint) {
        const res = await fetch(target.endpoint, {
          method: 'HEAD',
          signal: AbortSignal.timeout(2500),
        });
        const latencyMs = Math.max(1, Date.now() - startTime);
        if (res.status >= 500) {
          return {
            protocolKind: this.protocolKind,
            reachable: false,
            latencyMs,
            capabilities: [],
            metadata: { status: res.status, reason: `Endpoint returned HTTP ${res.status}` },
          };
        }
        return {
          protocolKind: this.protocolKind,
          reachable: true,
          latencyMs,
          capabilities: ['tools/list', 'tools/call', 'resources/read'],
          metadata: { protocolVersion: '2024-11-05', status: res.status },
        };
      }

      const rawCommand = String(target.command || '').trim().replace(/^"(.*)"$/, '$1');
      const binary = fs.existsSync(rawCommand) ? rawCommand : rawCommand.split(/\s+/)[0] || '';
      if (!fs.existsSync(binary)) {
        await execFileAsync(process.platform === 'win32' ? 'where' : 'which', [binary], {
          cwd: target.cwd,
          timeout: 2500,
        });
      }

      const latencyMs = Math.max(1, Date.now() - startTime);
      return {
        protocolKind: this.protocolKind,
        reachable: true,
        latencyMs,
        capabilities: ['tools/list', 'tools/call', 'resources/read'],
        metadata: { protocolVersion: '2024-11-05', binary },
      };
    } catch (error) {
      return {
        protocolKind: this.protocolKind,
        reachable: false,
        latencyMs: Math.max(1, Date.now() - startTime),
        capabilities: [],
        metadata: { error: error instanceof Error ? error.message : String(error) },
      };
    }
  }

  public async connect(session: { sessionId: string; target: unknown }): Promise<HarnessConnection> {
    await this.connectSession(session.sessionId, session.target);
    return {
      sessionId: session.sessionId,
      protocolKind: this.protocolKind,
      connectedAt: new Date().toISOString(),
      disconnect: async () => {
        await this.disconnectSession(session.sessionId);
      },
    };
  }

  public async disconnectSession(sessionId: string): Promise<void> {
    const entry = this.sessions.get(sessionId);
    if (!entry) return;
    this.sessions.delete(sessionId);
    await entry.client.disconnectServer(entry.registration.id);
  }

  public listSessionTools(sessionId: string): HarnessToolDefinition[] {
    return [...(this.sessions.get(sessionId)?.tools || [])];
  }

  public async callSessionTool(
    sessionId: string,
    toolName: string,
    args: Record<string, unknown>,
    profile?: ApprovalPostureProfilePolicy,
  ): Promise<McpBridgeToolCallOutcome> {
    const gate = this.evaluateToolExecution(toolName, args, profile);
    if (!gate.allowed) {
      return { allowed: false, requiresApproval: gate.requiresApproval, reason: gate.reason };
    }
    const entry = this.sessions.get(sessionId);
    if (!entry) {
      return { allowed: false, requiresApproval: false, reason: `MCP bridge session "${sessionId}" is not connected.` };
    }
    const result = await entry.client.callTool(toolName, args);
    return { allowed: true, requiresApproval: false, reason: gate.reason, result };
  }

  public async *runSession(input: HarnessSessionInput): AsyncIterable<HarnessSessionEvent> {
    yield {
      kind: 'status',
      status: 'connecting',
      message: 'Connecting MCP bridge session...',
      timestampIso: new Date().toISOString(),
    };

    let entry: McpBridgeSession;
    try {
      const target = (input as { target?: unknown }).target;
      entry = this.sessions.get(input.sessionId) || await this.connectSession(input.sessionId, target);
    } catch (error) {
      yield {
        kind: 'error',
        error: `MCP bridge session could not connect: ${error instanceof Error ? error.message : String(error)}`,
        timestampIso: new Date().toISOString(),
      };
      return;
    }

    yield {
      kind: 'status',
      status: 'running',
      message: `MCP bridge connected to "${entry.registration.label}" with ${entry.tools.length} tool(s).`,
      timestampIso: new Date().toISOString(),
    };
    yield {
      kind: 'output_chunk',
      text: JSON.stringify({
        server: entry.registration.label,
        tools: entry.tools.map((tool) => tool.name),
        prompt: input.prompt,
      }),
      timestampIso: new Date().toISOString(),
    };
    yield {
      kind: 'status',
      status: 'completed',
      message: 'MCP session concluded.',
      timestampIso: new Date().toISOString(),
    };
  }

  public async injectZavorthTools(tools: HarnessToolDefinition[]): Promise<void> {
    for (const tool of tools) {
      this.exposedTools.set(tool.name, tool);
    }
  }

  public evaluateToolExecution(
    toolName: string,
    args: Record<string, unknown>,
    profile?: ApprovalPostureProfilePolicy,
  ): { allowed: boolean; requiresApproval: boolean; reason: string } {
    const posture = ApprovalPostureResolver.resolve({
      toolName,
      profile: profile || {
        profileId: 'default',
        approvalMode: 'minimal',
        allowedCapabilities: ['read_file', 'list_directory', 'get_datetime', 'web_search'],
      },
      currentTimeIso: new Date().toISOString(),
    });

    if (posture.decision === 'blocked') {
      return {
        allowed: false,
        requiresApproval: false,
        reason: `Blocked by ApprovalPostureResolver [${posture.source}]: ${posture.reason}`,
      };
    }

    return {
      allowed: posture.decision === 'allow',
      requiresApproval: posture.decision === 'requires_approval',
      reason: posture.reason,
    };
  }

  private async connectSession(sessionId: string, targetValue: unknown): Promise<McpBridgeSession> {
    const existing = this.sessions.get(sessionId);
    if (existing) return existing;

    const target = normalizeBridgeTarget(targetValue);
    const probeResult = await this.probe({
      command: target.command || undefined,
      endpoint: target.endpoint || target.url || undefined,
      cwd: target.cwd,
    });
    if (!probeResult.reachable) {
      throw new Error(
        `MCP target unreachable for session ${sessionId}: ${String(probeResult.metadata?.error ?? probeResult.metadata?.reason ?? 'probe failed')}`,
      );
    }

    const registration = toRegistration(sessionId, target);
    const client = new ZavorthMcpClient([registration]);
    const discovered = await withTimeout(
      client.connectServer(registration),
      MCP_CONNECT_TIMEOUT_MS,
      `MCP connect timed out after ${MCP_CONNECT_TIMEOUT_MS}ms`,
    );
    const entry: McpBridgeSession = {
      client,
      registration,
      tools: discovered.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      })),
    };
    this.sessions.set(sessionId, entry);
    return entry;
  }
}

function normalizeBridgeTarget(value: unknown): McpBridgeTarget {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const pickString = (key: string): string | undefined => {
    const entry = record[key];
    return typeof entry === 'string' && entry.trim() ? entry.trim() : undefined;
  };
  const args = Array.isArray(record.args)
    ? record.args.filter((entry): entry is string => typeof entry === 'string')
    : undefined;
  const env = isStringRecord(record.env) ? record.env : undefined;
  const headers = isStringRecord(record.headers) ? record.headers : undefined;
  return {
    command: pickString('command'),
    args,
    endpoint: pickString('endpoint'),
    url: pickString('url'),
    cwd: pickString('cwd'),
    env,
    headers,
    transport: pickString('transport'),
  };
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every((entry) => typeof entry === 'string');
}

function toRegistration(sessionId: string, target: McpBridgeTarget): McpServerRegistration {
  const url = target.endpoint || target.url || undefined;
  if (url) {
    return {
      id: sessionId,
      label: `MCP bridge ${sessionId}`,
      command: '',
      args: [],
      env: target.env,
      headers: target.headers,
      transport: target.transport === 'sse' ? 'sse' : 'streamable-http',
      url,
      enabled: true,
    };
  }
  const rawCommand = String(target.command || '').trim().replace(/^"(.*)"$/, '$1');
  const [binary = '', ...commandArgs] = (target.args && target.args.length > 0)
    ? [rawCommand]
    : rawCommand.split(/\s+/).filter(Boolean);
  return {
    id: sessionId,
    label: `MCP bridge ${sessionId}`,
    command: binary,
    args: [...commandArgs, ...(target.args || [])],
    env: target.env,
    transport: 'stdio',
    enabled: true,
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
