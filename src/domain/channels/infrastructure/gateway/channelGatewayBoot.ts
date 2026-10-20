import type {
  RuntimeCapabilityBootContext,
  RuntimeCapabilityRuntimeState,
  RuntimeCapabilityStartVerdict,
  RuntimeCapabilityStatePublication,
} from '../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import {
  defaultChannelGatewayRegistry,
  type ChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from '../../../../gateways/ChannelGatewayRegistry.js';
import { logger } from '../../../../logger.js';

export interface ChannelGatewayBootContext extends RuntimeCapabilityBootContext {
  shouldBootChannel(channelId: string): boolean;
  markChannelState(channelId: string, state: 'dormant' | 'active' | 'degraded', message: string): void;
  publishCapabilityState(publication: RuntimeCapabilityStatePublication): void;
}

export interface ChannelGatewayRuntimeProbe {
  readonly running: boolean;
  readonly detail?: string;
}

export interface ChannelGatewayWiringEntry {
  start?(): unknown;
  stop?(): unknown;
  probeRuntime?(): ChannelGatewayRuntimeProbe | Promise<ChannelGatewayRuntimeProbe>;
}

export type ChannelGatewayWiring = Record<string, ChannelGatewayWiringEntry | undefined>;

export interface ChannelGatewayProbeSource {
  start?(): unknown;
  stop?(): unknown;
  isStarted?(): boolean;
}

export function buildChannelGatewayBootWiring(
  gateways: Record<string, ChannelGatewayProbeSource | undefined>,
): ChannelGatewayWiring {
  const wiring: ChannelGatewayWiring = {};
  for (const [channelId, gateway] of Object.entries(gateways)) {
    if (!gateway) {
      continue;
    }
    wiring[channelId] = {
      start: () => gateway.start?.(),
      stop: () => gateway.stop?.(),
      probeRuntime: () => ({
        running: gateway.isStarted?.() ?? true,
        detail: 'gateway reported its own started state',
      }),
    };
  }
  return wiring;
}

export function listBootableChannelDescriptors(
  registry: Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> = defaultChannelGatewayRegistry,
): SurfacePlatformDescriptor[] {
  return registry
    .listPlatformDescriptors()
    .filter((descriptor) => descriptor.isPublicSurface && !descriptor.boot?.externallyManaged);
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
    context.publishCapabilityState(publishable(descriptor, 'dormant', dormantMessage));
    return;
  }

  const progressStage = descriptor.boot?.progressStage;
  if (progressStage) {
    context.updateProgress(progressStage);
    logger.info(`[BOOT] ${progressStage}`);
  }

  await startChannelSidecars(descriptor, context);

  try {
    await Promise.resolve(gateway.start?.());
  } catch (error: unknown) {
    const verdict: RuntimeCapabilityStartVerdict = descriptor.boot?.onStartError?.(error, context) ?? 'warn';
    if (verdict === 'fail-closed') {
      context.publishCapabilityState(publishable(descriptor, 'fail-closed', describeError(error)));
      throw error;
    }
    context.log('warn', gatewayName, `Failed to start prepared gateway for ${descriptor.id}: ${describeError(error)}`);
    const degradedMessage = `${descriptor.label} gateway failed to start on boot: ${describeError(error)}`;
    context.markChannelState(descriptor.id, 'degraded', degradedMessage);
    context.publishCapabilityState(publishable(descriptor, 'degraded', degradedMessage));
    return;
  }

  const probe = await resolveRuntimeProbe(descriptor.id, gateway);
  if (probe && !probe.running) {
    const degradedMessage = probe.detail
      ? `${descriptor.label} runtime probe reported not running: ${probe.detail}`
      : `${descriptor.label} runtime probe reported not running.`;
    context.markChannelState(descriptor.id, 'degraded', degradedMessage);
    context.publishCapabilityState(publishable(descriptor, 'degraded', degradedMessage));
    return;
  }

  context.markChannelState(descriptor.id, 'active', activeMessage);
  context.publishCapabilityState(publishable(descriptor, 'active', probe?.detail));
}

async function startChannelSidecars(
  descriptor: SurfacePlatformDescriptor,
  context: ChannelGatewayBootContext,
): Promise<void> {
  for (const sidecar of descriptor.boot?.sidecars ?? []) {
    try {
      await Promise.resolve(sidecar.start(context));
    } catch (error: unknown) {
      context.log(
        'warn',
        `${descriptor.id}Sidecar`,
        `Declared sidecar ${sidecar.id} failed to start for ${descriptor.id}: ${describeError(error)}`,
      );
    }
  }
}

async function resolveRuntimeProbe(
  channelId: string,
  gateway: ChannelGatewayWiringEntry,
): Promise<ChannelGatewayRuntimeProbe | null> {
  if (typeof gateway.probeRuntime !== 'function') {
    return null;
  }
  try {
    return await Promise.resolve(gateway.probeRuntime());
  } catch (error: unknown) {
    return { running: false, detail: `probe failed: ${describeError(error)}` };
  }
}

function publishable(
  descriptor: SurfacePlatformDescriptor,
  state: RuntimeCapabilityRuntimeState,
  detail?: string,
): RuntimeCapabilityStatePublication {
  return {
    capabilityId: descriptor.id,
    category: descriptor.category,
    label: descriptor.label,
    state,
    detail,
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
