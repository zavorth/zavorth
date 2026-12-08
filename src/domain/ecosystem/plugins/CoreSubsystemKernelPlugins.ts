import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import {
  buildCreatorModePromptContext,
  getCreatorPresetDescriptor,
} from './ZavorthCreatorPreset.js';

export const CORE_SUBSYSTEM_PLUGIN_IDS = {
  providers: 'zavorth.core.providers',
  sessions: 'zavorth.core.sessions',
  memory: 'zavorth.core.memory',
  autonomy: 'zavorth.core.autonomy',
  orchestration: 'zavorth.core.orchestration',
  creator: 'zavorth.core.creator',
  tools: 'zavorth.core.tools',
  mcp: 'zavorth.core.mcp',
} as const;

export interface CoreSubsystemDescriptor {
  readonly subsystem: keyof typeof CORE_SUBSYSTEM_PLUGIN_IDS;
  readonly pluginId: string;
  readonly status: 'ready' | 'wired';
  readonly capabilities: readonly string[];
}

export interface CoreSubsystemRuntimeBindings {
  readonly llmRuntime?: unknown;
  readonly providerRegistry?: unknown;
  readonly sessionStore?: unknown;
  readonly memoryManager?: unknown;
  readonly compactionService?: unknown;
  readonly cronScheduler?: unknown;
  readonly autonomyEngine?: unknown;
  readonly swarmCoordinator?: unknown;
  readonly subagentRegistry?: unknown;
  readonly toolRuntime?: unknown;
  readonly mcpRuntime?: unknown;
  readonly onDisposeSubsystem?: (subsystem: keyof typeof CORE_SUBSYSTEM_PLUGIN_IDS) => void;
}

function createDescriptor(
  subsystem: keyof typeof CORE_SUBSYSTEM_PLUGIN_IDS,
  wired: boolean,
  capabilities: readonly string[],
): CoreSubsystemDescriptor {
  return {
    subsystem,
    pluginId: CORE_SUBSYSTEM_PLUGIN_IDS[subsystem],
    status: wired ? 'wired' : 'ready',
    capabilities,
  };
}

/**
 * Registers Zavorth's core backend planes (Providers, Sessions, Memory, Autonomy,
 * and Orchestration) as first-class, independently disposable kernel plugins.
 */
export function registerCoreSubsystemPluginsOnKernel(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  bindings: CoreSubsystemRuntimeBindings = {},
): () => void {
  const disposers: Array<() => void> = [];

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
      name: 'Zavorth Core Providers & LLM Runtime',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'llm.runtime',
          bindings.llmRuntime ??
            createDescriptor('providers', Boolean(bindings.llmRuntime), ['chat', 'stream', 'tools']),
        );
        ctx.provide(
          'providers.registry',
          bindings.providerRegistry ??
            createDescriptor('providers', Boolean(bindings.providerRegistry), ['oauth', 'api-key', 'local']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('providers');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.sessions,
      name: 'Zavorth Core Sessions & Persistence',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'sessions.store',
          bindings.sessionStore ??
            createDescriptor('sessions', Boolean(bindings.sessionStore), ['sqlite', 'transcripts', 'branches']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('sessions');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.memory,
      name: 'Zavorth Core Memory & Context Compaction',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'memory.manager',
          bindings.memoryManager ??
            createDescriptor('memory', Boolean(bindings.memoryManager), ['episodic', 'semantic', 'recall']),
        );
        ctx.provide(
          'context.compaction',
          bindings.compactionService ??
            createDescriptor('memory', Boolean(bindings.compactionService), ['summarize', 'prune']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('memory');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.autonomy,
      name: 'Zavorth Core Autonomy & Cron Scheduler',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'scheduler.cron',
          bindings.cronScheduler ??
            createDescriptor('autonomy', Boolean(bindings.cronScheduler), ['cron', 'timers', 'heartbeat']),
        );
        ctx.provide(
          'autonomy.engine',
          bindings.autonomyEngine ??
            createDescriptor('autonomy', Boolean(bindings.autonomyEngine), ['execution-loop', 'self-repair']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('autonomy');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.orchestration,
      name: 'Zavorth Core Swarm & Subagent Orchestration',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'orchestration.swarm',
          bindings.swarmCoordinator ??
            createDescriptor('orchestration', Boolean(bindings.swarmCoordinator), ['swarm', 'blackboard']),
        );
        ctx.provide(
          'orchestration.subagents',
          bindings.subagentRegistry ??
            createDescriptor('orchestration', Boolean(bindings.subagentRegistry), ['spawn', 'handoff']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('orchestration');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.creator,
      name: 'Zavorth Forge Creator Mode',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide('creator.preset', getCreatorPresetDescriptor());
        ctx.provide('creator.promptBuilder', buildCreatorModePromptContext);
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('creator');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.tools,
      name: 'Zavorth Core Tool Runtime',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'tools.runtime',
          bindings.toolRuntime ??
            createDescriptor('tools', Boolean(bindings.toolRuntime), ['execute', 'schemas', 'forge']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('tools');
        });
      },
    }),
  );

  disposers.push(
    kernel.register({
      id: CORE_SUBSYSTEM_PLUGIN_IDS.mcp,
      name: 'Zavorth Core MCP Runtime',
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(
          'mcp.runtime',
          bindings.mcpRuntime ??
            createDescriptor('mcp', Boolean(bindings.mcpRuntime), ['servers', 'sse', 'tools']),
        );
        ctx.effect(() => {
          bindings.onDisposeSubsystem?.('mcp');
        });
      },
    }),
  );

  return () => {
    for (const dispose of disposers.splice(0).reverse()) {
      dispose();
    }
  };
}

/**
 * Runtime gate helper allowing core consumers to check whether a subsystem service
 * is currently active and provided inside ZavorthPluginKernel.
 */
export function isKernelSubsystemActive(
  serviceKey: string,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
): boolean {
  return kernel.getService(serviceKey) !== undefined;
}
