import { ServiceTokens } from './ServiceTokens.js';
import type { ServiceToken } from './ServiceTokens.js';
import { logger } from '../logger.js';

export type ServiceDisposer = () => void;

export interface ServiceResolver {
  get<T>(token: ServiceToken<T>): T;
  has<T>(token: ServiceToken<T>): boolean;
}

export type ServiceFactory<T> = (resolver: ServiceResolver) => T;

export class ServiceRegistry {
  private static readonly services = new Map<symbol, unknown>();
  private static readonly factories = new Map<symbol, ServiceFactory<never>>();
  private static readonly disposables = new Map<symbol, ServiceDisposer>();
  private static readonly resolving = new Set<symbol>();
  private static readonly resolver: ServiceResolver = {
    get: <T>(token: ServiceToken<T>): T => ServiceRegistry.get(token),
    has: <T>(token: ServiceToken<T>): boolean => ServiceRegistry.has(token),
  };

  private constructor() {
    // Prevent instantiation
  }

  private static validateToken<T>(token: ServiceToken<T>): void {
    if (!token || !token.id || !token.description) {
      throw new Error('Rejected: Invalid or empty service token.');
    }
    const isKnown = Object.values(ServiceTokens).some(
      (t) => t === token || (t.id === token.id && t.description === token.description),
    );
    if (!isKnown) {
      throw new Error('Rejected: Attempted to use an unknown or forged service token.');
    }
  }

  public static register<T>(token: ServiceToken<T>, instance: T): void {
    this.validateToken(token);
    if (instance === undefined || instance === null) {
      throw new Error(`Cannot register null or undefined instance for service "${token.description}".`);
    }
    if (this.services.has(token.id) || this.factories.has(token.id)) {
      throw new Error(`Duplicate service registration: Service "${token.description}" is already registered.`);
    }
    this.services.set(token.id, instance);
  }

  public static registerFactory<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
    this.validateToken(token);
    if (!factory || typeof factory !== 'function') {
      throw new Error(`Rejected: Service factory for "${token.description}" must be a function.`);
    }
    if (this.services.has(token.id) || this.factories.has(token.id)) {
      throw new Error(`Duplicate service registration: Service "${token.description}" is already registered.`);
    }
    this.factories.set(token.id, factory as ServiceFactory<never>);
  }

  public static registerDisposable<T>(
    token: ServiceToken<T>,
    instance: T,
    onDispose?: () => void,
  ): ServiceDisposer {
    this.register(token, instance);
    let disposed = false;
    const disposer: ServiceDisposer = () => {
      if (disposed) {
        return;
      }
      disposed = true;
      this.services.delete(token.id);
      this.disposables.delete(token.id);
      if (onDispose) {
        try {
          onDispose();
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error(`Service "${token.description}" disposer failed during teardown: ${message}`);
        }
      }
    };
    this.disposables.set(token.id, disposer);
    return disposer;
  }

  public static attachDisposable<T>(token: ServiceToken<T>, onDispose: () => void): void {
    if (!this.disposables.has(token.id)) {
      this.disposables.set(token.id, onDispose);
    }
  }

  public static get<T>(token: ServiceToken<T>): T {
    this.validateToken(token);
    const instance = this.services.get(token.id);
    if (instance !== undefined) {
      return instance as T;
    }
    const factory = this.factories.get(token.id);
    if (factory) {
      if (this.resolving.has(token.id)) {
        throw new Error(`Circular service dependency while resolving "${token.description}".`);
      }
      this.resolving.add(token.id);
      let resolved: unknown;
      try {
        resolved = factory(this.resolver);
      } finally {
        this.resolving.delete(token.id);
      }
      this.factories.delete(token.id);
      this.services.set(token.id, resolved);
      return resolved as T;
    }
    throw new Error(`Service not found: "${token.description}" has not been registered in the container.`);
  }

  public static has<T>(token: ServiceToken<T>): boolean {
    if (!token || !token.id) {
      return false;
    }
    try {
      this.validateToken(token);
      return this.services.has(token.id) || this.factories.has(token.id);
    } catch {
      return false;
    }
  }

  public static disposeAll(): void {
    const ordered = Array.from(this.disposables.values()).reverse();
    for (const disposer of ordered) {
      disposer();
    }
    this.factories.clear();
  }

  public static resetForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('resetForTests is only allowed in test environment');
    }
    this.disposeAll();
    this.services.clear();
    this.disposables.clear();
    this.factories.clear();
    this.resolving.clear();
  }
}
