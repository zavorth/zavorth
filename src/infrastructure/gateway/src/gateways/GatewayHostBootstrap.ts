import { CanonicalPublicApiService } from '../../../../api/public/CanonicalPublicApiService.js';
import { PublicApiRouter } from '../../../../api/public/PublicApiRouter.js';
import { configureCanonicalPublicApi } from '../../../../api/public/endpoints.js';
import {
  getNativeHttpSecurityAuthority,
  isLoopbackBindHost,
  registerNativeHttpSessionRoutes,
} from '../../../../api/public/NativeHttpSecurityAuthority.js';
import { CliChannelAdapter } from '../../../../domain/channels/infrastructure/adapters/CliChannelAdapter.js';
import { WebChannelAdapter } from '../../../../domain/channels/infrastructure/adapters/WebChannelAdapter.js';
import { ChannelGatewayFactory } from '../../../../domain/channels/infrastructure/gateway/ChannelGatewayFactory.js';
import { loadChannelGatewayModuleUntilRegistered } from '../../../../domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { resolvePrimaryChannelPluginId } from '../../../../domain/channels/infrastructure/gateway/channelPluginCatalogFile.js';
import { GatewayHostService, type GatewayHostOptions } from './core/GatewayHostService.js';
import { GatewayRuntime } from './core/GatewayRuntime.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';

export type GatewayCoreBundle = {
  runtime: GatewayRuntime;
  apiRouter: PublicApiRouter;
  webAdapter: WebChannelAdapter;
};

export async function buildGatewayCore(env: NodeJS.ProcessEnv): Promise<GatewayCoreBundle> {
  const runtime = new GatewayRuntime();
  const securityAuthority = getNativeHttpSecurityAuthority({
    allowLocalSessionBootstrap: isLoopbackBindHost(env.ZAVORTH_GATEWAY_HOST),
  });
  const apiRouter = new PublicApiRouter({
    authorizationPort: securityAuthority.authorizationPort,
    securityContextProvider: securityAuthority.securityContextProvider,
    controlSessionPort: securityAuthority.controlSessionPort,
  });
  configureCanonicalPublicApi(
    apiRouter,
    new CanonicalPublicApiService({
      getRuntime: () => ({ webUserId: 'gateway-core' } as never),
      getGateway: () => null,
      getSessionPlane: () => null,
      getNodeMesh: () => null,
      getPlatformRegistry: () => null,
      getRemoteTransports: () => null,
      getOperationsHealth: () => null,
      getLearningPlane: () => null,
      getLayeredMemory: () => null,
    }),
  );
  registerNativeHttpSessionRoutes(apiRouter, securityAuthority);
  const webAdapter = new WebChannelAdapter(runtime.events, apiRouter);
  // The declarative catalog owns activation: resolve the primary channel id
  // from data, load exactly that plugin, and construct its gateway through the
  // unified factory. This boot layer names zero channels.
  const primaryChannelId = resolvePrimaryChannelPluginId();
  await loadChannelGatewayModuleUntilRegistered(primaryChannelId);
  const primaryAdapter = ChannelGatewayFactory.createGateway(primaryChannelId, { eventBus: runtime.events });
  if (!primaryAdapter) {
    throw new Error(
      `Primary channel plugin "${primaryChannelId}" is not registered or is disabled in the catalog; the gateway core cannot boot without it.`,
    );
  }

  await runtime.registerChannel(new CliChannelAdapter(runtime.events));
  await runtime.registerChannel(webAdapter);
  await runtime.registerChannel(primaryAdapter);

  return {
    runtime,
    apiRouter,
    webAdapter,
  };
}

export async function bootstrapGateway(env: NodeJS.ProcessEnv): Promise<GatewayRuntime> {
  logger.info('[Bootstrap] Starting Gateway Core...');
  const { runtime } = await buildGatewayCore(env);
  await runtime.start();
  logger.info('[Bootstrap] Gateway Running. Ready for events.');

  try {
    const { getChannelPairingService } = await import('../../../../domain/channels/infrastructure/security/ZavorthChannelPairingService.js');
    const pairingService = getChannelPairingService();
    const code = pairingService.generateCode();
    logger.info(`\n==================================================`);
    logger.info(`🔑 Zavorth Channel Pairing Code: ${code}`);
    logger.info(`Use this code to pair Telegram/WhatsApp/Discord.`);
    logger.info(`==================================================\n`);
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.error('[Bootstrap] Failed to generate pairing code:', err);
  }

  return runtime;
}

export async function startGatewayHost(
  env: NodeJS.ProcessEnv,
  options: GatewayHostOptions = {},
): Promise<{ runtime: GatewayRuntime; host: GatewayHostService; url: string }> {
  logger.info('[Bootstrap] Starting Gateway Host...');
  const { runtime, apiRouter } = await buildGatewayCore(env);
  await runtime.start();
  const host = new GatewayHostService(runtime, apiRouter, {
    host: options.host || String(env.ZAVORTH_GATEWAY_HOST || '127.0.0.1'),
    port: Number.isFinite(options.port)
      ? options.port
      : Number(env.ZAVORTH_GATEWAY_PORT || env.PORT || 3000),
  });
  const url = await host.start();
  logger.info(`[Bootstrap] Gateway Host listening on ${url}`);

  try {
    const { getChannelPairingService } = await import('../../../../domain/channels/infrastructure/security/ZavorthChannelPairingService.js');
    const pairingService = getChannelPairingService();
    const code = pairingService.generateCode();
    logger.info(`\n==================================================`);
    logger.info(`🔑 Zavorth Channel Pairing Code: ${code}`);
    logger.info(`Use this code to pair Telegram/WhatsApp/Discord.`);
    logger.info(`==================================================\n`);
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.error('[Bootstrap] Failed to generate pairing code:', err);
  }

  return { runtime, host, url };
}
