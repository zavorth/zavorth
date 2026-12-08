import {
  PluginCapabilityDeniedError,
  type PluginFiberContext,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';

export interface KernelToolLike {
  readonly name: string;
}

export interface ToolRegistryLike<TTool extends KernelToolLike = KernelToolLike> {
  readonly registerTool: (tool: TTool) => void;
  readonly unregisterTool: (name: string) => boolean;
}

export interface KernelCommandLike {
  readonly id: string;
}

export interface CommandRegistryLike<TCommand extends KernelCommandLike = KernelCommandLike> {
  readonly register: (descriptor: TCommand) => void;
  readonly unregister: (id: string) => boolean;
}

export interface ChannelPluginDescriptorLike {
  readonly id: string;
  readonly label?: string;
}

export interface ChannelPluginRegistrationLike {
  readonly id: string;
  readonly plugin: ChannelPluginDescriptorLike;
}

export interface ChannelPluginRegistryLike {
  readonly listChannelPlugins: () => readonly ChannelPluginRegistrationLike[];
  readonly registerChannelPlugin: (plugin: ChannelPluginDescriptorLike) => void;
  readonly unregisterChannelPlugin: (id: string) => void;
}

export interface DynamicModBridgeItem {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly enabled: boolean;
}

function hasCapability(ctx: PluginFiberContext, cap: string): boolean {
  return ctx.permissions.has('*') || ctx.permissions.has(cap);
}

/**
 * Registers a tool inside a plugin's reversible fiber. Automatically unregisters
 * the tool when the plugin is disabled, reloaded, or uninstalled.
 */
export function registerKernelTool<TTool extends KernelToolLike>(
  ctx: PluginFiberContext,
  registry: ToolRegistryLike<TTool>,
  tool: TTool,
): void {
  if (!hasCapability(ctx, 'tool.register')) {
    throw new PluginCapabilityDeniedError(ctx.pluginId, 'tool.register');
  }
  registry.registerTool(tool);
  ctx.effect(() => {
    registry.unregisterTool(tool.name);
  });
}

/**
 * Registers a UniversalCommandDescriptor inside a plugin's reversible fiber.
 * Automatically unregisters the command and all its slash aliases on teardown.
 */
export function registerKernelCommand<TCommand extends KernelCommandLike>(
  ctx: PluginFiberContext,
  registry: CommandRegistryLike<TCommand>,
  descriptor: TCommand,
): void {
  if (!hasCapability(ctx, 'command.register')) {
    throw new PluginCapabilityDeniedError(ctx.pluginId, 'command.register');
  }
  registry.register(descriptor);
  ctx.effect(() => {
    registry.unregister(descriptor.id);
  });
}

/**
 * Synchronizes every channel plugin registered in ChannelPluginRegistry onto
 * ZavorthPluginKernel (`zavorth.channel.<id>`) so channels participate in unified
 * inspection, enable/disable lifecycle, and event bus coordination.
 */
export function syncChannelPluginsToKernel(
  channelRegistry: ChannelPluginRegistryLike,
  kernel: ZavorthPluginKernel,
): readonly string[] {
  const registeredIds: string[] = [];
  for (const entry of channelRegistry.listChannelPlugins()) {
    const kernelId = `zavorth.channel.${entry.id}`;
    registeredIds.push(kernelId);
    kernel.register({
      id: kernelId,
      name: entry.plugin.label || entry.id,
      version: '1.0.0',
      permissions: ['service.provide', 'event.emit'],
      apply: (ctx) => {
        ctx.provide(`channel.${entry.id}`, entry.plugin);
        ctx.effect(() => {
          channelRegistry.unregisterChannelPlugin(entry.id);
        });
      },
    });
  }
  return registeredIds;
}

/**
 * Synchronizes dynamic mods (`create_mod` / `EcosystemExtensionsSubsystem`) onto
 * ZavorthPluginKernel (`zavorth.mod.<id>`) with reversible enable/disable hooks.
 */
export function syncDynamicModToKernel(
  mod: DynamicModBridgeItem,
  kernel: ZavorthPluginKernel,
  callbacks?: {
    readonly onActivate?: (modId: string) => void;
    readonly onDeactivate?: (modId: string) => void;
  },
): () => void {
  const kernelId = `zavorth.mod.${mod.id}`;
  return kernel.register({
    id: kernelId,
    name: mod.name || mod.id,
    version: '1.0.0',
    permissions: ['service.provide', 'event.emit'],
    enabledByDefault: mod.enabled,
    apply: (ctx) => {
      callbacks?.onActivate?.(mod.id);
      ctx.provide(`mod.${mod.id}`, mod);
      ctx.effect(() => {
        callbacks?.onDeactivate?.(mod.id);
      });
    },
  });
}
