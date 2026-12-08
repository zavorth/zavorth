import { ServiceTokens, isDynamicToken } from './ServiceTokens.js';
import type { ServiceToken } from './ServiceTokens.js';
import { logger } from '../logger.js';
import { getSharedZavorthPluginKernel } from '../domain/ecosystem/plugins/ZavorthPluginKernel.js';

export type ServiceDisposer = () => void;

export interface ServiceResolver {
  get<T>(token: ServiceToken<T>): T;
  resolve<T extends object>(token: ServiceToken<T>): T;
  has<T>(token: ServiceToken<T>): boolean;
}

export type ServiceFactory<T> = (resolver: ServiceResolver) => T;

export class ServiceRegistry {
  private static readonly services = new Map<symbol, unknown>();
  private static readonly factories = new Map<symbol, ServiceFactory<never>>();
  private static readonly disposables = new Map<symbol, ServiceDisposer>();
  private static readonly resolving = new Set<symbol>();
  private static readonly hotSwapHistory = new Map<symbol, unknown[]>();
  private static readonly resolver: ServiceResolver = {
    get: <T>(token: ServiceToken<T>): T => ServiceRegistry.get(token),
    resolve: <T extends object>(token: ServiceToken<T>): T => ServiceRegistry.resolve(token),
    has: <T>(token: ServiceToken<T>): boolean => ServiceRegistry.has(token),
  };

  private constructor() {
    // Prevent instantiation
  }

  private static kernelPluginId(token: ServiceToken<unknown>): string {
    return `zavorth.service.${token.description}`;
  }

  private static kernelServiceKey(token: ServiceToken<unknown>): string {
    return `service.${token.description}`;
  }

  private static syncToKernel<T>(token: ServiceToken<T>, instance: T): void {
    const kernel = getSharedZavorthPluginKernel();
    const pluginId = this.kernelPluginId(token as ServiceToken<unknown>);
    const serviceKey = this.kernelServiceKey(token as ServiceToken<unknown>);
    kernel.register({
      id: pluginId,
      name: token.description,
      version: '1.0.0',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide(serviceKey, instance);
      },
    });
  }

  private static removeFromKernel<T>(token: ServiceToken<T>): void {
    getSharedZavorthPluginKernel().unregister(
      this.kernelPluginId(token as ServiceToken<unknown>),
    );
  }

  private static isDisabledInKernel<T>(token: ServiceToken<T>): boolean {
    const state = getSharedZavorthPluginKernel().getPluginState(
      this.kernelPluginId(token as ServiceToken<unknown>),
    );
    return state !== null && state !== 'active';
  }

  private static validateToken<T>(token: ServiceToken<T>): void {
    if (!token || !token.id || !token.description) {
      throw new Error('Rejected: Invalid or empty service token.');
    }
    const isKnown =
      isDynamicToken(token) ||
      Object.values(ServiceTokens).some(
        (t) => t === token || (t.id === token.id && t.description === token.description),
      );
    if (!isKnown) {
      throw new Error('Rejected: Attempted to use an unknown or forged service token.');
    }
  }

  public static resolve<T extends object>(token: ServiceToken<T>): T {
    this.validateToken(token);
    return new Proxy({} as T, {
      get: (_target, prop) => {
        const currentInstance = ServiceRegistry.get(token);
        const value = Reflect.get(currentInstance as object, prop, currentInstance);
        if (typeof value === 'function') {
          return (value as Function).bind(currentInstance);
        }
        return value;
      },
      set: (_target, prop, value) => {
        const currentInstance = ServiceRegistry.get(token);
        return Reflect.set(currentInstance as object, prop, value, currentInstance);
      },
      has: (_target, prop) => {
        const currentInstance = ServiceRegistry.get(token);
        return Reflect.has(currentInstance as object, prop);
      },
    });
  }

  public static async hotSwap<T>(
    token: ServiceToken<T>,
    nextInstance: T,
  ): Promise<{
    previousInstance: T | null;
    rollback: () => Promise<void>;
    commit: () => Promise<void>;
  }> {
    this.validateToken(token);
    if (nextInstance === undefined || nextInstance === null) {
      throw new Error(`Cannot hotSwap null or undefined instance for service "${token.description}".`);
    }

    if (typeof (nextInstance as unknown as { healthcheck?: () => unknown }).healthcheck === 'function') {
      const isHealthy = await Promise.resolve(
        (nextInstance as unknown as { healthcheck: () => unknown }).healthcheck(),
      );
      if (isHealthy === false) {
        throw new Error(`HotSwap rejected: Healthcheck failed on new instance for "${token.description}".`);
      }
    }

    const previous = (this.services.get(token.id) as T) ?? null;

    if (previous !== null) {
      const history = this.hotSwapHistory.get(token.id) || [];
      history.push(previous);
      this.hotSwapHistory.set(token.id, history);
    }

    this.services.set(token.id, nextInstance);
    this.factories.delete(token.id);
    this.syncToKernel(token, nextInstance);

    logger.info(`[ServiceRegistry] Hot-swapped instance for service "${token.description}"`);

    const commit = async () => {
      if (previous && typeof (previous as unknown as { dispose?: () => unknown }).dispose === 'function') {
        try {
          await Promise.resolve((previous as unknown as { dispose: () => unknown }).dispose());
        } catch (err: unknown) {
          logger.warn(`[ServiceRegistry] Teardown warning on consolidated instance of "${token.description}":`, err);
        }
      }
    };

    const rollback = async () => {
      if (nextInstance && typeof (nextInstance as unknown as { dispose?: () => unknown }).dispose === 'function') {
        try {
          await Promise.resolve((nextInstance as unknown as { dispose: () => unknown }).dispose());
        } catch (err: unknown) {
          logger.warn(`[ServiceRegistry] Teardown warning on rejected instance of "${token.description}":`, err);
        }
      }
      if (previous !== null) {
        this.services.set(token.id, previous);
        this.syncToKernel(token, previous);
        logger.info(`[ServiceRegistry] Rolled back hot-swap for service "${token.description}"`);
      } else {
        this.services.delete(token.id);
        this.removeFromKernel(token);
        logger.info(`[ServiceRegistry] Evicted hot-swapped service "${token.description}"`);
      }
    };

    return { previousInstance: previous, rollback, commit };
  }

  public static register<T>(
    token: ServiceToken<T>,
    instance: T,
    options?: { allowOverride?: boolean },
  ): void {
    this.validateToken(token);
    if (instance === undefined || instance === null) {
      throw new Error(`Cannot register null or undefined instance for service "${token.description}".`);
    }
    if ((this.services.has(token.id) || this.factories.has(token.id)) && !options?.allowOverride) {
      throw new Error(`Duplicate service registration: Service "${token.description}" is already registered.`);
    }
    this.services.set(token.id, instance);
    this.syncToKernel(token, instance);
  }

  public static registerOrReplace<T>(token: ServiceToken<T>, instance: T): void {
    this.register(token, instance, { allowOverride: true });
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

  public static registerOnce<T>(
    token: ServiceToken<T>,
    instanceOrFactory: T | ServiceFactory<T>,
  ): void {
    if (!this.has(token)) {
      if (typeof instanceOrFactory === 'function') {
        this.registerFactory(token, instanceOrFactory as ServiceFactory<T>);
      } else {
        this.register(token, instanceOrFactory);
      }
    }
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
      this.removeFromKernel(token);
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
    if (this.isDisabledInKernel(token)) {
      throw new Error(`Service disabled in ZavorthPluginKernel: "${token.description}".`);
    }
    const kernelInstance = getSharedZavorthPluginKernel().getService<T>(
      this.kernelServiceKey(token as ServiceToken<unknown>),
    );
    if (kernelInstance !== undefined) {
      return kernelInstance;
    }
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
      this.syncToKernel(token, resolved as T);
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
      if (this.isDisabledInKernel(token)) {
        return false;
      }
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
    const kernel = getSharedZavorthPluginKernel();
    for (const entry of kernel.snapshot().plugins) {
      if (entry.id.startsWith('zavorth.service.')) {
        kernel.unregister(entry.id);
      }
    }
    this.services.clear();
    this.disposables.clear();
    this.factories.clear();
    this.resolving.clear();
  }
}
