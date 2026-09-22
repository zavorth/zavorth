export type AcpApprovalStatus = 'pending' | 'approved' | 'denied' | 'reoffered';

export type AcpApprovalRecord = {
  id: string;
  sessionId: string;
  type: string;
  message: string;
  metadata: Record<string, unknown>;
  toolName?: string | null;
  createdAt: string;
  status: AcpApprovalStatus;
  decidedAt?: string;
};

export type AcpApprovalQueueOptions = {
  now?: () => Date;
};

export class AcpApprovalQueue {
  private readonly records = new Map<string, AcpApprovalRecord>();
  private readonly now: () => Date;
  private sequence = 0;

  constructor(options: AcpApprovalQueueOptions = {}) {
    this.now = options.now || (() => new Date());
  }

  public request(input: {
    sessionId: string;
    type: string;
    message: string;
    metadata: Record<string, unknown>;
    toolName?: string | null;
  }): AcpApprovalRecord {
    this.sequence += 1;
    const id = `approval-${this.now().getTime().toString(36)}-${this.sequence}`;
    const record: AcpApprovalRecord = {
      id,
      sessionId: input.sessionId,
      type: input.type,
      message: input.message,
      metadata: input.metadata,
      toolName: input.toolName ?? null,
      createdAt: this.now().toISOString(),
      status: 'pending',
    };
    this.records.set(id, record);
    return { ...record };
  }

  public decide(approvalId: string, approved: boolean): AcpApprovalRecord | null {
    const record = this.records.get(approvalId);
    if (!record) return null;
    record.status = approved ? 'approved' : 'denied';
    record.decidedAt = this.now().toISOString();
    return { ...record };
  }

  public pendingForSession(sessionId: string): AcpApprovalRecord[] {
    return [...this.records.values()].filter(
      (record) =>
        record.sessionId === sessionId &&
        (record.status === 'pending' || record.status === 'reoffered'),
    );
  }

  public markReoffered(approvalId: string): void {
    const record = this.records.get(approvalId);
    if (!record) return;
    record.status = 'reoffered';
  }

  public byId(approvalId: string): AcpApprovalRecord | null {
    const record = this.records.get(approvalId);
    return record ? { ...record } : null;
  }

  public clearSession(sessionId: string): void {
    for (const [id, record] of this.records.entries()) {
      if (record.sessionId === sessionId) {
        this.records.delete(id);
      }
    }
  }
}
