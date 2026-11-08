export class CompanionVoiceStartedEvent {
  public readonly occurredAt: string;

  constructor(public readonly sessionId: string) {
    this.occurredAt = new Date().toISOString();
    Object.freeze(this);
  }
}
