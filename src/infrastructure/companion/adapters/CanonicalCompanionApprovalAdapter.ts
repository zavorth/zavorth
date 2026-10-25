import type {
  CompanionApprovalReceipt,
  CompanionApprovalRequest,
  ICompanionApprovalPort,
} from '../../../domain/channels/companion/contracts/CompanionVigilanceContracts.js';

/** Structural ledger — satisfied by the canonical ZavorthProactivePermissionService. */
type PermissionLedgerLike = {
  request(input: {
    action: string;
    resource?: string;
    reason: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ id: string; requestedAt: string }>;
};

/** Structural store — satisfied by the canonical PendingExecutionStoreService. */
type PendingExecutionStoreLike = {
  put(record: {
    permissionId: string;
    kind: 'tool' | 'intent';
    prompt: string;
    toolName: string | null;
    args: Record<string, unknown>;
    category?: unknown;
    sessionId?: string | null;
    requestedAt: string;
    correlation: unknown;
    intent: unknown;
    metadata?: Record<string, unknown>;
  }): unknown;
};

/**
 * Lands companion approval intents in the CANONICAL pending-execution lease
 * flow — the same two-write pattern the echo execution loop uses for tools:
 * one permission request in the shared ledger, one pending record in the
 * shared store. The record is born unapproved and only reaches execution
 * when a human resolves it through the existing approval panel. The adapter
 * itself never executes anything.
 */
export class CanonicalCompanionApprovalAdapter implements ICompanionApprovalPort {
  private readonly permissionLedger: PermissionLedgerLike;
  private readonly pendingExecutions: PendingExecutionStoreLike;

  public constructor(deps: {
    permissionLedger: PermissionLedgerLike;
    pendingExecutions: PendingExecutionStoreLike;
  }) {
    this.permissionLedger = deps.permissionLedger;
    this.pendingExecutions = deps.pendingExecutions;
  }

  public async requestApproval(request: CompanionApprovalRequest): Promise<CompanionApprovalReceipt> {
    const permission = await this.permissionLedger.request({
      action: request.toolName ?? 'companion_intent',
      resource: JSON.stringify(request.args ?? {}),
      reason: request.reason,
      metadata: {
        kind: 'intent',
        origin: 'companion_vigilance',
        prompt: request.prompt,
        toolName: request.toolName,
        args: request.args,
        category: request.category,
        sessionId: request.sessionId,
        requestedBy: request.requestedBy,
      },
    });

    this.pendingExecutions.put({
      permissionId: permission.id,
      kind: 'intent',
      prompt: request.prompt,
      toolName: request.toolName,
      args: request.args ?? {},
      category: request.category,
      sessionId: request.sessionId,
      requestedAt: permission.requestedAt,
      correlation: null,
      intent: null,
      metadata: {
        origin: 'companion_vigilance',
        reason: request.reason,
        requestedBy: request.requestedBy,
      },
    });

    return { permissionId: permission.id, status: 'pending' };
  }
}
