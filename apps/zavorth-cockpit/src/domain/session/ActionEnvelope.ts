export type ActionSecurityTier = 'readonly' | 'governed' | 'critical';

export type ActionStatus = 'pending' | 'executing' | 'completed' | 'rejected' | 'failed';

export interface ActionReceipt {
  readonly receiptId: string;
  readonly executedAt: string;
  readonly durationMs: number;
  readonly exitCode: number;
  readonly summary: string;
  readonly signatureSha256?: string;
}

export class ActionEnvelope {
  public constructor(
    public readonly actionId: string,
    public readonly toolName: string,
    public readonly securityTier: ActionSecurityTier,
    public readonly payload: Readonly<Record<string, unknown>>,
    public readonly status: ActionStatus,
    public readonly requestedAt: string,
    public readonly receipt?: ActionReceipt,
    public readonly rejectionReason?: string,
  ) {}

  public isGoverned(): boolean {
    return this.securityTier === 'governed' || this.securityTier === 'critical';
  }

  public isComplete(): boolean {
    return this.status === 'completed' || this.status === 'rejected' || this.status === 'failed';
  }

  public withStatus(status: ActionStatus, receipt?: ActionReceipt, rejectionReason?: string): ActionEnvelope {
    return new ActionEnvelope(
      this.actionId,
      this.toolName,
      this.securityTier,
      this.payload,
      status,
      this.requestedAt,
      receipt ?? this.receipt,
      rejectionReason ?? this.rejectionReason,
    );
  }
}
