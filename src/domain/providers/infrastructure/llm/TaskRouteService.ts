import {
  normalizeTaskRouteBinding,
  normalizeTaskRouteKey,
  parseTaskRouteKey,
  type TaskRouteBinding,
  type TaskRouteSource,
  type TaskRouteTable,
} from '../../../../contracts/runtime/TaskRouteContract.js';
import { TaskRouteStoreService } from './TaskRouteStoreService.js';

export type TaskRouteResolution = {
  key: string;
  binding: TaskRouteBinding;
};

export class TaskRouteService {
  private readonly store: TaskRouteStoreService;

  constructor(options?: { store?: TaskRouteStoreService }) {
    this.store = options?.store || new TaskRouteStoreService();
  }

  public getConfig(scopeId: string): TaskRouteTable {
    return this.store.load(scopeId);
  }

  public load(scopeId: string): TaskRouteTable {
    return this.getConfig(scopeId);
  }

  public save(scopeId: string, cfg: TaskRouteTable): TaskRouteTable {
    return this.store.save(scopeId, cfg);
  }

  public setRoute(
    scopeId: string,
    key: string,
    binding: TaskRouteBinding | Record<string, unknown>,
    source: TaskRouteSource = 'system',
  ): TaskRouteTable {
    const normalizedKey = normalizeTaskRouteKey(key);
    const normalizedBinding = normalizeTaskRouteBinding(binding);
    if (!normalizedKey) {
      throw new Error('Task route key is required.');
    }
    if (!normalizedBinding) {
      throw new Error('Task route binding requires a provider and a valid effort/role.');
    }
    const cfg = this.store.load(scopeId);
    cfg.routes[normalizedKey] = normalizedBinding;
    cfg.source = source;
    return this.store.save(scopeId, cfg);
  }

  public removeRoute(
    scopeId: string,
    key: string,
    source: TaskRouteSource = 'system',
  ): TaskRouteTable {
    const normalizedKey = normalizeTaskRouteKey(key);
    const cfg = this.store.load(scopeId);
    if (normalizedKey in cfg.routes) {
      delete cfg.routes[normalizedKey];
      cfg.source = source;
      return this.store.save(scopeId, cfg);
    }
    return cfg;
  }

  public resolveRoute(
    scopeId: string,
    taskKind: string,
    taskSubtype?: string | null,
  ): TaskRouteResolution | null {
    const cfg = this.store.load(scopeId);
    for (const key of parseTaskRouteKey(taskKind, taskSubtype)) {
      const binding = cfg.routes[key];
      if (binding) {
        return { key, binding };
      }
    }
    return null;
  }

  public listRoutes(scopeId: string): Array<{ key: string } & TaskRouteBinding> {
    const cfg = this.store.load(scopeId);
    return Object.entries(cfg.routes)
      .map(([key, binding]) => ({ key, ...binding }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }
}
