/**
 * Channel Surface Ops Resolver.
 *
 * Resolves the ChannelSurfaceOpsPort binding for channel transport consumers:
 * a registration made through ChannelSurfaceOpsRegistry (composition root or
 * a test double) always wins; when no composition root has registered a
 * binding yet, the default surface-bridge adapter is bound. This keeps
 * un-bootstrapped contexts (for example unit tests that construct a
 * transport directly) on the exact same runtime behavior as the bootstrapped
 * production path.
 *
 * Strictly typed (Zero any) and English-First.
 */

import type { ChannelSurfaceOpsPort } from './ChannelSurfaceOpsPort.js';
import { ChannelSurfaceOpsRegistry } from './ChannelSurfaceOpsRegistry.js';
import { registerDefaultChannelSurfaceOps } from '../../../../shared/infrastructure/channels/surface-bridge/ChannelSurfaceOpsAdapter.js';

export function resolveChannelSurfaceOps(): ChannelSurfaceOpsPort {
  return ChannelSurfaceOpsRegistry.getInstance().resolveOrNull()
    ?? registerDefaultChannelSurfaceOps();
}
