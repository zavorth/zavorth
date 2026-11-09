export type EventLogEntry = {
  ts: number;
  event: string;
  payload?: unknown;
};

export class GatewayEventLogTelemetryCollector {
  private readonly capturedEntries: EventLogEntry[] = [];

  constructor(private readonly bufferCapacity: number = 1000) {}

  public record(eventName: string, eventPayload?: unknown): EventLogEntry {
    const telemetryEntry: EventLogEntry = {
      ts: Date.now(),
      event: eventName,
      payload: eventPayload,
    };

    if (this.capturedEntries.length >= this.bufferCapacity) {
      this.capturedEntries.shift();
    }

    this.capturedEntries.push(telemetryEntry);
    return telemetryEntry;
  }

  public getEntries(): readonly EventLogEntry[] {
    return this.capturedEntries;
  }

  public clear(): void {
    this.capturedEntries.length = 0;
  }
}
