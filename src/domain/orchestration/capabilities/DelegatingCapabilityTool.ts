import type { AgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import { TaintViolationError, globalAgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../services/ZavorthExternalAgentGatewayService.js';
import { parseAgentIdFromProvenance } from './DelegatedCapabilityManifest.js';
import type { DelegatedCapabilityArsenalService } from './DelegatedCapabilityArsenalService.js';
import { DelegatedCapabilityArsenalService as DefaultArsenal } from './DelegatedCapabilityArsenalService.js';
import type { IsolationPlaneKind } from '../../execution/isolation/IsolationPlaneKind.js';
import type { ExecutionOutcomeKind } from '../../execution/health/ExecutionOutcomeKind.js';
import type { AgentReliabilityLedger } from '../../execution/health/AgentReliabilityLedger.js';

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
  readonly isolationKind: string | null;
  readonly reason: string;
  readonly receipt?: unknown;
}

export interface IsolationPreparationOutcome {
  readonly prepared: boolean;
  readonly kind: IsolationPlaneKind | null;
  readonly degradedFrom?: IsolationPlaneKind | null;
  readonly handleId?: string | null;
  readonly reason: string;
}

/**
 * Isolation port for delegated execution (Phase P1.d fiação).
 * prepareForAgent mounts the isolation declared by the agent profile
 * BEFORE the load is dispatched; releaseForAgent disposes it afterwards
 * and never rejects. prepared=false means no live handle exists — the
 * executor does not call release.
 */
export type DelegationIsolationPort = {
  prepareForAgent: (agentId: string) => Promise<IsolationPreparationOutcome>;
  releaseForAgent: (agentId: string) => Promise<{ released: boolean; reason: string }>;
};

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
  readonly isolation?: DelegationIsolationPort;
  /** Lean reliability ledger (P7.a.2): when wired, every delegation outcome
   * is recorded as an objective typed fact; unwired, behavior is the P1.c
   * original. */
  readonly reliabilityLedger?: Pick<AgentReliabilityLedger, 'recordOutcome'> | null;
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
  private readonly isolation: DelegationIsolationPort | null;
  private readonly reliabilityLedger: Pick<AgentReliabilityLedger, 'recordOutcome'> | null;

  constructor(runtime: DelegatingCapabilityToolRuntime = {}) {
    this.arsenal = runtime.arsenal ?? new DefaultArsenal();
    this.gateway = runtime.gateway ?? null;
    this.taintTracker = runtime.taintTracker ?? globalAgentContextTaintTracker;
    this.selectTransport = runtime.selectTransport ?? failClosedTransportDecision;
    this.isolation = runtime.isolation ?? null;
    this.reliabilityLedger = runtime.reliabilityLedger ?? null;
  }

  public async delegate(request: DelegationRequest): Promise<DelegationOutcome> {
    const outcome = await this.runDelegation(request);
    this.recordReliabilityOutcome(outcome);
    return outcome;
  }

  private async runDelegation(request: DelegationRequest): Promise<DelegationOutcome> {
    const capabilityId = String(request.capabilityId || '').trim();
    const manifest = this.arsenal.resolve(capabilityId);
    if (!manifest) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: null,
        transportKind: null,
        isolationKind: null,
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
        isolationKind: null,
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
          isolationKind: null,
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
        isolationKind: null,
        reason: decision.reason,
      };
    }

    if (!this.gateway) {
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: decision.selected,
        isolationKind: null,
        reason: 'No external agent gateway wired for delegated execution; fail-closed.',
      };
    }

    // Isolation gate (P1.d): the declared runtime is mounted BEFORE the
    // load is dispatched; preparation failures block the delegation.
    let isolationKind: string | null = null;
    let preparedIsolation = false;
    if (this.isolation) {
      const preparation = await this.isolation.prepareForAgent(agentId);
      if (!preparation.prepared) {
        return {
          status: 'blocked',
          capabilityId,
          provenance: manifest.provenance,
          transportKind: decision.selected,
          isolationKind: preparation.kind,
          reason: `Isolation preparation failed: ${preparation.reason}`,
        };
      }
      preparedIsolation = true;
      isolationKind = preparation.kind;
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
        isolationKind,
        reason: `Delegated invoke failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    } finally {
      if (this.isolation && preparedIsolation) {
        await this.isolation.releaseForAgent(agentId);
      }
    }

    const delegated = receipt.status === 'completed';
    return {
      status: delegated ? 'delegated' : 'blocked',
      capabilityId,
      provenance: manifest.provenance,
      transportKind: decision.selected,
      isolationKind,
      reason: delegated ? decision.reason : `Gateway invoke ended with status "${receipt.status}". ${decision.reason}`,
      receipt,
    };
  }

  /**
   * Structural outcome classification — the tool KNOWS at which gate the
   * delegation stopped, so zero parsing or guessing: a completed receipt is
   * a success; a 'failed' receipt is the canonical environmental failure
   * class for external execution (timeouts, refused sockets); every other
   * stop (taint, transport, isolation preparation, approval blocks and
   * dry-run previews) is the armor saying no — a governed refusal that
   * never touches the agent's technical reputation.
   */
  private classifyDelegationOutcome(outcome: DelegationOutcome): ExecutionOutcomeKind {
    if (outcome.status === 'delegated') {
      return 'succeeded';
    }
    const receipt = (outcome.receipt ?? null) as { status?: unknown } | null;
    if (receipt && typeof receipt.status === 'string' && receipt.status === 'failed') {
      return 'transient-failure';
    }
    return 'governed-refusal';
  }

  private recordReliabilityOutcome(outcome: DelegationOutcome): void {
    if (!this.reliabilityLedger) {
      return;
    }
    const agentId = outcome.provenance ? parseAgentIdFromProvenance(outcome.provenance) : null;
    if (!agentId) {
      return;
    }
    this.reliabilityLedger.recordOutcome({
      agentId,
      kind: this.classifyDelegationOutcome(outcome),
      summary: `delegation of ${outcome.capabilityId} ended ${outcome.status}: ${outcome.reason}`,
      source: 'delegating-capability-tool',
    });
  }
}
