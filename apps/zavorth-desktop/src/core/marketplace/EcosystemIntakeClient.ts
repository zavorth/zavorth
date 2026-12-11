import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { setVaultSecret } from '@/core/settings/SecretsVaultClient';
import {
  addGatewayMcpServer,
  testGatewayMcpServer,
} from '@/core/settings/DomainRuntimeConsumers';
import { rendererLogger } from '../logging/rendererLogger.js';

export type McpTransportType = 'stdio' | 'streamable-http' | 'sse';

export interface ParsedMcpServerEntry {
  readonly id: string;
  readonly transport: McpTransportType;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
  readonly env?: Readonly<Record<string, string>>;
}

export interface McpProbeResult {
  readonly ok: boolean;
  readonly reachable: boolean;
  readonly latencyMs?: number;
  readonly toolCount?: number;
  readonly summary: string;
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  readonly riskScore?: number;
  readonly blocked?: boolean;
}

export interface AgnosticIngestItem {
  readonly kind: string;
  readonly name: string;
  readonly description: string;
  readonly author?: string;
  readonly sourceUrl?: string;
  readonly sourcePath?: string;
  readonly transport?: McpTransportType;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
  readonly installUrls?: readonly {
    readonly url: string;
    readonly type: string;
    readonly label: string;
  }[];
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  readonly riskScore?: number;
  readonly blocked?: boolean;
}

export interface AgnosticIngestResult {
  readonly ok: boolean;
  readonly mode: 'url' | 'json' | 'folder';
  readonly format?: string;
  readonly items: readonly AgnosticIngestItem[];
  readonly error?: string;
}

/**
 * Parses pasted Claude Desktop / Cursor MCP JSON (`{ "mcpServers": { ... } }` or single server object)
 * into strongly typed Zavorth MCP server entries.
 */
export function parsePastedMcpJson(raw: string): {
  readonly ok: boolean;
  readonly servers: readonly ParsedMcpServerEntry[];
  readonly error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, servers: [], error: 'Paste the MCP configuration JSON.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, servers: [], error: 'Invalid JSON. Check braces and commas.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, servers: [], error: 'Expected a JSON object with "mcpServers" or a server definition.' };
  }
  const obj = parsed as Record<string, unknown>;
  const mapSource =
    obj.mcpServers && typeof obj.mcpServers === 'object' && !Array.isArray(obj.mcpServers)
      ? (obj.mcpServers as Record<string, unknown>)
      : typeof obj.command === 'string' || typeof obj.url === 'string'
        ? { [typeof obj.id === 'string' ? obj.id : typeof obj.name === 'string' ? obj.name : 'custom-mcp']: obj }
        : null;

  if (!mapSource) {
    return {
      ok: false,
      servers: [],
      error: 'Unrecognized format. Use {"mcpServers": {"name": {"command": "...", "args": [...]}}}.',
    };
  }

  const servers: ParsedMcpServerEntry[] = [];
  for (const [id, rawCfg] of Object.entries(mapSource)) {
    if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue;
    const cfg = rawCfg as Record<string, unknown>;
    const url = typeof cfg.url === 'string' ? cfg.url.trim() : undefined;
    const command = typeof cfg.command === 'string' ? cfg.command.trim() : undefined;
    const rawTransport = typeof cfg.transport === 'string' ? cfg.transport.trim().toLowerCase() : '';
    const transport: McpTransportType =
      rawTransport === 'sse'
        ? 'sse'
        : rawTransport === 'streamable-http' || url
          ? 'streamable-http'
          : 'stdio';
    const args = Array.isArray(cfg.args)
      ? cfg.args.filter((a): a is string => typeof a === 'string')
      : undefined;
    const env: Record<string, string> = {};
    if (cfg.env && typeof cfg.env === 'object' && !Array.isArray(cfg.env)) {
      for (const [k, v] of Object.entries(cfg.env as Record<string, unknown>)) {
        if (typeof v === 'string' && k.trim()) env[k.trim()] = v;
      }
    }
    servers.push({
      id,
      transport,
      command,
      args,
      url,
      ...(Object.keys(env).length > 0 ? { env } : {}),
    });
  }

  if (servers.length === 0) {
    return { ok: false, servers: [], error: 'No valid MCP server found in JSON.' };
  }
  return { ok: true, servers };
}

/**
 * Probes an MCP server configuration live via `POST /api/marketplace/mcp/probe`
 * (and falls back to Gateway RPC `mcp.servers.test` when testing an existing server ID).
 */
export async function probeMcpServerConfig(input: {
  readonly id?: string;
  readonly transport: McpTransportType;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
}): Promise<McpProbeResult> {
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      reachable?: boolean;
      latencyMs?: number;
      summary?: string;
      error?: string;
      risk?: {
        riskLevel?: 'low' | 'medium' | 'high' | 'critical';
        riskScore?: number;
        blocked?: boolean;
      };
    }>('/api/marketplace/mcp/probe', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const data = res.data;
    if (res.ok && data) {
      return {
        ok: Boolean(data.ok),
        reachable: Boolean(data.reachable),
        latencyMs: data.latencyMs,
        summary: data.summary || (data.ok ? 'MCP connection validated successfully.' : data.error || 'Probe failed.'),
        riskLevel: data.risk?.riskLevel,
        riskScore: data.risk?.riskScore,
        blocked: data.risk?.blocked,
      };
    }
  } catch (error) { rendererLogger.debug('Fall through to Gateway RPC probe if server ID exists', error); }

  if (input.id) {
    const rpcOk = await testGatewayMcpServer(input.id).catch(() => false);
    if (rpcOk) {
      return {
        ok: true,
        reachable: true,
        summary: `MCP server "${input.id}" responded live via Gateway.`,
      };
    }
  }

  return {
    ok: false,
    reachable: false,
    summary: 'Local Gateway unavailable. Start the Gateway to test the live connection.',
  };
}

/**
 * Persists a real MCP server into the Zavorth Gateway manifest (`config/mcp-servers.json`)
 * and stores sensitive env variables securely in the encrypted Vault (`env:KEY`).
 */
export async function saveRealMcpServer(input: {
  readonly id: string;
  readonly description?: string;
  readonly transport: McpTransportType;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly confirmRisk?: boolean;
}): Promise<{ readonly ok: boolean; readonly error?: string; readonly blocked?: boolean }> {
  const safeEnvTemplates: Record<string, string> = {};
  if (input.env) {
    for (const [key, value] of Object.entries(input.env)) {
      const cleanKey = key.trim();
      if (!cleanKey || !value.trim()) continue;
      if (value.startsWith('${env:') || value.startsWith('${credential:')) {
        safeEnvTemplates[cleanKey] = value;
      } else {
        await setVaultSecret(`env:${cleanKey}`, value.trim()).catch(() => undefined);
        safeEnvTemplates[cleanKey] = `\${env:${cleanKey}}`;
      }
    }
  }

  // Primary write via Gateway HTTP manifest writer (with McpSecurityGuard assessment)
  const httpRes = await fetchGatewayHttpJson<{
    ok?: boolean;
    error?: string;
    blocked?: boolean;
  }>('/api/marketplace/custom', {
    method: 'POST',
    body: JSON.stringify({
      kind: 'mcp',
      name: input.id,
      description: input.description || '',
      transport: input.transport,
      command: input.command,
      args: input.args ?? [],
      url: input.url,
      env: safeEnvTemplates,
      confirmRisk: input.confirmRisk === true,
    }),
  });

  if (httpRes.data?.blocked) {
    return {
      ok: false,
      blocked: true,
      error: httpRes.data.error || 'MCP server blocked by McpSecurityGuard due to critical risk.',
    };
  }

  // Also sync live into Gateway RPC control plane when connected
  await addGatewayMcpServer({
    name: input.id,
    transport: input.transport,
    command: input.transport === 'stdio' ? input.command : undefined,
    args: input.transport === 'stdio' ? [...(input.args ?? [])] : undefined,
    url: input.transport !== 'stdio' ? input.url : undefined,
  }).catch(() => undefined);

  if (!httpRes.ok && httpRes.error) {
    return { ok: false, error: httpRes.data?.error || httpRes.error };
  }
  return { ok: true };
}

/**
 * Invokes Zavorth's agnostic ingestion backend (`SkillWebScraper`, `ZavorthCapabilityImportService`,
 * local folder scanner, and MCP JSON parser) via `POST /api/marketplace/ingest`.
 */
export async function ingestAgnosticSource(
  mode: 'url' | 'json' | 'folder',
  value: string,
): Promise<AgnosticIngestResult> {
  try {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      mode?: 'url' | 'json' | 'folder';
      format?: string;
      items?: readonly AgnosticIngestItem[];
      error?: string;
    }>('/api/marketplace/ingest', {
      method: 'POST',
      body: JSON.stringify({ mode, value }),
    });
    const data = res.data;
    if (!res.ok || !data) {
      return {
        ok: false,
        mode,
        items: [],
        error: data?.error || res.error || 'Local Gateway unavailable for source analysis.',
      };
    }
    return {
      ok: Boolean(data.ok),
      mode: data.mode ?? mode,
      format: data.format,
      items: Array.isArray(data.items) ? data.items : [],
      error: data.error,
    };
  } catch {
    return {
      ok: false,
      mode,
      items: [],
      error: 'Could not connect to the local Gateway to analyze this source.',
    };
  }
}
