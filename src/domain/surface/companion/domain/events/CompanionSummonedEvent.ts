import { ScreenCoordinates } from '../value-objects/ScreenCoordinates.js';

export class CompanionSummonedEvent {
  public readonly occurredAt: string;

  constructor(
    public readonly sessionId: string,
    public readonly coordinates: ScreenCoordinates,
    public readonly initialMode: 'voice' | 'text'
  ) {
    this.occurredAt = new Date().toISOString();
    Object.freeze(this);
  }
}
