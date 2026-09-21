/**
 * ACP Approval Queue — process-lifetime record of elevated approvals
 * requested from the connected client.
 *
 * A request survives its JSON-RPC round trip: it is recorded before asking
 * and decided at most once when the client answers, so a dropped connection
 * can re-offer the same pending approval instead of asking twice or
 * executing blindly. Decided records stay readable for audit.
 */

import { randomUUID } from 'node:crypto';

export type AcpApprovalStatus = 'pending' | 'approved' | 'denied';

export type AcpApprovalRequest = {
  sessionId: string;
  type: string;
  message: string;
  metadata: Record<string, unknown>;
  toolName?: string;
};

export type AcpPendingApproval = AcpApprovalRequest & {
  id: string;
  createdAt: string;
  status: AcpApprovalStatus;
  decidedAt: string | null;
  reoffered: boolean;
};

type AcpApprovalQueueOptions = {
  now?: () => Date;
};

export class AcpApprovalQueue {
  private readonly approvals = new Map<string, AcpPendingApproval>();
  private readonly now: () => Date;

  constructor(options: AcpApprovalQueueOptions = {}) {
    this.now = options.now || (() => new Date());
  }

  public request(input: AcpApprovalRequest): AcpPendingApproval {
    const record: AcpPendingApproval = {
      sessionId: input.sessionId,
      type: input.type,
      message: input.message,
      metadata: { ...input.metadata },
      toolName: input.toolName,
      id: randomUUID(),
      createdAt: this.now().toISOString(),
      status: 'pending',
      decidedAt: null,
      reoffered: false,
    };
    this.approvals.set(record.id, record);
    return { ...record, metadata: { ...record.metadata } };
  }

  public decide(id: string, approved: boolean): boolean {
    const record = this.approvals.get(id);
    if (!record || record.status !== 'pending') return false;
    record.status = approved ? 'approved' : 'denied';
    record.decidedAt = this.now().toISOString();
    return true;
  }

  public pendingForSession(sessionId: string): AcpPendingApproval[] {
    return [...this.approvals.values()]
      .filter((approval) => approval.sessionId === sessionId && approval.status === 'pending')
      .map((approval) => ({ ...approval, metadata: { ...approval.metadata } }));
  }

  public markReoffered(id: string): void {
    const record = this.approvals.get(id);
    if (record && record.status === 'pending') record.reoffered = true;
  }

  public get size(): number {
    return this.approvals.size;
  }
}
