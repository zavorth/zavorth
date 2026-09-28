import type {
  RuntimeCapabilityBootContext,
  RuntimeCapabilityStartVerdict,
} from '../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import {
  defaultChannelGatewayRegistry,
  type ChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from '../ChannelGatewayRegistry.js';
import { logger } from '../../logger.js';

export interface ChannelGatewayBootContext extends RuntimeCapabilityBootContext {
  shouldBootChannel(channelId: string): boolean;
  markChannelState(channelId: string, state: 'dormant' | 'active', message: string): void;
}

export interface ChannelGatewayWiringEntry {
  start?(): unknown;
  stop?(): unknown;
}

export type ChannelGatewayWiring = Record<string, ChannelGatewayWiringEntry | undefined>;

export function listBootableChannelDescriptors(
  registry: Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> = defaultChannelGatewayRegistry,
): SurfacePlatformDescriptor[] {
  return registry.listPlatformDescriptors().filter((descriptor) => descriptor.isPublicSurface);
}

export async function startRegisteredChannelGateways(
  wiring: ChannelGatewayWiring,
  context: ChannelGatewayBootContext,
  registry: Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> = defaultChannelGatewayRegistry,
): Promise<void> {
  for (const descriptor of listBootableChannelDescriptors(registry)) {
    const gateway = wiring[descriptor.id];
    if (!gateway) {
      continue;
    }
    await startChannelGateway(descriptor, gateway, context);
  }
}

async function startChannelGateway(
  descriptor: SurfacePlatformDescriptor,
  gateway: ChannelGatewayWiringEntry,
  context: ChannelGatewayBootContext,
): Promise<void> {
  const gatewayName = `${descriptor.id}Gateway`;
  const dormantMessage = `Profile ${context.profile} does not prewarm ${descriptor.label}.`;
  const activeMessage = `${descriptor.label} gateway active on boot.`;

  if (!context.shouldBootChannel(descriptor.id)) {
    context.markChannelState(descriptor.id, 'dormant', dormantMessage);
    return;
  }

  const progressStage = descriptor.boot?.progressStage;
  if (progressStage) {
    context.updateProgress(progressStage);
    logger.info(`[BOOT] ${progressStage}`);
  }

  try {
    await Promise.resolve(gateway.start?.());
  } catch (error: unknown) {
    const verdict: RuntimeCapabilityStartVerdict = descriptor.boot?.onStartError?.(error, context) ?? 'warn';
    if (verdict === 'fail-closed') {
      throw error;
    }
    context.log('warn', gatewayName, `Failed to start prepared gateway for ${descriptor.id}: ${describeError(error)}`);
  }

  context.markChannelState(descriptor.id, 'active', activeMessage);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
