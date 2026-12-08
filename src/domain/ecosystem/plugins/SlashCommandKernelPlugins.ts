import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import {
  registerKernelCommand,
  type KernelCommandLike,
} from './BackendPluginKernelBridges.js';
import { globalCommandRegistry } from '../../execution/infrastructure/commands/UniversalCommandRegistry.js';
import type { UniversalCommandDescriptor } from '../../../contracts/commands/UniversalCommandContract.js';

export interface SlashCommandPluginGroup {
  readonly pluginId: string;
  readonly name: string;
  readonly commands: readonly UniversalCommandDescriptor[];
}

/**
 * Registers UniversalCommandDescriptors onto ZavorthPluginKernel grouped by category
 * so each command group owns a reversible fiber (`disable`/`enable`/`reload` unregisters its aliases).
 */
export function registerBuiltinSlashCommandPluginsOnKernel(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  registry: {
    register(descriptor: KernelCommandLike): void;
    unregister(commandId: string): boolean;
  } = globalCommandRegistry,
  descriptors: readonly UniversalCommandDescriptor[] = [],
): () => void {
  const byCategory = new Map<string, UniversalCommandDescriptor[]>();
  for (const descriptor of descriptors) {
    const category = (descriptor.group || 'general').toLowerCase();
    const bucket = byCategory.get(category) ?? [];
    bucket.push(descriptor);
    byCategory.set(category, bucket);
  }

  const disposers: Array<() => void> = [];
  for (const [category, commands] of byCategory.entries()) {
    const pluginId = `zavorth.commands.${category}`;
    disposers.push(
      kernel.register({
        id: pluginId,
        name: `Zavorth Slash Commands (${category})`,
        version: '1.0.0',
        permissions: ['command.register', 'service.provide'],
        apply: (ctx) => {
          for (const cmd of commands) {
            registerKernelCommand(ctx, registry, cmd);
          }
          ctx.provide(`commands.group.${category}`, commands.map((c) => c.id));
        },
      }),
    );
  }

  return () => {
    for (const dispose of disposers.splice(0).reverse()) {
      dispose();
    }
  };
}

/**
 * Registers core CLI slash-command groups (`zavorth.commands.plugin.<id>`) onto ZavorthPluginKernel
 * so migrated slash commands execute through the unified plugin registry while preserving legacy fallback.
 */
export function registerMigratedSlashCommandPlugin(
  descriptor: UniversalCommandDescriptor,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  registry: {
    register(descriptor: KernelCommandLike): void;
    unregister(commandId: string): boolean;
  } = globalCommandRegistry,
): () => void {
  const pluginId = `zavorth.commands.migrated.${descriptor.id}`;
  return kernel.register({
    id: pluginId,
    name: `Slash Command: ${descriptor.id}`,
    version: '1.0.0',
    permissions: ['command.register', 'service.provide'],
    apply: (ctx) => {
      registerKernelCommand(ctx, registry, descriptor);
      ctx.provide(`commands.migrated.${descriptor.id}`, descriptor);
    },
  });
}
