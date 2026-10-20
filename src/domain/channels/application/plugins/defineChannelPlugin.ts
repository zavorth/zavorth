import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from './ChannelPluginManifest.js';
import type {
  ChannelPlugin,
  ChannelPluginCommandSurface,
  ChannelPluginHooks,
  ChannelPluginModule,
  DefineChannelPluginOptions,
} from './ChannelPluginContract.js';

/**
 * defineChannelPlugin (Phase P8/S0) — the canonical factory for channel
 * plugins. Validates the manifest fail-closed, normalizes the assembly, and
 * returns the immutable plugin handed to the unified registry.
 *
 * This is the full-form sibling of the legacy `defineChannel` seed (which
 * remains exported for the transition): transports migrate to THIS factory
 * in P8/S2, one per phase, until the legacy form disappears.
 */
export function defineChannelPlugin(options: DefineChannelPluginOptions): ChannelPlugin {
  if (!options || typeof options !== 'object') {
    throw new Error('defineChannelPlugin requires an options object');
  }
  const manifest: ChannelPluginManifest = parseChannelPluginManifest(options.manifest);
  const module: ChannelPluginModule = options.module;
  if (!module || typeof module.createGateway !== 'function' || typeof module.isConfigured !== 'function') {
    throw new Error(
      `Channel plugin "${manifest.id}" requires a module with createGateway(options) and isConfigured().`,
    );
  }
  const hooks: ChannelPluginHooks | undefined = options.hooks;
  if (hooks && typeof hooks.onReady !== 'undefined' && typeof hooks.onReady !== 'function') {
    throw new Error(`Channel plugin "${manifest.id}" hook onReady must be a function.`);
  }
  if (hooks && typeof hooks.onError !== 'undefined' && typeof hooks.onError !== 'function') {
    throw new Error(`Channel plugin "${manifest.id}" hook onError must be a function.`);
  }
  const commandSurface: ChannelPluginCommandSurface | undefined = options.commandSurface;
  if (commandSurface) {
    if (!Array.isArray(commandSurface.commands)) {
      throw new Error(`Channel plugin "${manifest.id}" command surface requires a commands array.`);
    }
    for (const command of commandSurface.commands) {
      if (!command || typeof command.name !== 'string' || !command.name.trim()) {
        throw new Error(`Channel plugin "${manifest.id}" declares a command without a name.`);
      }
      if (typeof command.description !== 'string' || !command.description.trim()) {
        throw new Error(
          `Channel plugin "${manifest.id}" command "${command.name}" requires a non-empty description.`,
        );
      }
    }
  }

  return Object.freeze({
    manifest,
    module,
    ...(hooks ? { hooks } : {}),
    ...(commandSurface ? { commandSurface } : {}),
  });
}
