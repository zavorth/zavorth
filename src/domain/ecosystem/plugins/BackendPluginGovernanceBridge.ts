import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
  type ZavorthPluginKernelSnapshot,
} from './ZavorthPluginKernel.js';
import {
  DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
  isBackendPluginDisabledInProfile,
  setBackendPluginEnabledInProfile,
} from './BackendPluginProfileStore.js';

export interface BackendKernelGovernanceResult {
  readonly ok: boolean;
  readonly pluginId?: string;
  readonly snapshot: ZavorthPluginKernelSnapshot;
}

/**
 * Applies persisted disabled-plugin entries from disk onto a ZavorthPluginKernel
 * instance so plugin enable/disable state survives backend restarts.
 */
export function applyPersistedBackendProfile(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): ZavorthPluginKernelSnapshot {
  const snapshot = kernel.snapshot();
  for (const plugin of snapshot.plugins) {
    if (isBackendPluginDisabledInProfile(plugin.id, profilePath)) {
      kernel.disable(plugin.id);
    }
  }
  return kernel.snapshot();
}

export function getBackendKernelSnapshot(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
): ZavorthPluginKernelSnapshot {
  return kernel.snapshot();
}

export function toggleBackendKernelPlugin(
  pluginId: string,
  enabled: boolean,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): BackendKernelGovernanceResult {
  const changed = enabled ? kernel.enable(pluginId) : kernel.disable(pluginId);
  if (changed) {
    setBackendPluginEnabledInProfile(pluginId, enabled, profilePath);
  }
  return {
    ok: changed,
    pluginId,
    snapshot: kernel.snapshot(),
  };
}

export function reloadBackendKernelPlugin(
  pluginId: string,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
): BackendKernelGovernanceResult {
  const reloaded = kernel.reload(pluginId);
  return {
    ok: reloaded,
    pluginId,
    snapshot: kernel.snapshot(),
  };
}

export interface PluginArchitectureHealthReport {
  readonly ok: boolean;
  readonly totalPlugins: number;
  readonly activePlugins: number;
  readonly disabledPlugins: number;
  readonly failedPlugins: number;
  readonly parkedPlugins: number;
  readonly totalServices: number;
  readonly coreSubsystemsActive: number;
  readonly migratedCommandPluginsActive: number;
  readonly diskPluginsActive: number;
}

/**
 * Computes a live diagnostic summary of ZavorthPluginKernel health across
 * core subsystems, migrated CLI command plugins, and disk plugins.
 */
export function getPluginArchitectureHealthReport(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
): PluginArchitectureHealthReport {
  const snapshot = kernel.snapshot();
  const coreSubsystemsActive = snapshot.plugins.filter(
    (p) => p.id.startsWith('zavorth.core.') && p.state === 'active',
  ).length;
  const migratedCommandPluginsActive = snapshot.plugins.filter(
    (p) => p.id.startsWith('zavorth.commands.migrated.') && p.state === 'active',
  ).length;
  const diskPluginsActive = snapshot.plugins.filter(
    (p) => p.id.startsWith('zavorth.plugin.') && p.state === 'active',
  ).length;

  return {
    ok: snapshot.failedCount === 0,
    totalPlugins: snapshot.totalPlugins,
    activePlugins: snapshot.activeCount,
    disabledPlugins: snapshot.disabledCount,
    failedPlugins: snapshot.failedCount,
    parkedPlugins: snapshot.parkedCount,
    totalServices: snapshot.availableServices.length,
    coreSubsystemsActive,
    migratedCommandPluginsActive,
    diskPluginsActive,
  };
}

export type BackendKernelGovernanceCommand =
  | { readonly action: 'snapshot' }
  | { readonly action: 'toggle'; readonly pluginId: string; readonly enabled: boolean }
  | { readonly action: 'reload'; readonly pluginId: string };

export function handleBackendKernelGovernanceCommand(
  command: BackendKernelGovernanceCommand,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): BackendKernelGovernanceResult {
  switch (command.action) {
    case 'snapshot':
      return { ok: true, snapshot: getBackendKernelSnapshot(kernel) };
    case 'toggle':
      return toggleBackendKernelPlugin(command.pluginId, command.enabled, kernel, profilePath);
    case 'reload':
      return reloadBackendKernelPlugin(command.pluginId, kernel);
  }
}
