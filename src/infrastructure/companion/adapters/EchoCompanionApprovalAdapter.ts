import crypto from 'node:crypto';
import {
  EchoPendingExecutionStoreService,
} from '../../../domain/execution/infrastructure/EchoPendingExecutionStoreService.js';
import type {
  CompanionApprovalReceipt,
  CompanionApprovalRequest,
  ICompanionApprovalPort,
} from '../../../domain/companion/contracts/CompanionVigilanceContracts.js';

/**
 * Translates companion approval intents into the existing Echo pending
 * execution lease flow. The record is born unapproved ("pending") and only
 * reaches execution through the canonical approval mechanism — the adapter
 * itself never executes anything.
 */
export class EchoCompanionApprovalAdapter implements ICompanionApprovalPort {
  private readonly store: EchoPendingExecutionStoreService;
  private readonly idFactory: () => string;

  public constructor(
    store: EchoPendingExecutionStoreService = new EchoPendingExecutionStoreService(),
    idFactory: () => string = () => crypto.randomUUID(),
  ) {
    this.store = store;
    this.idFactory = idFactory;
  }

  public async requestApproval(request: CompanionApprovalRequest): Promise<CompanionApprovalReceipt> {
    const permissionId = this.idFactory();
    this.store.put({
      permissionId,
      kind: 'intent',
      prompt: request.prompt,
      toolName: request.toolName,
      args: request.args,
      category: request.category,
      sessionId: request.sessionId,
      requestedAt: new Date().toISOString(),
      correlation: null,
      intent: null,
      metadata: {
        origin: 'companion_vigilance',
        reason: request.reason,
        requestedBy: request.requestedBy,
      },
    });
    return { permissionId, status: 'pending' };
  }
}
