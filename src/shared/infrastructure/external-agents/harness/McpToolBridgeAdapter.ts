import { execFile } from 'node:child_process';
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

const execFileAsync = promisify(execFile);

/**
 * Model Context Protocol (MCP) Tool Bridge Adapter.
 * Bridges Zavorth's governed tools to connected external agents,
 * evaluating every tool call fail-closed against the central ApprovalPostureResolver.
 */
export class McpToolBridgeAdapter implements ExternalAgentHarnessAdapter {
  public readonly protocolKind = 'mcp';
  private readonly exposedTools = new Map<string, HarnessToolDefinition>();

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

      const binary = String(target.command || '').trim().split(/\s+/)[0] || '';
      await execFileAsync(process.platform === 'win32' ? 'where' : 'which', [binary], {
        cwd: target.cwd,
        timeout: 2500,
      });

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
    const target = (session.target && typeof session.target === 'object')
      ? session.target as { command?: string; endpoint?: string; cwd?: string }
      : {};
    const probeResult = await this.probe(target);
    if (!probeResult.reachable) {
      throw new Error(
        `MCP target unreachable for session ${session.sessionId}: ${String(probeResult.metadata?.error ?? 'probe failed')}`,
      );
    }
    return {
      sessionId: session.sessionId,
      protocolKind: this.protocolKind,
      connectedAt: new Date().toISOString(),
      disconnect: async () => {
        // Session closed
      },
    };
  }

  public async *runSession(input: HarnessSessionInput): AsyncIterable<HarnessSessionEvent> {
    yield {
      kind: 'status',
      status: 'connecting',
      message: 'Probing MCP bridge target...',
      timestampIso: new Date().toISOString(),
    };

    const probeResult = await this.probe((input as { target?: unknown }).target ?? {});
    if (!probeResult.reachable) {
      yield {
        kind: 'error',
        error: `MCP bridge target is unreachable: ${String(probeResult.metadata?.error ?? 'no reachable MCP endpoint or binary')}`,
        timestampIso: new Date().toISOString(),
      };
      return;
    }

    yield {
      kind: 'status',
      status: 'running',
      message: `MCP bridge connected (${probeResult.latencyMs}ms) with ${this.exposedTools.size} tools exposed.`,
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
}
