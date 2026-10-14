import type { SystemLifecycleBus } from './SystemLifecycleBus.js';
import type { RuntimeCapabilityStatePublication, RuntimeCapabilityRuntimeState } from '../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';

export type RuntimeCapabilityStateRecord = {
  readonly capabilityId: string;
  readonly state: RuntimeCapabilityRuntimeState;
  readonly detail?: string;
  readonly recordedAt: string;
};

export class RuntimeCapabilityStateTracker {
  private readonly bus: SystemLifecycleBus | null;
  private readonly now: () => Date;
  private readonly records = new Map<string, RuntimeCapabilityStateRecord>();
  private detach: (() => void) | null = null;

  public constructor(runtime: { lifecycleBus?: SystemLifecycleBus | null; now?: () => Date } = {}) {
    this.bus = runtime.lifecycleBus ?? null;
    this.now = runtime.now || (() => new Date());
  }

  public start(): void {
    if (this.detach || !this.bus) {
      return;
    }
    this.detach = this.bus.on('capability:state', (publication) => {
      this.record(publication);
    });
  }

  public stop(): void {
    this.detach?.();
    this.detach = null;
  }

  public record(publication: RuntimeCapabilityStatePublication): RuntimeCapabilityStateRecord {
    const record: RuntimeCapabilityStateRecord = {
      capabilityId: publication.capabilityId,
      state: publication.state,
      detail: publication.detail,
      recordedAt: this.now().toISOString(),
    };
    this.records.set(publication.capabilityId, record);
    return record;
  }

  public snapshot(): RuntimeCapabilityStateRecord[] {
    return Array.from(this.records.values());
  }

  public resolve(capabilityId: string): RuntimeCapabilityStateRecord | null {
    return this.records.get(capabilityId) || null;
  }
}
