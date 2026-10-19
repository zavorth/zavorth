import type { AgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import { TaintViolationError, globalAgentContextTaintTracker } from '../../security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../services/ZavorthExternalAgentGatewayService.js';
import { parseAgentIdFromProvenance } from './DelegatedCapabilityManifest.js';
import type { DelegatedCapabilityArsenalService } from './DelegatedCapabilityArsenalService.js';
import { DelegatedCapabilityArsenalService as DefaultArsenal } from './DelegatedCapabilityArsenalService.js';
import type { IsolationPlaneKind } from '../../execution/isolation/IsolationPlaneKind.js';
import type { ExecutionOutcomeKind } from '../../execution/health/ExecutionOutcomeKind.js';
import type { AgentReliabilityLedger } from '../../execution/health/AgentReliabilityLedger.js';
import type { ExecutionBudgetSpec } from '../../execution/budget/ExecutionBudgetSpec.js';
import type { ExecutionBudgetSupervisor } from '../../execution/kernel/ExecutionBudgetSupervisor.js';
import { logger } from '../../../logger.js';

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
  /** Activity-driven budget (P7.b revised): idleTimeoutMs is the only automatic cut. */
  readonly budget?: ExecutionBudgetSpec;
  /** Messaging channel attribution (P7.d): when the delegation originates
   * from a channel, the streaming plane routes updates back to it. */
  readonly channel?: string;
  /** The channel chat the delegation belongs to (P7.d attribution). */
  readonly surfaceChatId?: string;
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

/** Clean budget lifecycle events (P7.b revised) — no extension concept exists. */
export interface BudgetEvent {
  readonly type: 'agent.budget.stall_detected' | 'agent.budget.cancelled';
  readonly executionId: string;
  readonly agentId: string;
  readonly detail: string;
}

/**
 * Isolation port for delegated execution (P1.d/P7.b). prepareForAgent mounts
 * the isolation declared by the agent profile BEFORE the load is dispatched
 * (hints carry the activity-driven stall guard); releaseForAgent disposes it
 * afterwards and never rejects. prepared=false means no live handle exists —
 * the executor does not call release.
 */
export type DelegationIsolationPort = {
  prepareForAgent: (
    agentId: string,
    hints?: { readonly idleTimeoutMs?: number },
  ) => Promise<IsolationPreparationOutcome>;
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

let delegationSequence = 0;

function nextDelegationExecutionId(): string {
  delegationSequence = (delegationSequence + 1) % Number.MAX_SAFE_INTEGER;
  return `delegation-${Date.now()}-${delegationSequence}`;
}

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
  /** Budget lifecycle events (stall_detected / cancelled) — the composition
   * wires this to the runtime event bus. */
  readonly emit?: ((event: BudgetEvent) => void) | null;
  /** Activity-driven budget supervisor (P7.b revised): when wired with a
   * request budget, every delegation opens a supervised session — the ONLY
   * automatic stop is output silence; the user cancels through the port. */
  readonly budgetSupervisor?: Pick<
    ExecutionBudgetSupervisor,
    'openSession' | 'evaluate' | 'cancel' | 'closeSession' | 'sessionOf'
  > | null;
  /** Delegation streaming plane (P7.d): when wired, every delegation
   * publishes started/tick/heartbeat/completed/failed to every surface. */
  readonly delegationStream?: {
    readonly startDelegation: (input: {
      readonly executionId: string;
      readonly agentId: string;
      readonly capabilityId: string;
      readonly transportKind?: string | null;
      readonly isolationKind?: string | null;
      readonly sessionId?: string | null;
      readonly channel?: string | null;
      readonly surfaceChatId?: string | null;
    }) => void;
    readonly completeDelegation: (agentId: string, detail?: { readonly exitCode?: number | null }) => boolean;
    readonly failDelegation: (agentId: string, reason: string) => boolean;
  } | null;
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
  private readonly budgetSupervisor: Pick<
    ExecutionBudgetSupervisor,
    'openSession' | 'evaluate' | 'cancel' | 'closeSession' | 'sessionOf'
  > | null;
  private readonly emit: ((event: BudgetEvent) => void) | null;
  private readonly delegationStream: DelegatingCapabilityToolRuntime['delegationStream'];

  constructor(runtime: DelegatingCapabilityToolRuntime = {}) {
    this.arsenal = runtime.arsenal ?? new DefaultArsenal();
    this.gateway = runtime.gateway ?? null;
    this.taintTracker = runtime.taintTracker ?? globalAgentContextTaintTracker;
    this.selectTransport = runtime.selectTransport ?? failClosedTransportDecision;
    this.isolation = runtime.isolation ?? null;
    this.reliabilityLedger = runtime.reliabilityLedger ?? null;
    this.budgetSupervisor = runtime.budgetSupervisor ?? null;
    this.emit = runtime.emit ?? null;
    this.delegationStream = runtime.delegationStream ?? null;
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

    // Streaming plane (P7.d): every delegation owns a stable execution id —
    // with or without a budget — so every surface tracks the same stream.
    const executionId = nextDelegationExecutionId();

    // Budget supervision (P7.b revised): opens when the caller declares an
    // activity-driven budget; the ONLY automatic stop is output silence
    // (enforced by the isolation adapter's stall ladder on the real streams).
    let budgetExecutionId: string | null = null;
    if (this.budgetSupervisor && request.budget) {
      budgetExecutionId = executionId;
      try {
        this.budgetSupervisor.openSession({ executionId, agentId, spec: request.budget });
      } catch (error: unknown) {
        logger.warn('[DelegatingCapabilityTool] budget supervision could not open; continuing unsupervised', error);
        budgetExecutionId = null;
      }
    }

    // Isolation gate (P1.d): the declared runtime is mounted BEFORE the
    // load is dispatched; preparation failures block the delegation.
    let isolationKind: string | null = null;
    let preparedIsolation = false;
    if (this.isolation) {
      const preparation = await this.isolation.prepareForAgent(
        agentId,
        request.budget ? { idleTimeoutMs: request.budget.idleTimeoutMs } : undefined,
      );
      if (!preparation.prepared) {
        if (budgetExecutionId !== null) {
          this.budgetSupervisor?.closeSession(budgetExecutionId);
        }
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

    // Streaming plane (P7.d): from this point on the delegation lifecycle is
    // published (started → ticks → completed/failed) to every surface.
    this.delegationStream?.startDelegation({
      executionId,
      agentId,
      capabilityId,
      transportKind: decision.selected,
      isolationKind,
      sessionId: request.sessionId,
      channel: request.channel ?? null,
      surfaceChatId: request.surfaceChatId ?? null,
    });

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
      const failureReason = `Delegated invoke failed: ${error instanceof Error ? error.message : String(error)}`;
      this.delegationStream?.failDelegation(agentId, failureReason);
      return {
        status: 'blocked',
        capabilityId,
        provenance: manifest.provenance,
        transportKind: decision.selected,
        isolationKind,
        reason: failureReason,
      };
    } finally {
      if (this.isolation && preparedIsolation) {
        await this.isolation.releaseForAgent(agentId);
      }
      if (budgetExecutionId !== null) {
        this.budgetSupervisor?.closeSession(budgetExecutionId);
      }
    }

    const delegated = receipt.status === 'completed';
    if (delegated) {
      this.delegationStream?.completeDelegation(agentId, {});
    } else {
      this.delegationStream?.failDelegation(agentId, `Gateway invoke ended with status "${receipt.status}".`);
    }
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

  private nextDelegationExecutionId(): string {
    delegationSequence += 1;
    return `delegation-${delegationSequence}`;
  }

  /**
   * The user cancellation port (SIGINT, UI button, chat "pare"): marks the
   * supervised session cancelled, emits the clean event, and releases the
   * isolation handle so the guest process actually dies (graceful -> force).
   */
  public cancelDelegation(input: { readonly executionId: string; readonly reason: string }): boolean {
    const supervisor = this.budgetSupervisor;
    const session = supervisor?.sessionOf(input.executionId) ?? null;
    if (!session || !supervisor) {
      return false;
    }
    const cancelled = supervisor.cancel({
      executionId: session.executionId,
      reason: input.reason,
    });
    this.emitBudgetEvent({
      type: 'agent.budget.cancelled',
      executionId: session.executionId,
      agentId: session.agentId,
      detail: input.reason,
    });
    void this.isolation
      ?.releaseForAgent(session.agentId)
      .then((released) => {
        if (!released.released) {
          logger.warn(`[DelegatingCapabilityTool] cancellation release reported: ${released.reason}`);
        }
      })
      .catch((error: unknown) => {
        logger.warn('[DelegatingCapabilityTool] cancellation release failed', error);
      });
    return cancelled;
  }

  /** The composition wires adapter-originated stall events through this seam. */
  public emitBudgetEvent(event: BudgetEvent): void {
    try {
      this.emit?.(event);
    } catch (error: unknown) {
      logger.warn('[DelegatingCapabilityTool] budget event listener failed', error);
    }
  }
}
