/**
 * Orchestrates live probes across all external agent transport kinds.
 *
 * Probes run in parallel; a probe that throws internally (rather than
 * returning a typed outcome) is converted into an `unavailable` outcome so a
 * single broken probe never blocks the full sweep.
 */

import { TRANSPORT_KINDS, type TransportKind } from '../../domain/ecosystem/domain/external-agents/TransportKind.js';
import type {
  TransportProbeDetail,
  TransportProbeRequest,
} from '../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { describeProbeFailure } from '../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';

export type TransportProbe = {
  readonly kind: TransportKind;
  probe(request: TransportProbeRequest, timeoutMs?: number): Promise<TransportProbeDetail>;
};

export type TransportProbeServiceRuntime = {
  now?: () => Date;
  probes?: Partial<Record<TransportKind, TransportProbe>>;
};

export class TransportProbeService {
  private readonly now: () => Date;
  private readonly probes: Partial<Record<TransportKind, TransportProbe>>;

  constructor(runtime: TransportProbeServiceRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.probes = runtime.probes ?? {};
  }

  public async probeOne(request: TransportProbeRequest, timeoutMs?: number): Promise<TransportProbeDetail> {
    const probe = this.probes[request.kind];
    if (!probe) {
      return {
        kind: request.kind,
        status: 'unavailable',
        at: this.now().toISOString(),
        latencyMs: null,
        error: `No probe registered for transport kind "${request.kind}".`,
        metadata: {},
      };
    }
    try {
      return await probe.probe(request, timeoutMs);
    } catch (error: unknown) {
      return {
        kind: request.kind,
        status: 'unavailable',
        at: this.now().toISOString(),
        latencyMs: null,
        error: describeProbeFailure(request.kind, error),
        metadata: {},
      };
    }
  }

  public async probeAll(requests: TransportProbeRequest[], timeoutMs?: number): Promise<TransportProbeDetail[]> {
    return Promise.all(requests.map((request) => this.probeOne(request, timeoutMs)));
  }

  /** Probes every known transport kind for one agent using shared hints. */
  public async probeCandidate(input: {
    command?: string | null;
    args?: string[] | null;
    endpoint?: string | null;
    cwd?: string | null;
    timeoutMs?: number;
  }): Promise<TransportProbeDetail[]> {
    const requests: TransportProbeRequest[] = TRANSPORT_KINDS.map((kind) => ({
      kind,
      command: input.command ?? null,
      args: input.args ?? null,
      endpoint: input.endpoint ?? null,
      cwd: input.cwd ?? null,
      timeoutMs: input.timeoutMs,
    }));
    return this.probeAll(requests, input.timeoutMs);
  }
}
