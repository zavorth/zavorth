import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from './ChannelPluginManifest.js';
import type {
  ChannelPlugin,
  ChannelPluginCommandSurface,
  ChannelPluginHooks,
  ChannelPluginModule,
  ChannelPluginSurfaceDeclaration,
  DefineChannelPluginOptions,
} from './ChannelPluginContract.js';

/**
 * defineChannelPlugin (Phase P8/S0) — the canonical (and only) factory for
 * channel plugins. Validates the manifest fail-closed, normalizes the
 * assembly, and returns the immutable plugin handed to the unified registry.
 *
 * A plugin may declare its surface profile and a live capability probe. The
 * registry adopts both at registration, so the channel is born fed — there is
 * no manual wiring step and no per-channel table.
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

  const surface = options.surface ?? (manifest.surface as ChannelPluginSurfaceDeclaration | undefined);
  if (surface !== undefined) {
    validateSurfaceDeclaration(manifest.id, surface);
  }

  const capabilityProbe = options.capabilityProbe;
  if (capabilityProbe !== undefined && typeof capabilityProbe !== 'function') {
    throw new Error(`Channel plugin "${manifest.id}" capabilityProbe must be a function.`);
  }

  return Object.freeze({
    manifest,
    module,
    ...(hooks ? { hooks } : {}),
    ...(commandSurface ? { commandSurface } : {}),
    ...(surface ? { surface } : {}),
    ...(capabilityProbe ? { capabilityProbe } : {}),
  });
}

/**
 * Fail-closed validation of a surface declaration: shape only — semantic
 * resolution (unknown preset, unsupported limits) belongs to the adoption
 * pipeline, which reports it without breaking plugin registration.
 */
function validateSurfaceDeclaration(pluginId: string, surface: unknown): void {
  if (!surface || typeof surface !== 'object') {
    throw new Error(`Channel plugin "${pluginId}" surface must be an object.`);
  }
  const declaration = surface as Record<string, unknown>;
  if (declaration.preset !== undefined && (typeof declaration.preset !== 'string' || !declaration.preset.trim())) {
    throw new Error(`Channel plugin "${pluginId}" surface.preset must be a non-empty string.`);
  }
  if (declaration.renderTarget !== undefined
    && (typeof declaration.renderTarget !== 'string' || !declaration.renderTarget.trim())) {
    throw new Error(`Channel plugin "${pluginId}" surface.renderTarget must be a non-empty string.`);
  }
  if (declaration.affordances !== undefined
    && (!declaration.affordances || typeof declaration.affordances !== 'object' || Array.isArray(declaration.affordances))) {
    throw new Error(`Channel plugin "${pluginId}" surface.affordances must be an object.`);
  }
  if (declaration.limits !== undefined) {
    if (!declaration.limits || typeof declaration.limits !== 'object' || Array.isArray(declaration.limits)) {
      throw new Error(`Channel plugin "${pluginId}" surface.limits must be an object.`);
    }
    for (const [key, value] of Object.entries(declaration.limits as Record<string, unknown>)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new Error(
          `Channel plugin "${pluginId}" surface.limits.${key} must be a positive finite number.`,
        );
      }
    }
  }
  if (declaration.metadata !== undefined
    && (!declaration.metadata || typeof declaration.metadata !== 'object' || Array.isArray(declaration.metadata))) {
    throw new Error(`Channel plugin "${pluginId}" surface.metadata must be an object.`);
  }
}
