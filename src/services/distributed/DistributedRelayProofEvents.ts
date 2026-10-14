import {
  redactProofSecretLikeText,
  type ProofEventAppendInput,
} from '../../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import type { RemoteRelayDecisionReceipt } from '../../contracts/middleware/ZavorthDistributedInterceptorContract.js';

export const DISTRIBUTED_RELAY_EVENT_SOURCE = 'distributed-relay' as const;

/**
 * Converts a per-dispatch relay audit record into a proof-ledger event. The
 * decision semantics ride in metadata (dispatchId, hash, latency, cause) and
 * the raw reason string is secret-scrubbed before export. Status mapping: a
 * deliberate fleet allow/deny is 'ok'; a fail-closed deny caused by a
 * degraded transport is 'failed'; a fail-soft pass-through is 'info'.
 */
export function buildRelayDecisionProofEvent(receipt: RemoteRelayDecisionReceipt): ProofEventAppendInput {
  return {
    runId: null,
    kind: 'runtime',
    surface: 'control',
    title: `Distributed relay ${receipt.decision} at ${receipt.stage} (${receipt.decisionSource})`,
    summary: redactProofSecretLikeText(
      receipt.reason || `decision=${receipt.decision} source=${receipt.decisionSource} latencyMs=${receipt.latencyMs}`,
    ),
    status: receipt.decisionSource === 'remote' ? 'ok' : receipt.decision === 'deny' ? 'failed' : 'info',
    riskLevel:
      receipt.decisionSource === 'failure' && receipt.decision === 'deny'
        ? 'high'
        : receipt.decision === 'deny'
          ? 'medium'
          : 'low',
    approvalId: null,
    artifacts: [],
    source: DISTRIBUTED_RELAY_EVENT_SOURCE,
    metadata: {
      dispatchId: receipt.dispatchId,
      stage: receipt.stage,
      decisionSource: receipt.decisionSource,
      decision: receipt.decision,
      decisionHash: receipt.decisionHash,
      latencyMs: receipt.latencyMs,
      dispatchedAt: receipt.dispatchedAt,
      failureCause: receipt.failureCause,
    },
  };
}
