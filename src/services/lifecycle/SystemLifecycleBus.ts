import type { RuntimeCapabilityStatePublication } from '../../contracts/runtime/RuntimeCapabilityDescriptor.js';

export type SystemLifecycleEvents = {
  'subsystem:registered': {
    readonly subsystemId: string;
    readonly sensitivity: string;
  };
  'capability:state': RuntimeCapabilityStatePublication;
  'config:proposed': {
    readonly proposalId: string;
    readonly subsystemId: string;
    readonly rationale?: string;
    readonly expectedOutcome?: string;
    readonly actorId?: string;
    readonly change?: Record<string, unknown>;
    readonly semanticDiff?: unknown;
  };
  'config:applied': {
    readonly proposalId: string;
    readonly subsystemId: string;
    readonly appliedAt: string;
    readonly choice?: string;
    readonly change?: Record<string, unknown>;
  };
  'config:rolled_back': {
    readonly proposalId: string;
    readonly subsystemId: string;
    readonly reason: string;
    readonly rolledBackAt?: string;
  };
  'grant:conceded': {
    readonly grantId: string;
    readonly namespace: string;
    readonly scope: string;
    readonly grantedBy?: string;
    readonly durationMinutes?: number;
  };
  'grant:revoked': {
    readonly grantId?: string;
    readonly namespace: string;
    readonly reason?: string;
    readonly count?: number;
  };
  'trust:graduated': {
    readonly entityId: string;
    readonly namespace: string;
    readonly previousTier: string;
    readonly newTier: string;
    readonly evidenceIds: readonly string[];
    readonly graduatedAt: string;
    readonly reason?: string;
  };
  'trust:demoted': {
    readonly entityId: string;
    readonly namespace: string;
    readonly previousTier: string;
    readonly newTier: string;
    readonly faultEventId?: string;
    readonly demotedAt: string;
    readonly reason: string;
  };
  'approval:expired': {
    readonly approvalId: string;
    readonly actionName: string;
  };
  'approval:decided': {
    readonly approvalId: string;
    readonly actionName: string;
    readonly choice: string;
  };
  'ui:extension_registered': {
    readonly id: string;
    readonly slot: string;
    readonly title: string;
  };
  'ui:extension_failed': {
    readonly id: string;
    readonly slot?: string;
    readonly error: string;
  };
  'selfmod:canary_started': {
    readonly previewId: string;
    readonly durationMs: number;
  };
  'selfmod:canary_passed': {
    readonly previewId: string;
  };
  'selfmod:canary_failed': {
    readonly previewId: string;
    readonly reason: string;
  };
  'mod:registered': {
    readonly id: string;
    readonly name: string;
    readonly hooks: readonly string[];
  };
  'mod:failure': {
    readonly id: string;
    readonly event: string;
    readonly error: string;
  };
};

export type SystemLifecycleEventKey = keyof SystemLifecycleEvents;

export const SYSTEM_LIFECYCLE_EVENT_KEYS: readonly SystemLifecycleEventKey[] = [
  'subsystem:registered',
  'capability:state',
  'config:proposed',
  'config:applied',
  'config:rolled_back',
  'grant:conceded',
  'grant:revoked',
  'trust:graduated',
  'trust:demoted',
  'approval:expired',
  'approval:decided',
  'ui:extension_registered',
  'ui:extension_failed',
  'selfmod:canary_started',
  'selfmod:canary_passed',
  'selfmod:canary_failed',
  'mod:registered',
  'mod:failure',
];

export type SystemLifecycleEventHandler<E extends SystemLifecycleEventKey> = (
  payload: SystemLifecycleEvents[E]
) => void | Promise<void>;

export class SystemLifecycleBus {
  public static getInstance(): SystemLifecycleBus {
    return getSystemLifecycleBus();
  }

  private readonly listeners = new Map<SystemLifecycleEventKey, Set<(payload: never) => void | Promise<void>>>();

  public on<E extends SystemLifecycleEventKey>(
    event: E,
    handler: SystemLifecycleEventHandler<E>
  ): () => void {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    handlers.add(handler as (payload: never) => void | Promise<void>);

    return () => {
      handlers?.delete(handler);
      if (handlers && handlers.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  public subscribe<E extends SystemLifecycleEventKey>(
    event: E,
    handler: SystemLifecycleEventHandler<E>
  ): () => void {
    return this.on(event, handler);
  }

  public async emit<E extends SystemLifecycleEventKey>(
    event: E,
    payload: SystemLifecycleEvents[E]
  ): Promise<void> {
    const handlers = this.listeners.get(event);
    if (!handlers || handlers.size === 0) {
      return;
    }

    const promises: Promise<void>[] = [];
    for (const handler of Array.from(handlers)) {
      try {
        const result = handler(payload as never);
        if (result && typeof (result as Promise<void>).then === 'function') {
          promises.push((result as Promise<void>).catch(() => {}));
        }
      } catch {
        continue;
      }
    }

    if (promises.length > 0) {
      await Promise.all(promises);
    }
  }

  public publish<E extends SystemLifecycleEventKey>(
    event: E,
    payload: SystemLifecycleEvents[E]
  ): Promise<void> {
    return this.emit(event, payload);
  }

  public listenerCount(event?: SystemLifecycleEventKey): number {
    if (event) {
      return this.listeners.get(event)?.size || 0;
    }
    let total = 0;
    for (const set of Array.from(this.listeners.values())) {
      total += set.size;
    }
    return total;
  }

  public clear(): void {
    this.listeners.clear();
  }
}

let defaultBusInstance: SystemLifecycleBus | null = null;

export function getSystemLifecycleBus(): SystemLifecycleBus {
  if (!defaultBusInstance) {
    defaultBusInstance = new SystemLifecycleBus();
  }
  return defaultBusInstance;
}

export function resetSystemLifecycleBus(): void {
  if (defaultBusInstance) {
    defaultBusInstance.clear();
  }
  defaultBusInstance = null;
}
