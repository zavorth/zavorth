import type { AgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import { TaintViolationError, globalAgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../services/ZavorthExternalAgentGatewayService.js';
import { parseAgentIdFromProvenance } from './DelegatedCapabilityManifest.js';
import type { DelegatedCapabilityArsenalService } from './DelegatedCapabilityArsenalService.js';
import { DelegatedCapabilityArsenalService as DefaultArsenal } from './DelegatedCapabilityArsenalService.js';

/**
 * Transport selection port — the TransportSelectionPolicy (P1.a) decision
 * injected by the composition root. Every delegated execution is channeled
 * through this verdict: nothing runs without a selected usable transport.
 */
export type TransportSelectionDecisionPort = (agentId: string) => {
  readonly selected: string | null;
  readonly fallbackOrder: readonly string[];
  readonly reason: string;
};

export interface DelegationRequest {
  readonly capabilityId: string;
  readonly prompt: string;
  readonly sessionId: string;
  readonly approvalGranted?: boolean;
  /** Explicitly false + approval => live run; anything else stays dry-run. */
  readonly dryRun?: boolean;
}

export interface DelegationOutcome {
  readonly status: 'delegated' | 'blocked';
  readonly capabilityId: string;
  readonly provenance: string | null;
  readonly transportKind: string | null;
  readonly reason: string;
  readonly receipt?: unknown;
}

const DELEGATED_EXECUTION_ACTION = 'delegate_external_agent';
/**
 * Delegation ultimately runs an external agent — the Sentinel's stock
 * blocked-action set guards that mechanic, so the double assert keeps the
 * interception effective with the stock global tracker AND with trackers
 * configured for the domain action.
 */
const UNDERLYING_RUN_ACTION = 'run_command';

function failClosedTransportDecision(): { selected: null; fallbackOrder: readonly string[]; reason: string } {
  return {
    selected: null,
    fallbackOrder: [],
    reason: 'No transport declarations wired for delegated execution; fail-closed.',
  };
}

export interface DelegatingCapabilityToolRuntime {
  readonly arsenal?: Pick<DelegatedCapabilityArsenalService, 'resolve'>;
  readonly gateway?: Pick<ZavorthExternalAgentGatewayService, 'invoke'>;
  readonly taintTracker?: AgentContextTaintTracker;
  readonly selectTransport?: TransportSelectionDecisionPort;
}

/**
 * DelegatingCapabilityTool (Phase P1.c) — the governed executor.
 *
 * Executes a sub-task against an `external:<agentId>` capability through
 * three gates, checked on EVERY execution:
 *  1. Arsenal resolution — unknown capabilities never run;
 *  2. Sentinel taint — a TAINTED context is intercepted (never bypassed,
 *     never silent);
 *  3. TransportSelectionPolicy (P1.a) — no invocation without a selected
 *     usable transport;
 * then the call reaches the canonical gateway.invoke, which keeps its own
 * per-run approval gates: approvalGranted=false forces a dry-run.
 */
export class DelegatingCapabilityTool {
  private readonly arsenal: Pick<DelegatedCapabilityArsenalService, 'resolve'>;
  private readonly gateway: Pick<ZavorthExternalAgentGatewayService, 'invoke'> | null;
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly selectTransport: TransportSelectionDecisionPort;

  constructor(runtime: DelegatingCapabilityToolRuntime = {}) {
    this.arsenal = runtime.arsenal ?? new DefaultArsenal();
    this.gateway = runtime.gateway ?? null;
    this.taintTracker = runtime.taintTracker ?? globalAgentContextTaintTracker;
    this.selectTransport = runtime.selectTransport ?? failClosedTransportDecision;
  }

  public async delegate(request: DelegationRequest): Promise<DelegationOutcome> {
    const capabilityId = String(request.capabilityId || '').trim();
    const manifest = this.arsenal.resolve(capabilityId);
    if (!manifest) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: null,
        transportKind: null,
        reason: `Capability "${capabilityId}" is not published in the delegated capability arsenal; fail-closed.`,
      };
    }
    const agentId = parseAgentIdFromProvenance(manifest.provenance);
    if (!agentId) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: null,
        reason: `Arsenal manifest for "${capabilityId}" carries no parseable agent provenance; fail-closed.`,
      };
    }

    try {
      this.taintTracker.assertActionPermitted(request.sessionId, DELEGATED_EXECUTION_ACTION);
      this.taintTracker.assertActionPermitted(request.sessionId, UNDERLYING_RUN_ACTION);
    } catch (error: unknown) {
      if (error instanceof TaintViolationError) {
        return {
          status: 'blocked',
          capabilityId,
          provenance: manifest.provenance,
          transportKind: null,
          reason: error.message,
        };
      }
      throw error;
    }

    const decision = this.selectTransport(agentId);
    if (!decision.selected) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: null,
        reason: decision.reason,
      };
    }

    if (!this.gateway) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: decision.selected,
        reason: 'No external agent gateway wired for delegated execution; fail-closed.',
      };
    }

    let receipt: Awaited<ReturnType<ZavorthExternalAgentGatewayService['invoke']>>;
    try {
      receipt = await this.gateway.invoke({
        profileId: agentId,
        prompt: request.prompt,
        requestedBy: 'delegating-capability-tool',
        approvalGranted: request.approvalGranted === true,
        dryRun: !(request.approvalGranted === true && request.dryRun === false),
      });
    } catch (error: unknown) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: decision.selected,
        reason: `Delegated invoke failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    const delegated = receipt.status === 'completed';
    return {
      status: delegated ? 'delegated' : 'blocked',
      capabilityId,
      provenance: manifest.provenance,
      transportKind: decision.selected,
      reason: delegated ? decision.reason : `Gateway invoke ended with status "${receipt.status}". ${decision.reason}`,
      receipt,
    };
  }
}
