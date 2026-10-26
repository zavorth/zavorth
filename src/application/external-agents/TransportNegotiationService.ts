/**
 * Negotiates a transport chain for one external agent candidate by probing
 * every known transport and keeping the reachable ones, ordered by richness.
 *
 * A negotiation only succeeds when at least one probe returns `ok`; partial
 * results (degraded/unavailable) are reported for transparency but never
 * enter the chain.
 */

import {
  buildTransportChain,
  type TransportChain,
} from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import type { TransportProbeDetail } from '../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { TransportProbeService } from './TransportProbeService.js';

export type TransportNegotiationResult = {
  chain: TransportChain | null;
  accepted: TransportProbeDetail[];
  rejected: TransportProbeDetail[];
  negotiatedAt: string;
};

export type TransportNegotiationServiceRuntime = {
  now?: () => Date;
  probeService?: TransportProbeService;
};

export type TransportNegotiationInput = {
  command?: string | null;
  args?: string[] | null;
  endpoint?: string | null;
  cwd?: string | null;
  promptMode?: 'stdin' | 'arg' | 'json' | null;
  timeoutMs?: number;
};

export class TransportNegotiationService {
  private readonly now: () => Date;
  private readonly probeService: TransportProbeService;

  constructor(runtime: TransportNegotiationServiceRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.probeService = runtime.probeService ?? new TransportProbeService();
  }

  public async negotiate(input: TransportNegotiationInput): Promise<TransportNegotiationResult> {
    const negotiatedAt = this.now().toISOString();
    const details = await this.probeService.probeCandidate({
      command: input.command ?? null,
      args: input.args ?? null,
      endpoint: input.endpoint ?? null,
      cwd: input.cwd ?? null,
      timeoutMs: input.timeoutMs,
    });

    const accepted = details.filter((detail) => detail.status === 'ok');
    const rejected = details.filter((detail) => detail.status !== 'ok');

    if (accepted.length === 0) {
      return { chain: null, accepted, rejected, negotiatedAt };
    }

    const chain = buildTransportChain(
      accepted.map((detail) => ({
        kind: detail.kind,
        status: detail.status,
        at: detail.at,
        latencyMs: detail.latencyMs,
        error: detail.error,
      })),
      {
        command: input.command ?? null,
        args: input.args ?? null,
        endpoint: input.endpoint ?? null,
        promptMode: input.promptMode ?? 'stdin',
      },
    );

    return { chain, accepted, rejected, negotiatedAt };
  }
}
