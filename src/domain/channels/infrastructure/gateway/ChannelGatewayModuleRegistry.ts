/**
 * Canonical dynamic registry of channel gateway modules (plugin-first).
 *
 * Zero Door-1: this registry and the factory that consumes it hold ZERO
 * compile-time imports of concrete channels. Channels self-register through
 * per-transport register modules (transports/<name>/registerChannelGateway.ts)
 * loaded by the scan-based loader; plugins loaded from disk register through
 * the same flow. Deleting a transport folder removes its module at the next
 * scan without breaking compilation anywhere in the repository.
 *
 * The registry consumes contracts only: a channel module declares its id,
 * its platform descriptor (pure data) and a gateway factory function.
 */

import type { WebhookGateway, WebhookGatewayOptions } from '../../../../gateways/WebhookGateway.js';
import type { SurfacePlatformDescriptor } from '../../../../gateways/ChannelGatewayRegistry.js';

/** A self-contained channel module: data + factory, never a class import. */
export interface IChannelGatewayModule {
  readonly id: string;
  readonly descriptor?: SurfacePlatformDescriptor;
  /**
   * Legacy gateway constructors are heterogeneous and not all implement the
   * full WebhookGateway surface; the factory applies the standard live-gateway
   * enrichment and casts after construction, so the factory returns `unknown`.
   */
  createGateway(options: WebhookGatewayOptions): unknown;
  /**
   * Optional surface-gateway factory for the orchestrator-driven surface
   * runtime. Receives a construction context ({ coreOrchestrator, foundation,
   * supervisor }) and returns a duck-typed surface gateway. The bootstrap
   * composes surface gateways polymorphically through this hook; per-channel
   * construction policies (like the discord native-token versus bridge
   * decision) live inside the channel's own module, never in the bootstrap.
   */
  createSurfaceGateway?(context: unknown): unknown;
  isConfigured(): boolean;
}

const modules = new Map<string, IChannelGatewayModule>();

function normalizeId(id: string): string {
  return String(id || '').trim().toLowerCase();
}

export function registerChannelGatewayModule(module: IChannelGatewayModule): void {
  if (!module?.id || typeof module.id !== 'string') {
    throw new Error('registerChannelGatewayModule requires a non-empty id');
  }
  modules.set(normalizeId(module.id), module);
}

export function resolveChannelGatewayModule(channelId: string): IChannelGatewayModule | null {
  return modules.get(normalizeId(channelId)) ?? null;
}

export function listChannelGatewayModules(): readonly IChannelGatewayModule[] {
  return [...modules.values()];
}

export function listChannelGatewayModuleIds(): readonly string[] {
  return [...modules.keys()];
}

export function clearChannelGatewayModules(): void {
  modules.clear();
}
