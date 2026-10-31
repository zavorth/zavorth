/**
 * Zavorth Plugin SDK - Central Plugin Registry.
 * Manages plugin lifecycles, active tools, event emitters, and security scopes.
 */

import { logger } from '../../../logger.js';
import type { BaseTool } from '../tools/BaseTool.js';
import type { ZavorthPlugin, PluginContext, PluginLifecycleHooks, PluginStorage, PluginLogger, PluginEventBus } from './types.js';
import { PluginSandbox } from './sandbox.js';
import { attachSystemLifecycleToPluginEvents } from './lifecycleBridge.js';
import {
  CapabilityAccessDeniedException,
  createAttenuatedPluginContext,
  resolveCapabilityProfile,
} from './ZavorthPluginCapabilityProfileContract.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import {
  PermissivePluginGovernanceAdapter,
  type PluginGovernancePort,
} from './PluginGovernanceContract.js';
import type { ILlmProvider } from '../../providers/domain/ports/ILanguageModelProvider.js';
import {
  ProviderPluginSeam,
  type ProviderPlugin,
  type ProviderPluginMetadata,
} from '../../providers/infrastructure/plugin/ProviderPluginSeam.js';

export interface InstalledPluginRecord {
  id: string;
  plugin: ZavorthPlugin;
  sandbox: PluginSandbox;
  /** Null when admission governance blocked the plugin before initialization. */
  context: PluginContext | null;
  registeredTools: Map<string, BaseTool>;
  hooks: PluginLifecycleHooks[];
  /** Every contribution (tool, hook, event listener) registers a disposer here; unload runs them in LIFO order. */
  disposers: Array<() => void>;
  status: 'active' | 'disabled' | 'error' | 'blocked';
  loadedAt: string;
  error?: string;
}

export class PluginSdkRegistry {
  private static instance: PluginSdkRegistry | null = null;
  private readonly installed = new Map<string, InstalledPluginRecord>();
  private readonly eventListeners = new Map<string, Set<(payload: unknown) => void | Promise<void>>>();

  public static getInstance(): PluginSdkRegistry {
    if (!this.instance) {
      this.instance = new PluginSdkRegistry();
    }
    return this.instance;
  }

  constructor(private readonly governancePort: PluginGovernancePort = new PermissivePluginGovernanceAdapter()) {
    attachSystemLifecycleToPluginEvents((event, payload) => this.dispatchEvent(event, payload));
  }

  private dispatchEvent(event: string, payload: unknown): void {
    const handlers = this.eventListeners.get(event);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      try {
        void handler(payload);
      } catch (err: unknown) {
        logger.warn(`[PluginRegistry] Event handler error for "${event}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  public async registerAndInitialize(plugin: ZavorthPlugin, config: Record<string, unknown> = {}): Promise<InstalledPluginRecord> {
    const pluginId = plugin.id;
    const existing = this.installed.get(pluginId);

    // Admission gate: runs before any context is built and before any plugin
    // code executes. A denied plugin never reaches initialize().
    const authorization = await this.governancePort.authorize(plugin.manifest);
    if (authorization.allowed === false) {
      const blockedRecord: InstalledPluginRecord = {
        id: pluginId,
        plugin,
        sandbox: new PluginSandbox(pluginId, plugin.manifest),
        context: null,
        registeredTools: new Map(),
        hooks: [],
        disposers: [],
        status: 'blocked',
        loadedAt: new Date().toISOString(),
        error: `[${authorization.code}] ${authorization.reason}`,
      };
      logger.error(`[PluginRegistry] Governance blocked plugin "${pluginId}": ${blockedRecord.error}`);
      this.installed.set(pluginId, blockedRecord);
      return blockedRecord;
    }

    const sandbox = new PluginSandbox(pluginId, plugin.manifest);
    const registeredTools = new Map<string, BaseTool>();
    const hooks: PluginLifecycleHooks[] = [];
    const disposers: Array<() => void> = [];

    const scopedLogger: PluginLogger = {
      debug: (msg, ...args) => logger.debug(`[Plugin:${pluginId}] ${msg}`, ...args),
      info: (msg, ...args) => logger.info(`[Plugin:${pluginId}] ${msg}`, ...args),
      warn: (msg, ...args) => logger.warn(`[Plugin:${pluginId}] ${msg}`, ...args),
      error: (msg, ...args) => logger.error(`[Plugin:${pluginId}] ${msg}`, ...args),
    };

    const inMemoryStorage = new Map<string, unknown>();
    const scopedStorage: PluginStorage = {
      get: async <T>(key: string) => (inMemoryStorage.get(key) as T) ?? null,
      set: async <T>(key: string, val: T) => { inMemoryStorage.set(key, val); },
      delete: async (key: string) => inMemoryStorage.delete(key),
      clear: async () => { inMemoryStorage.clear(); },
      listKeys: async () => Array.from(inMemoryStorage.keys()),
    };

    const scopedEventBus: PluginEventBus = {
      on: (event: string, handler: (payload: unknown) => void | Promise<void>) => {
        if (!this.eventListeners.has(event)) {
          this.eventListeners.set(event, new Set());
        }
        this.eventListeners.get(event)!.add(handler);
        const removeListener = () => {
          this.eventListeners.get(event)?.delete(handler);
        };
        disposers.push(removeListener);
        return () => {
          const index = disposers.indexOf(removeListener);
          if (index >= 0) {
            disposers.splice(index, 1);
          }
          removeListener();
        };
      },
      emit: (event: string, payload: unknown) => {
        this.dispatchEvent(event, payload);
      },
    };

    const profile = resolveCapabilityProfile(plugin.manifest, {
      onProfileResolved: (input) => {
        if (input.kind === 'legacy_unrestricted') {
          logger.warn(`[PluginRegistry] Legacy capability profile: plugin "${input.pluginId}" ${input.reason}`);
        }
      },
    });

    const middlewareChainService = ServiceRegistry.has(ServiceTokens.MiddlewareChainService)
      ? ServiceRegistry.get(ServiceTokens.MiddlewareChainService)
      : null;

    const context: PluginContext = {
      pluginId,
      manifest: plugin.manifest,
      logger: scopedLogger,
      storage: scopedStorage,
      events: scopedEventBus,
      config,
      registerTool: (tool: BaseTool) => {
        registeredTools.set(tool.name, tool);
        scopedLogger.info(`Registered dynamic tool: "${tool.name}"`);
        const removeTool = () => {
          registeredTools.delete(tool.name);
        };
        disposers.push(removeTool);
        return () => {
          const index = disposers.indexOf(removeTool);
          if (index >= 0) {
            disposers.splice(index, 1);
          }
          removeTool();
        };
      },
      unregisterTool: (toolName: string) => registeredTools.delete(toolName),
      registerHook: (hook: PluginLifecycleHooks) => {
        hooks.push(hook);
        const removeHook = () => {
          const index = hooks.indexOf(hook);
          if (index >= 0) {
            hooks.splice(index, 1);
          }
        };
        disposers.push(removeHook);
        return () => {
          const index = disposers.indexOf(removeHook);
          if (index >= 0) {
            disposers.splice(index, 1);
          }
          removeHook();
        };
      },
      hasPermission: (perm) => sandbox.hasPermission(perm),
      fetch: (url, init) => sandbox.fetch(url, init),
      fs: {
        readFile: (target, encoding) => sandbox.readFile(target, encoding),
        writeFile: (target, content) => sandbox.writeFile(target, content),
      },
      exec: (command, argv, options) => sandbox.exec(command, argv, options),
      assertWebSocket: (url) => sandbox.assertWebSocket(url),
      registerMiddleware: (input) => {
        if (profile.kind !== 'legacy_unrestricted') {
          sandbox.assertPermission('middleware.intercept', 'register middleware on the governed chain');
        }
        if (!middlewareChainService) {
          throw new Error(`[PluginRegistry] Middleware chain service is not available; cannot register middleware for "${pluginId}".`);
        }
        middlewareChainService.register({
          handlerName: input.handlerName,
          tier: 'plugin',
          handler: input.handler,
        });
      },
      registerProvider: (
        provider: ProviderPlugin | ILlmProvider,
        metaOverride?: Partial<ProviderPluginMetadata>,
      ) => {
        let pluginDescriptor: ProviderPlugin;
        if ('metadata' in provider && typeof (provider as ProviderPlugin).createProvider === 'function') {
          pluginDescriptor = provider as ProviderPlugin;
        } else {
          const llm = provider as ILlmProvider;
          const providerId = (metaOverride?.id || llm.name || pluginId).toLowerCase();
          pluginDescriptor = {
            metadata: {
              id: providerId,
              label: metaOverride?.label || llm.name || pluginId,
              protocol: metaOverride?.protocol || 'openai_compatible',
              baseUrl: metaOverride?.baseUrl ?? null,
              credentialEnv: metaOverride?.credentialEnv ?? null,
              defaultModel: metaOverride?.defaultModel || 'default',
              ...metaOverride,
            },
            createProvider: () => llm,
            isAvailable: () => true,
          };
        }
        ProviderPluginSeam.register(pluginDescriptor);
        scopedLogger.info(`Registered dynamic LLM provider: "${pluginDescriptor.metadata.id}"`);
        const removeProvider = () => {
          ProviderPluginSeam.unregister(pluginDescriptor.metadata.id);
        };
        disposers.push(removeProvider);
        this.dispatchEvent('plugin:provider_registered', {
          pluginId,
          providerId: pluginDescriptor.metadata.id,
        });
        return () => {
          const idx = disposers.indexOf(removeProvider);
          if (idx >= 0) {
            disposers.splice(idx, 1);
          }
          removeProvider();
        };
      },
    };

    const deliveredContext = createAttenuatedPluginContext(context, profile);

    const record: InstalledPluginRecord = {
      id: pluginId,
      plugin,
      sandbox,
      context: deliveredContext,
      registeredTools,
      hooks,
      disposers,
      status: 'active',
      loadedAt: new Date().toISOString(),
    };

    try {
      await plugin.initialize(deliveredContext);
    } catch (err: unknown) {
      record.status = 'error';
      record.error = err instanceof Error ? err.message : String(err);
      if (err instanceof CapabilityAccessDeniedException) {
        logger.error(`[PluginRegistry] Capability violation at initialize() in "${pluginId}": denied capability "${err.deniedCapability}"; plugin marked failed_to_load, no host crash.`);
      }
      if (existing) {
        // Surgical rollback: the previous version keeps running untouched.
        logger.error(`[PluginRegistry] Failed to initialize replacement for "${pluginId}"; previous version stays active: ${record.error}`);
        return record;
      }
      this.installed.set(pluginId, record);
      logger.error(`[PluginRegistry] Failed to initialize plugin "${pluginId}": ${record.error}`);
      return record;
    }

    if (existing) {
      await this.disposeRecord(existing);
    }
    this.installed.set(pluginId, record);
    logger.info(`[PluginRegistry] Successfully loaded and initialized plugin "${pluginId}" v${plugin.manifest.version}.`);
    return record;
  }

  public async unload(pluginId: string, options?: { confirmed?: boolean }): Promise<boolean> {
    const record = this.installed.get(pluginId);
    if (!record) return false;

    if (options?.confirmed !== true) {
      logger.warn(`[PluginRegistry] Mutation blocked: explicit operator confirmation required to unload plugin "${pluginId}".`);
      return false;
    }

    await this.disposeRecord(record);
    logger.info(`[PluginRegistry] Unloaded plugin "${pluginId}".`);
    return true;
  }

  /** Runs the plugin shutdown plus every scoped disposer in LIFO order. Internal replacement path; no confirmation gate. */
  private async disposeRecord(record: InstalledPluginRecord): Promise<void> {
    try {
      if (typeof record.plugin.shutdown === 'function') {
        await record.plugin.shutdown();
      }
    } catch (err: unknown) {
      logger.warn(`[PluginRegistry] Error during plugin "${record.id}" shutdown: ${err instanceof Error ? err.message : String(err)}`);
    }
    for (const dispose of [...record.disposers].reverse()) {
      try {
        dispose();
      } catch (err: unknown) {
        logger.warn(`[PluginRegistry] Disposer error for plugin "${record.id}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    record.disposers.length = 0;
    this.installed.delete(record.id);
  }

  public getPlugin(pluginId: string): InstalledPluginRecord | undefined {
    return this.installed.get(pluginId);
  }

  public listPlugins(): InstalledPluginRecord[] {
    return Array.from(this.installed.values());
  }

  public getAllTools(): BaseTool[] {
    const tools: BaseTool[] = [];
    for (const record of this.installed.values()) {
      if (record.status === 'active') {
        for (const tool of record.registeredTools.values()) {
          tools.push(tool);
        }
      }
    }
    return tools;
  }

  /**
   * Returns all active hooks registered across loaded plugins.
   */
  public getAllHooks(): PluginLifecycleHooks[] {
    const allHooks: PluginLifecycleHooks[] = [];
    for (const record of this.installed.values()) {
      if (record.status === 'active') {
        allHooks.push(...record.hooks);
      }
    }
    return allHooks;
  }

  /**
   * Executes a pipeline of transformation hooks in sequential waterfall mode.
   * The output value of hook n is passed as the input to hook n+1.
   */
  public async executeWaterfall<T>(
    hookFn: (hook: PluginLifecycleHooks, current: T) => Promise<T> | T,
    initialValue: T,
  ): Promise<T> {
    let current = initialValue;
    const hooks = this.getAllHooks();
    for (const hook of hooks) {
      try {
        current = await hookFn(hook, current);
      } catch (err: unknown) {
        logger.warn(`[PluginRegistry] Waterfall hook execution error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return current;
  }

  /**
   * Executes notification hooks in parallel (broadcast mode).
   */
  public async executeBroadcast(
    hookFn: (hook: PluginLifecycleHooks) => Promise<void> | void,
  ): Promise<void> {
    const hooks = this.getAllHooks();
    await Promise.allSettled(
      hooks.map(async (hook) => {
        try {
          await hookFn(hook);
        } catch (err: unknown) {
          logger.warn(`[PluginRegistry] Broadcast hook error: ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );
  }

  public clear(): void {
    this.installed.clear();
    this.eventListeners.clear();
  }
}
