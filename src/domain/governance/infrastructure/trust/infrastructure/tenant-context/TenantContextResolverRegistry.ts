/**
 * TenantContextResolverRegistry ÔÇö channel-agnostic tenant context resolution.
 *
 * Each channel registers a resolver that knows how to parse its own chat-id
 * format and classify tenant type/boundary. The central resolver consults
 * this registry by platform id and never names a channel ÔÇö a new channel
 * works with zero changes to the central resolution flow.
 */

import type { TenantContext, TenantContextRuntime } from './TenantContextTypes.js';

export type TenantContextResolverInput = {
  chatId: string;
  sourceUserId: string | null;
  runtimeUserId: string | null;
  sessionId: string | null;
  threadId: string | null;
  composerPayload: Record<string, unknown>;
  publicServerMode: boolean;
  runtime: TenantContextRuntime;
};

export type TenantContextResolver = (
  input: TenantContextResolverInput,
) => TenantContext | null;

export class TenantContextResolverRegistry {
  private readonly resolvers = new Map<string, TenantContextResolver>();

  /** Register or update the tenant context resolver declared by a channel. */
  public register(channelId: string, resolver: TenantContextResolver): void {
    this.resolvers.set(channelId, resolver);
  }

  /** Get the resolver declared by a channel. Returns null when undeclared. */
  public get(channelId: string): TenantContextResolver | null {
    return this.resolvers.get(channelId) ?? null;
  }

  /** Check whether a channel has declared a tenant context resolver. */
  public has(channelId: string): boolean {
    return this.resolvers.has(channelId);
  }

  /** List all channels that have declared resolvers. */
  public listChannelIds(): string[] {
    return Array.from(this.resolvers.keys()).sort();
  }
}

let globalResolverRegistry: TenantContextResolverRegistry | null = null;

export function getTenantContextResolverRegistry(): TenantContextResolverRegistry {
  if (!globalResolverRegistry) {
    globalResolverRegistry = new TenantContextResolverRegistry();
  }
  return globalResolverRegistry;
}
