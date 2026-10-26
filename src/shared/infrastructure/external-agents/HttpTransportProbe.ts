/**
 * Probe for HTTP external agent transports (generic agent HTTP endpoints).
 *
 * A transport is `ok` when the endpoint answers within the timeout with any
 * HTTP status below 500 (the agent service is up), `degraded` on 4xx (up but
 * rejecting credentials), and `unavailable` on connection failure or 5xx.
 */

import type { TransportProbeDetail, TransportProbeRequest } from '../../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { withProbeTimeout, readBodyCapped, isWindows } from './TransportRuntime.js';

const PROBE_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 64 * 1024;

function isLoopbackOrPrivateHostname(hostname: string): boolean {
  if (isWindows()) {
    // Windows resolves loopback names differently; accept localhost variants and
    // private IPv4 ranges. Public hostnames are still allowed only when the
    // operator registered them explicitly (this probe never expands scope).
  }
  const normalized = hostname.toLowerCase();
  if (normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]' || normalized === '::1') {
    return true;
  }
  const privateRanges = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./];
  return privateRanges.some((range) => range.test(normalized));
}

export class HttpTransportProbe {
  public readonly kind = 'http' as const;
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  public async probe(request: TransportProbeRequest, timeoutMs = PROBE_TIMEOUT_MS): Promise<TransportProbeDetail> {
    const startedAt = new Date().toISOString();
    const begin = Date.now();
    const endpoint = request.endpoint?.trim() ?? null;

    if (!endpoint) {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: 'No endpoint declared for http probe.', metadata: {} };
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

    try {
      const response = await withProbeTimeout(
        (signal) => this.fetchImpl(endpoint, {
          method: 'GET',
          signal,
          redirect: 'follow',
        }),
        timeoutMs,
        `HTTP probe ${endpoint}`,
      );
      const body = await readBodyCapped(response, MAX_BODY_BYTES);
      const latencyMs = Date.now() - begin;
      const metadata: Record<string, string> = { httpStatus: String(response.status) };
      const modelCount = this.tryCountModels(body);
      if (modelCount !== null) {
        metadata.modelCount = String(modelCount);
      }

      if (response.status >= 500) {
        return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs, error: `Endpoint returned HTTP ${response.status}.`, metadata };
      }
      if (response.status >= 400) {
        return { kind: this.kind, status: 'degraded', at: startedAt, latencyMs, error: `Endpoint answered HTTP ${response.status} (credential or permission issue).`, metadata };
      }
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

  private tryCountModels(body: string): number | null {
    if (!body.trim().startsWith('{') && !body.trim().startsWith('[')) {
      return null;
    }
    try {
      const parsed = JSON.parse(body) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed as { data?: unknown[]; models?: unknown[] }).data ?? (parsed as { models?: unknown[] }).models;
      return Array.isArray(list) ? list.length : null;
    } catch {
      return null;
    }
  }
}

export { isLoopbackOrPrivateHostname };
