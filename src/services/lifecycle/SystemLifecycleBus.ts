export type SystemLifecycleEvents = {
  'subsystem:registered': {
    readonly subsystemId: string;
    readonly sensitivity: string;
  };
  'config:proposed': {
    readonly approvalId: string;
    readonly subsystemId: string;
    readonly actorId: string;
    readonly rationale: string;
  };
  'config:applied': {
    readonly approvalId: string;
    readonly subsystemId: string;
    readonly choice: string;
    readonly appliedAt: string;
  };
  'config:rolled_back': {
    readonly approvalId: string;
    readonly subsystemId: string;
    readonly reason: string;
    readonly rolledBackAt: string;
  };
  'grant:conceded': {
    readonly grantId: string;
    readonly namespace: string;
    readonly scope: string;
    readonly durationMinutes?: number;
  };
  'grant:revoked': {
    readonly namespace: string;
    readonly count: number;
  };
};

export type SystemLifecycleEventKey = keyof SystemLifecycleEvents;

export type SystemLifecycleEventHandler<E extends SystemLifecycleEventKey> = (
  payload: SystemLifecycleEvents[E]
) => void | Promise<void>;

export class SystemLifecycleBus {
  private readonly listeners = new Map<SystemLifecycleEventKey, Set<SystemLifecycleEventHandler<any>>>();

  public on<E extends SystemLifecycleEventKey>(
    event: E,
    handler: SystemLifecycleEventHandler<E>
  ): () => void {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    handlers.add(handler);

    return () => {
      handlers?.delete(handler);
      if (handlers && handlers.size === 0) {
        this.listeners.delete(event);
      }
    };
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
        const result = handler(payload);
        if (result && typeof (result as Promise<void>).then === 'function') {
          promises.push((result as Promise<void>).catch(() => {}));
        }
      } catch {
        // Individual subscriber error isolated from blocking bus execution
      }
    }

    if (promises.length > 0) {
      await Promise.all(promises);
    }
  }

  public listenerCount(event?: SystemLifecycleEventKey): number {
    if (event) {
      return this.listeners.get(event)?.size || 0;
    }
    let total = 0;
    for (const set of this.listeners.values()) {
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
