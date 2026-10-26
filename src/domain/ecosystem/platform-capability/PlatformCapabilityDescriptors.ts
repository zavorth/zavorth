/**
 * Platform capability description dispatch.
 *
 * Each channel declares its own capability descriptor (readiness,
 * transport, env keys, and operator notes) in its transport directory.
 * This dispatcher consults the declared catalog by channel id and never
 * names a channel — a new channel works by declaring its descriptor.
 * Undeclared platforms fall back to the planned posture (fail-soft).
 */

import { getChannelCapabilityDescriptor } from '../../domain/channels/infrastructure/capability-descriptor/ChannelCapabilityDescriptorCatalog.js';
import {
  PlatformCapability,
  PlatformKey,
} from '../../contracts/core/PlatformContract.js';
import type {
  PlatformCapabilityRuntime,
} from './PlatformCapabilityTypes.js';

export function describePlatformCapability(
  platform: PlatformKey,
  runtime: PlatformCapabilityRuntime,
): PlatformCapability {
  const declared = getChannelCapabilityDescriptor(platform);
  if (declared) {
    return declared.describe(runtime);
  }
  return {
    platform,
    implementationState: 'planned',
    readiness: 'planned',
    configured: false,
    transport: 'planned',
    envKeys: [],
    notes: ['Platform not recognized by the capability service.'],
  };
}
