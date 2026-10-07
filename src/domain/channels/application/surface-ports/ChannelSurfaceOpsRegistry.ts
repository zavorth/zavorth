/**
 * Channel Surface Ops Registry.
 *
 * Lazy singleton registry in the style of SurfaceAffordancePortRegistry.
 * The channels domain owns the seam: transport code resolves the surface
 * operations port from here, and a composition root (or the resolver default)
 * registers the adapter that binds the port to the surface domain.
 *
 * This module must never import the surface domain to self-register: that
 * would recreate the cross-domain edge the port exists to remove.
 *
 * Strictly typed (Zero any) and English-First.
 */

import type { ChannelSurfaceOpsPort } from './ChannelSurfaceOpsPort.js';

export class ChannelSurfaceOpsRegistry {
  private static instance: ChannelSurfaceOpsRegistry | null = null;

  private impl: ChannelSurfaceOpsPort | null = null;

  public static getInstance(): ChannelSurfaceOpsRegistry {
    if (!ChannelSurfaceOpsRegistry.instance) {
      ChannelSurfaceOpsRegistry.instance = new ChannelSurfaceOpsRegistry();
    }
    return ChannelSurfaceOpsRegistry.instance;
  }

  /** Register the surface operations binding (composition root wire point). */
  public register(impl: ChannelSurfaceOpsPort): void {
    this.impl = impl;
  }

  /** Registered binding or null (used by resolvers with a default fallback). */
  public resolveOrNull(): ChannelSurfaceOpsPort | null {
    return this.impl;
  }

  /** Registered binding; throws when nothing was wired. */
  public resolve(): ChannelSurfaceOpsPort {
    if (!this.impl) {
      throw new Error(
        'ChannelSurfaceOpsRegistry: no ChannelSurfaceOpsPort registered. '
          + 'Wire the default adapter before the first channel reply '
          + '(see registerDefaultChannelSurfaceOps in the surface-bridge).',
      );
    }
    return this.impl;
  }

  /** Test seam: drop the registered binding. */
  public clear(): void {
    this.impl = null;
  }
}
