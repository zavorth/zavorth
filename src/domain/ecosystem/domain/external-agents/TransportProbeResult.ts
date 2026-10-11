import type { TransportKind } from './TransportKind.js';

/**
 * Outcome of a live transport probe against one external agent transport.
 *
 * - `ok`          : the transport answered within the timeout and speaks the
 *                   expected protocol.
 * - `degraded`    : the transport answered but with reduced capability
 *                   (e.g. the endpoint exists but rejected authentication).
 * - `unavailable` : the transport could not be reached or failed the probe.
 */
export type TransportProbeStatus = 'ok' | 'degraded' | 'unavailable';

export type TransportProbeDetail = {
  kind: TransportKind;
  status: TransportProbeStatus;
  at: string;
  latencyMs: number | null;
  error: string | null;
  /** Protocol-reported detail, e.g. negotiated protocol version or model count. */
  metadata: Record<string, string>;
};

export type TransportProbeRequest = {
  kind: TransportKind;
  /** Executable for acp/cli transports. */
  command?: string | null;
  args?: string[] | null;
  /** Endpoint for http/mcp/acp-http transports. */
  endpoint?: string | null;
  /** Working directory for command-based probes. */
  cwd?: string | null;
  timeoutMs?: number;
};

export function describeProbeFailure(kind: TransportKind, error: unknown): string {
  if (error instanceof Error) {
    return `${kind}: ${error.message}`;
  }
  return `${kind}: ${String(error)}`;
}
