import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';

export class KernelSubsystemDisabledError extends Error {
  public readonly pluginId: string;
  public readonly serviceKey: string;

  public constructor(pluginId: string, serviceKey: string) {
    super(`Core subsystem plugin "${pluginId}" is disabled; service "${serviceKey}" is unavailable.`);
    this.name = 'KernelSubsystemDisabledError';
    this.pluginId = pluginId;
    this.serviceKey = serviceKey;
  }
}

function isCoreDescriptorPlaceholder(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.subsystem === 'string' &&
    typeof rec.pluginId === 'string' &&
    (rec.status === 'ready' || rec.status === 'wired') &&
    Array.isArray(rec.capabilities)
  );
}

export interface KernelManagedServiceOptions<T> {
  readonly pluginId: string;
  readonly serviceKey: string;
  readonly fallback: T;
  readonly kernel?: ZavorthPluginKernel;
}

/**
 * Resolves a required runtime dependency through ZavorthPluginKernel.
 * - Fail-closed: if the owning core plugin is registered and not active, throws KernelSubsystemDisabledError.
 * - Hot-swap: if the active plugin provides a live runtime instance, returns it over the fallback.
 * - Backward-compatible: if the plugin is unregistered (isolated unit tests), returns fallback.
 */
export function resolveKernelManagedService<T>(options: KernelManagedServiceOptions<T>): T {
  const kernel = options.kernel ?? getSharedZavorthPluginKernel();
  const state = kernel.getPluginState(options.pluginId);
  if (state !== null && state !== 'active') {
    throw new KernelSubsystemDisabledError(options.pluginId, options.serviceKey);
  }

  const provided = kernel.getService<unknown>(options.serviceKey);
  if (provided !== undefined && !isCoreDescriptorPlaceholder(provided)) {
    return provided as T;
  }
  return options.fallback;
}

/**
 * Resolves an optional runtime dependency (such as memory/context-engine) through ZavorthPluginKernel.
 * Returns null when the owning core plugin is explicitly disabled or non-active.
 */
export function resolveOptionalKernelManagedService<T>(
  options: KernelManagedServiceOptions<T | null>,
): T | null {
  const kernel = options.kernel ?? getSharedZavorthPluginKernel();
  const state = kernel.getPluginState(options.pluginId);
  if (state !== null && state !== 'active') {
    return null;
  }

  const provided = kernel.getService<unknown>(options.serviceKey);
  if (provided !== undefined && !isCoreDescriptorPlaceholder(provided)) {
    return provided as T;
  }
  return options.fallback;
}
