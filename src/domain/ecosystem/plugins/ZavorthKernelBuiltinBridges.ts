import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import { defaultChannelGatewayRegistry } from '../../channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { getChannelPluginRegistry } from '../../channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { getSharedProactivePushService } from '../../channels/application/ProactivePushNotificationService.js';
import { syncChannelPluginsToKernel } from './BackendPluginKernelBridges.js';
import type { CoreSubsystemRuntimeBindings } from './CoreSubsystemKernelPlugins.js';
import { bootDeclarativePluginKernel } from './DeclarativePluginCatalog.js';
import { logger } from '../../../logger.js';

export const CORE_RUNTIME_BRIDGE_PLUGIN_ID = 'zavorth.core.runtime-services';

/**
 * Registers Zavorth's core runtime registries, declarative catalog core plugins,
 * channel plugins, and disk plugins onto ZavorthPluginKernel.
 */
export function registerCoreRuntimeServicesOnKernel(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  projectRoot: string = process.cwd(),
  subsystemBindings: CoreSubsystemRuntimeBindings = {},
): () => void {
  const unregisterCore = kernel.register({
    id: CORE_RUNTIME_BRIDGE_PLUGIN_ID,
    name: 'Zavorth Core Runtime Services',
    version: '1.0.0',
    permissions: ['service.provide', 'event.emit'],
    apply: (ctx) => {
      ctx.provide('channels.registry', defaultChannelGatewayRegistry);
      ctx.provide('notifications.push', getSharedProactivePushService());
    },
  });

  try {
    const channelPluginRegistry = getChannelPluginRegistry();
    syncChannelPluginsToKernel(
      channelPluginRegistry as unknown as Parameters<typeof syncChannelPluginsToKernel>[0],
      kernel,
    );
  } catch (error) { logger.debug('Channel plugin registry is optional in isolated unit contexts.', error); }

  const declarativeBoot = bootDeclarativePluginKernel({
    kernel,
    projectRoot,
    subsystemBindings,
  });

  return () => {
    declarativeBoot.dispose();
    unregisterCore();
  };
}
