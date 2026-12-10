/**
 * Probe for ACP (Agent Client Protocol) transports over stdio.
 *
 * Spawns the agent command, writes a newline-delimited JSON-RPC `initialize`
 * request, and waits for a matching response. Agents may print banners or
 * non-JSON lines before the protocol response; the probe skips those and only
 * fails when the process exits, errors, or the timeout expires without a
 * valid response.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import type { TransportProbeDetail, TransportProbeRequest } from '../../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { logger } from '../../../logger.js';

const PROBE_TIMEOUT_MS = 5_000;
const ACP_CLIENT_INFO = { name: 'zavorth', protocol: 'ACP', governedBy: 'Zavorth' } as const;

type AcpInitializeResult = {
  protocolVersion?: number | string;
  agentCapabilities?: Record<string, unknown>;
  authMethods?: Array<{ id?: string; name?: string }>;
};

export class AcpTransportProbe {
  public readonly kind = 'acp' as const;

  public async probe(request: TransportProbeRequest, timeoutMs = PROBE_TIMEOUT_MS): Promise<TransportProbeDetail> {
    const startedAt = new Date().toISOString();
    const begin = Date.now();
    const command = request.command?.trim() ?? null;

    if (!command) {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: 'No command declared for acp probe.', metadata: {} };
    }

    const args = (request.args?.length ? request.args : []).map(String);

    return await new Promise<TransportProbeDetail>((resolve) => {
      let settled = false;
      let child: ChildProcessWithoutNullStreams;
      const finish = (detail: TransportProbeDetail) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.stdout.removeAllListeners();
        child.stderr.removeAllListeners();
        child.removeAllListeners('error');
        child.removeAllListeners('close');
        try {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill();
          }
        } catch (error) { logger.debug('process already gone', error); }
        resolve(detail);
      };

      try {
        child = spawn(command, args, {
          shell: false,
          windowsHide: true,
          cwd: request.cwd ?? undefined,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (error: unknown) {
        resolve({
          kind: this.kind,
          status: 'unavailable',
          at: startedAt,
          latencyMs: Date.now() - begin,
          error: `ACP spawn failed: ${error instanceof Error ? error.message : String(error)}`,
          metadata: {},
        });
        return;
      }

      const timer = setTimeout(() => finish({
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: `No ACP initialize response within ${timeoutMs}ms.`,
        metadata: {},
      }), timeoutMs);

      child.on('error', (error: unknown) => finish({
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: `ACP spawn failed: ${error instanceof Error ? error.message : String(error)}`,
        metadata: {},
      }));

      child.on('close', (code) => finish({
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: `ACP process exited (code ${code ?? 'null'}) before initialize response.`,
        metadata: {},
      }));

      const requestId = randomUUID();
      const requestLine = `${JSON.stringify({
        jsonrpc: '2.0',
        id: requestId,
        method: 'initialize',
        params: { clientInfo: ACP_CLIENT_INFO },
      })}\n`;

      child.stdin.on('error', () => {
        // stdin closed by the child; the close/error handlers above resolve.
      });
      child.stdin.write(requestLine);

      const readline = createInterface({ input: child.stdout });
      readline.on('line', (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) {
          return;
        }
        let parsed: { id?: string | number | null; result?: unknown; error?: { message?: string } | null };
        try {
          parsed = JSON.parse(trimmed) as typeof parsed;
        } catch {
          return;
        }
        if (String(parsed.id ?? '') !== requestId) {
          return;
        }

        if (parsed.error) {
          finish({
            kind: this.kind,
            status: 'degraded',
            at: startedAt,
            latencyMs: Date.now() - begin,
            error: `ACP initialize rejected: ${parsed.error.message ?? 'unknown error'}`,
            metadata: {},
          });
          return;
        }

        const result = (parsed.result ?? {}) as AcpInitializeResult;
        const metadata: Record<string, string> = {};
        if (result.protocolVersion !== undefined) {
          metadata.protocolVersion = String(result.protocolVersion);
        }
        const authMethodNames = (result.authMethods ?? [])
          .map((method) => method.name ?? method.id ?? '')
          .filter(Boolean);
        if (authMethodNames.length > 0) {
          metadata.authMethods = authMethodNames.join(', ');
        }
        finish({
          kind: this.kind,
          status: 'ok',
          at: startedAt,
          latencyMs: Date.now() - begin,
          error: null,
          metadata,
        });
      });
    });
  }
}
