/**
 * Transport negotiation policy for external agents (Phase 7 of the runtime
 * unification plan).
 *
 * The decision layer on top of `TransportNegotiationService` (which owns
 * probing/chain building — no duplication here). The policy:
 *  1. prefers the richest reachable transport (acp > mcp > http > cli, the
 *     chain's own ordering);
 *  2. emits VISIBLE degradation notices whenever a richer transport probed
 *     degraded/unavailable or failed during invocation and a simpler one took
 *     over — degradation must never be silent;
 *  3. classifies transport failures into the canonical runtime failure
 *     taxonomy (reusing the Phase 1 classifier), so transport failures and
 *     model failures speak the same vocabulary across receipts and policies.
 */

import {
  classifyRuntimeFailure,
  type RuntimeFailureClass,
  type RuntimeModelFailure,
} from '../../contracts/runtime/model/index.js';
import type { TransportChainEntry } from '../../domain/external-agents/TransportChain.js';
import type { TransportKind } from '../../domain/external-agents/TransportKind.js';
import { compareTransportKinds } from '../../domain/external-agents/TransportChain.js';
import type { TransportDegradationNotice } from '../../domain/external-agents/TransportDegradationNotice.js';
import { describeTransportRoute } from '../../infrastructure/external-agents/TransportRouteMapper.js';
import { redactSensitiveText } from '../../security/SensitiveDataGuard.js';
import {
  TransportNegotiationService,
  type TransportNegotiationInput,
  type TransportNegotiationResult,
} from './TransportNegotiationService.js';

export type TransportNegotiationPolicyRuntime = {
  now?: () => Date;
  negotiationService?: TransportNegotiationService;
};

export type TransportChainAssessment = {
  preferred: TransportChainEntry | null;
  usable: boolean;
  /** Probe-level degradation notices: non-ok chain entries are visible from the start. */
  notices: TransportDegradationNotice[];
};

export type TransportFallbackDecision = {
  /** Next transport to try; null when the chain is exhausted. */
  next: TransportChainEntry | null;
  notice: TransportDegradationNotice;
};

export class TransportNegotiationPolicy {
  private readonly now: () => Date;
  private readonly negotiationService: TransportNegotiationService;

  constructor(runtime: TransportNegotiationPolicyRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.negotiationService = runtime.negotiationService ?? new TransportNegotiationService();
  }

  /**
   * Negotiates a transport chain through the negotiation service and assesses
   * it: preferred transport plus probe-level degradation notices. Fail-closed
   * when no transport is reachable (`usable: false`).
   */
  public async negotiate(input: TransportNegotiationInput & { agentId: string }): Promise<
    TransportNegotiationResult & { preferred: TransportChainEntry | null; notices: TransportDegradationNotice[] }
  > {
    const result = await this.negotiationService.negotiate(input);
    const agentId = input.agentId;
    if (!result.chain || result.chain.transports.length === 0) {
      return {
        ...result,
        chain: result.chain,
        preferred: null,
        notices: result.rejected.map((detail) => this.notice({
          from: detail.kind,
          to: null,
          agentId,
          reason: detail.error || `${detail.kind} transport ${detail.status}`,
          classification: this.classifyKind(detail.kind, detail.error),
        })),
      };
    }
    const preferred = result.chain.transports[0] ?? null;
    const notices = [
      ...result.rejected
        .filter((detail) => !preferred || compareTransportKinds(detail.kind, preferred.kind) < 0)
        .map((detail) => this.notice({
          from: detail.kind,
          to: preferred?.kind ?? null,
          agentId,
          reason: detail.error || `${detail.kind} transport ${detail.status}`,
          classification: this.classifyKind(detail.kind, detail.error),
        })),
      ...this.assessChain({ agentId, chain: result.chain.transports }).notices,
    ];
    return { ...result, preferred, notices };
  }

  /**
   * Probe-level degradation: every non-ok entry in a persisted chain is
   * surfaced as a notice before any invocation happens.
   */
  public assessChain(input: { agentId: string; chain: TransportChainEntry[] }): TransportChainAssessment {
    const preferred = input.chain[0] ?? null;
    const notices = input.chain
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.lastProbe.status !== 'ok')
      .map(({ entry, index }) => this.notice({
        from: entry.kind,
        to: input.chain[index + 1]?.kind ?? null,
        agentId: input.agentId,
        reason: entry.lastProbe.error || `${entry.kind} transport probed ${entry.lastProbe.status}`,
        classification: entry.lastProbe.status === 'degraded' ? 'invalid_request' : 'provider_unavailable',
      }));
    return { preferred, usable: input.chain.length > 0, notices };
  }

  /**
   * Invocation-time fallback: given the chain entry that just failed, decides
   * the next transport (richness order) and produces the visible degradation
   * notice for the handoff.
   */
  public nextFallback(input: {
    agentId: string;
    chain: TransportChainEntry[];
    failedIndex: number;
    failureError: unknown;
  }): TransportFallbackDecision {
    const failed = input.chain[input.failedIndex] ?? null;
    const next = input.chain[input.failedIndex + 1] ?? null;
    const notice = this.notice({
      from: failed?.kind ?? null,
      to: next?.kind ?? null,
      agentId: input.agentId,
      reason: extractFailureReason(input.failureError),
      classification: failed
        ? this.classifyKind(failed.kind, input.failureError)
        : 'unknown',
    });
    return { next, notice };
  }

  /**
   * Classifies a transport failure into the canonical runtime failure
   * taxonomy (Phase 1), keyed by the external-agent route id.
   */
  public classifyTransportFailure(input: {
    agentId: string;
    kind: TransportKind;
    error: unknown;
  }): RuntimeModelFailure {
    const route = describeTransportRoute({ agentId: input.agentId, kind: input.kind });
    const failure = classifyRuntimeFailure({
      error: input.error,
      providerId: `external-agent:${input.agentId}`,
      modelId: input.kind,
      protocol: 'custom',
    });
    return {
      ...failure,
      message: `${failure.message} (transport route ${route.routeId})`,
    };
  }

  private classifyKind(kind: TransportKind, error: unknown): RuntimeFailureClass {
    return classifyRuntimeFailure({
      error,
      providerId: `external-agent:${kind}`,
      modelId: kind,
      protocol: 'custom',
    }).failureClass;
  }

  private notice(input: {
    from: TransportKind | null;
    to: TransportKind | null;
    agentId: string;
    reason: string;
    classification: RuntimeFailureClass;
  }): TransportDegradationNotice {
    const routeId = input.from
      ? describeTransportRoute({ agentId: input.agentId, kind: input.from }).routeId
      : `external-agent:${input.agentId}`;
    return {
      from: input.from,
      to: input.to,
      reason: redactSensitiveText(input.reason || 'transport degradation'),
      classification: input.classification,
      routeId,
      at: this.now().toISOString(),
    };
  }
}

function extractFailureReason(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'transport failure');
  const text = redactSensitiveText(raw) || 'transport failure';
  return text.slice(0, 400);
}
