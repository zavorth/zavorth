/**
 * Probe for MCP (Model Context Protocol) transports.
 *
 * Sends a minimal `initialize` JSON-RPC request to the declared endpoint and
 * expects a JSON-RPC response. The probe accepts any MCP-compatible response
 * shape (result object) and marks the transport `ok`. A 2xx response that is
 * not JSON-RPC, or a 4xx/5xx answer, marks the transport `degraded`.
 */

import type { TransportProbeDetail, TransportProbeRequest } from '../../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { withProbeTimeout, readBodyCapped } from './TransportRuntime.js';

const PROBE_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 64 * 1024;
const MCP_PROTOCOL_VERSION = '2025-06-18';

type JsonRpcResponse = {
  jsonrpc?: string;
  id?: string | number | null;
  result?: unknown;
  error?: { code?: number; message?: string } | null;
};

function buildInitializeRequest(id: string): string {
  return JSON.stringify({
    jsonrpc: '2.0',
    id,
    method: 'initialize',
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'zavorth-transport-probe', version: '1.0.0' },
    },
  });
}

export class McpTransportProbe {
  public readonly kind = 'mcp' as const;
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  public async probe(request: TransportProbeRequest, timeoutMs = PROBE_TIMEOUT_MS): Promise<TransportProbeDetail> {
    const startedAt = new Date().toISOString();
    const begin = Date.now();
    const endpoint = request.endpoint?.trim() ?? null;

    if (!endpoint) {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: 'No endpoint declared for mcp probe.', metadata: {} };
    }

    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: `Invalid endpoint URL: ${endpoint}`, metadata: {} };
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: `Endpoint must be http(s): ${endpoint}`, metadata: {} };
    }

    const requestId = `zavorth-probe-${begin}`;
    const body = buildInitializeRequest(requestId);

    try {
      const response = await withProbeTimeout(
        (signal) => this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/event-stream',
          },
          body,
          signal,
        }),
        timeoutMs,
        `MCP probe ${endpoint}`,
      );
      const raw = await readBodyCapped(response, MAX_BODY_BYTES);
      const latencyMs = Date.now() - begin;
      const metadata: Record<string, string> = { httpStatus: String(response.status) };

      if (response.status >= 400) {
        return { kind: this.kind, status: 'degraded', at: startedAt, latencyMs, error: `MCP endpoint answered HTTP ${response.status}.`, metadata };
      }

      const rpc = this.parseJsonRpc(raw);
      if (!rpc) {
        return { kind: this.kind, status: 'degraded', at: startedAt, latencyMs, error: 'Endpoint answered but not with a JSON-RPC response.', metadata };
      }

      if (rpc.error) {
        return { kind: this.kind, status: 'degraded', at: startedAt, latencyMs, error: `MCP initialize rejected: ${rpc.error.message ?? 'unknown error'}`, metadata };
      }

      const serverInfo = (rpc.result as { serverInfo?: { name?: string; version?: string } } | undefined)?.serverInfo;
      if (serverInfo?.name) {
        metadata.serverName = serverInfo.name;
      }
      if (serverInfo?.version) {
        metadata.serverVersion = serverInfo.version;
      }
      metadata.protocolVersion = MCP_PROTOCOL_VERSION;
      return { kind: this.kind, status: 'ok', at: startedAt, latencyMs, error: null, metadata };
    } catch (error: unknown) {
      return {
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: error instanceof Error ? error.message : String(error),
        metadata: {},
      };
    }
  }

  private parseJsonRpc(raw: string): JsonRpcResponse | null {
    // MCP streamable HTTP may return SSE-framed payloads ("data: {...}" lines)
    // or raw JSON. Try every candidate line until one parses as JSON-RPC.
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      const candidateLine = line.startsWith('data:') ? line.slice(5).trim() : line;
      if (!candidateLine.startsWith('{')) continue;
      try {
        const candidate = JSON.parse(candidateLine) as JsonRpcResponse;
        if (candidate && typeof candidate === 'object' && (candidate.jsonrpc === '2.0' || candidate.result !== undefined || candidate.error !== undefined)) {
          return candidate;
        }
      } catch {
        continue;
      }
    }
    return null;
  }
}
