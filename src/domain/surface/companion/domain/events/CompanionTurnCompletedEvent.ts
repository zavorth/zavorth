export class CompanionTurnCompletedEvent {
  public readonly occurredAt: string;

  constructor(
    public readonly sessionId: string,
    public readonly prompt: string,
    public readonly response: string,
    public readonly attachmentCount: number
  ) {
    this.occurredAt = new Date().toISOString();
    Object.freeze(this);
  }
}
