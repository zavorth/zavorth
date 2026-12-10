import { ProofLedgerService } from '../../execution/infrastructure/proof/ProofLedgerService.js';
import { WorkspaceTaskMandateService } from '../../execution/application/WorkspaceTaskMandateService.js';
import type { ApprovalPostureAgentLineage } from '../../governance/posture/ApprovalPostureContract.js';
import { AgentContextTaintTracker } from './AgentContextTaintTracker.js';
import { ContainedSessionRegistry, type ContainmentLevel } from './ContainedSessionRegistry.js';
import { TaintSourceRegistry } from './TaintSourceRegistry.js';
import { logger } from '../../../logger.js';

/** Minimal revocation port; the real mandate service satisfies it structurally. */
export interface MandateRevocationPort {
  revokeMandate(workspaceId: string): void;
}

export interface ProofLedgerPort {
  append(input: {
    runId: string | null;
    kind: 'approval';
    surface: string;
    title: string;
    summary: string;
    status: 'pending';
    riskLevel: 'high';
    approvalId: string | null;
    artifacts: never[];
    source: string;
    metadata: Record<string, unknown>;
  }): { id: string };
}

export interface ScopedContainmentDeps {
  tracker?: AgentContextTaintTracker;
  mandateRevoker?: MandateRevocationPort;
  containment?: ContainedSessionRegistry;
  sourceRegistry?: TaintSourceRegistry;
  ledger?: ProofLedgerPort | null;
  now?: () => Date;
}

export interface ContainInput {
  sessionId: string;
  workspaceId: string;
  lineage?: ApprovalPostureAgentLineage | null;
  level: ContainmentLevel;
  reason: string;
  source: string;
  origin: string;
  offendingContentLength?: number;
}

/**
 * Scoped containment orchestrator: surgical quarantine instead
 * of nuclear revocation. Containing one chain revokes ONLY its workspace
 * mandates, marks its session tainted (bound to workspace + lineage) and
 * records the restriction — parallel clean sessions and workspaces keep
 * operating. Default deps mirror the production singletons; tests inject
 * mocks at every boundary.
 */
export class ScopedContainmentService {
  private readonly tracker: AgentContextTaintTracker;
  private readonly mandateRevoker: MandateRevocationPort;
  private readonly containment: ContainedSessionRegistry;
  private readonly sourceRegistry: TaintSourceRegistry;
  private readonly ledger: ProofLedgerPort | null;
  private readonly now: () => Date;

  public constructor(deps: ScopedContainmentServiceDeps = {}) {
    this.now = deps.now ?? (() => new Date());
    this.tracker = deps.tracker ?? new AgentContextTaintTracker();
    this.mandateRevoker = deps.mandateRevoker ?? defaultMandateRevoker();
    this.containment = deps.containment ?? new ContainedSessionRegistry(() => this.now().getTime());
    this.sourceRegistry = deps.sourceRegistry ?? new TaintSourceRegistry(() => this.now().getTime());
    this.ledger = deps.ledger ?? new ProofLedgerService({ now: this.now });
  }

  public contain(input: ContainInput): { contained: boolean; reason: string } {
    const sessionId = input.sessionId.trim() || 'default';
    const workspaceId = input.workspaceId.trim();
    if (!workspaceId) {
      return { contained: false, reason: 'containment requires a workspace id (fail-closed: refusing unscoped quarantine)' };
    }
    const severity = this.sourceRegistry.resolveSeverity(input.source);
    this.tracker.markTainted({
      sessionId,
      source: input.source,
      origin: input.origin,
      reason: `${input.reason} (taint severity: ${severity})`,
      metadata: { severity, workspaceId },
      offendingMessage: null,
    });
    this.tracker.getOrCreateSession(sessionId).workspaceId = workspaceId;
    this.tracker.getOrCreateSession(sessionId).lineage = input.lineage ?? null;
    this.mandateRevoker.revokeMandate(workspaceId);
    this.containment.contain({
      sessionId,
      workspaceId,
      level: input.level,
      reason: input.reason,
    });
    this.recordContainment({
      sessionId,
      workspaceId,
      level: input.level,
      reason: input.reason,
      severity,
    });
    return { contained: true, reason: `${input.level} containment applied to workspace "${workspaceId}" (session "${sessionId}")` };
  }

  public release(input: { sessionId?: string | null; workspaceId?: string | null; releasedBy: string }): number {
    return this.containment.release(input);
  }

  public isRestricted(input: { sessionId?: string | null; workspaceId?: string | null }): boolean {
    return this.containment.isRestricted(input);
  }

  private recordContainment(input: {
    sessionId: string;
    workspaceId: string;
    level: ContainmentLevel;
    reason: string;
    severity: string;
  }): void {
    if (!this.ledger) {
      return;
    }
    try {
      this.ledger.append({
        runId: null,
        kind: 'approval',
        surface: 'sentinel-containment',
        title: `Scoped ${input.level} containment: workspace "${input.workspaceId}"`,
        summary: `Session "${input.sessionId}" restricted (${input.level}) after taint suspicion. ${input.reason}`,
        status: 'pending',
        riskLevel: 'high',
        approvalId: null,
        artifacts: [],
        source: 'scoped-containment-service',
        metadata: {
          sessionId: input.sessionId,
          workspaceId: input.workspaceId,
          level: input.level,
          severity: input.severity,
        },
      });
    } catch (error) { logger.debug('Observability failures must never soften the containment itself.', error); }
  }
}

interface ScopedContainmentServiceDeps extends ScopedContainmentDeps {}

function defaultMandateRevoker(): MandateRevocationPort {
  return {
    revokeMandate: (workspaceId: string) => {
      WorkspaceTaskMandateService.getInstance().revokeMandate(workspaceId);
    },
  };
}
