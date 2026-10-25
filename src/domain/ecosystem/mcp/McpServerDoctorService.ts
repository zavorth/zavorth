/**
 * MCP Server Doctor — real-state inspector over the configured manifest and
 * the live runtime snapshot. No ghost registries, no fabricated data, no
 * test-process spawns: health comes from live manager handshakes
 * (real listTools round-trips) or from the last known runtime state.
 */

import type { ResolvedMcpServerManifestEntry } from '../../domain/ecosystem/mcp/McpManifest.js';
import type { PluginOsMcpRuntimeHandle } from '../PluginOsMcpRuntimeAccess.js';

export interface McpServerHealthReport {
  serverId: string;
  name: string;
  transport: 'stdio' | 'streamable-http' | 'sse';
  endpointOrCommand: string | null;
  enabled: boolean;
  runtimeStatus: 'manifest_only' | 'connected' | 'failed' | 'disabled' | 'stopped';
  status: 'online' | 'degraded' | 'offline';
  latencyMs: number | null;
  toolCount: number;
  toolNames: string[];
  protocolVersion: string | null;
  lastError: string | null;
  lastConnectedAt: string | null;
  checkedAt: string;
}

export type McpDoctorDeps = {
  /** Servers configured in the manifest (real, operator-owned source). */
  configured: ResolvedMcpServerManifestEntry[];
  /** Live runtime handle; null when the runtime is not wired yet. */
  runtime: PluginOsMcpRuntimeHandle | null;
};

export class McpServerDoctorService {
  static async inspectAll(deps: McpDoctorDeps): Promise<McpServerHealthReport[]> {
    const reports: McpServerHealthReport[] = [];
    for (const entry of deps.configured) {
      const report = await McpServerDoctorService.buildReport(deps, entry);
      reports.push(report);
    }
    return reports;
  }

  static async inspectServer(deps: McpDoctorDeps, serverId: string): Promise<McpServerHealthReport | null> {
    const entry = deps.configured.find(
      (candidate) => candidate.id.toLowerCase() === serverId.trim().toLowerCase(),
    );
    if (!entry) {
      return null;
    }
    return McpServerDoctorService.buildReport(deps, entry);
  }

  private static async buildReport(
    deps: McpDoctorDeps,
    entry: ResolvedMcpServerManifestEntry,
  ): Promise<McpServerHealthReport> {
    const snapshotEntry = deps.runtime?.readSnapshot?.()?.entries?.find(
      (candidate) => candidate.id === entry.id,
    ) || null;

    const runtimeStatus = (snapshotEntry?.status as McpServerHealthReport['runtimeStatus'] | undefined)
      ?? (entry.enabled ? 'manifest_only' : 'disabled');

    const liveProbe = runtimeStatus === 'connected' && typeof deps.runtime?.healthProbe === 'function'
      ? await deps.runtime.healthProbe(entry.id)
      : null;

    const status: McpServerHealthReport['status'] = liveProbe
      ? liveProbe.status === 'online' ? 'online' : 'degraded'
      : runtimeStatus === 'connected' ? 'degraded' : 'offline';

    return {
      serverId: entry.id,
      name: entry.id,
      transport: entry.transport,
      endpointOrCommand: entry.url ?? entry.command,
      enabled: entry.enabled,
      runtimeStatus,
      status,
      latencyMs: liveProbe?.latencyMs ?? null,
      toolCount: liveProbe?.toolCount ?? snapshotEntry?.toolCount ?? 0,
      toolNames: snapshotEntry?.toolNames ?? [],
      protocolVersion: liveProbe?.serverVersion ?? null,
      lastError: snapshotEntry?.lastError ?? null,
      lastConnectedAt: snapshotEntry?.lastConnectedAt ?? null,
      checkedAt: new Date().toISOString(),
    };
  }
}
