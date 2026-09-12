import type {
  ApprovalPostureRiskLevel,
} from '../../domain/governance/posture/ApprovalPostureContract.js';

export type BatchApprovalItem = {
  id: string;
  toolName: string;
  argsSummary: string;
  riskLevel: ApprovalPostureRiskLevel;
  approved: boolean;
  childReceiptId?: string;
};

export type BatchApprovalGroup = {
  batchId: string;
  sessionId: string;
  missionId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  parentReceiptId?: string;
  items: BatchApprovalItem[];
};

export class BatchApprovalCoordinator {
  private readonly batches = new Map<string, BatchApprovalGroup>();

  public createBatch(input: {
    sessionId: string;
    missionId?: string;
    toolCalls: Array<{
      toolName: string;
      args?: Record<string, unknown>;
      riskLevel?: ApprovalPostureRiskLevel;
    }>;
  }): BatchApprovalGroup {
    const batchId = `batch-approval-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    const items: BatchApprovalItem[] = input.toolCalls.map((call, index) => {
      const keys = call.args ? Object.keys(call.args).slice(0, 5).join(', ') : 'none';
      return {
        id: `${batchId}-item-${index + 1}`,
        toolName: call.toolName,
        argsSummary: keys ? `args: (${keys})` : 'no args',
        riskLevel: call.riskLevel || 'medium',
        approved: false,
      };
    });

    const group: BatchApprovalGroup = {
      batchId,
      sessionId: input.sessionId,
      missionId: input.missionId || `mission-${batchId}`,
      status: 'pending',
      createdAt: nowIso,
      items,
    };

    this.batches.set(batchId, group);
    return group;
  }

  public resolveBatch(
    batchId: string,
    approved: boolean,
    resolvedBy: string = 'operator',
  ): BatchApprovalGroup | null {
    const group = this.batches.get(batchId);
    if (!group || group.status !== 'pending') {
      return null;
    }

    const nowIso = new Date().toISOString();
    const parentReceiptId = `receipt-batch-parent-${Date.now().toString(36)}`;

    group.status = approved ? 'approved' : 'rejected';
    group.resolvedAt = nowIso;
    group.resolvedBy = resolvedBy;
    group.parentReceiptId = parentReceiptId;

    for (let index = 0; index < group.items.length; index += 1) {
      const item = group.items[index];
      item.approved = approved;
      item.childReceiptId = `receipt-batch-child-${parentReceiptId}-${index + 1}`;
    }

    return group;
  }

  public getBatch(batchId: string): BatchApprovalGroup | null {
    return this.batches.get(batchId) || null;
  }
}
