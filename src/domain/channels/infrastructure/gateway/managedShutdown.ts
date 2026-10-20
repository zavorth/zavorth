import { BUILTIN_SURFACE_DESCRIPTORS } from '../../../../domain/channels/infrastructure/gateway/channelDescriptorCatalog.js';

/**
 * Channel keys whose lifecycle is owned by an external supervisor (the AI
 * gateway sidecar or a dedicated boot path) and must not go through the
 * generic per-adapter start/stop loops during process bootstrap and
 * shutdown. Derived from the capability descriptors, so a channel declares
 * external management exactly once.
 */
export const EXTERNALLY_MANAGED_CHANNEL_KEYS: ReadonlySet<string> = new Set(
  BUILTIN_SURFACE_DESCRIPTORS
    .filter((descriptor) => descriptor.boot?.externallyManaged)
    .map((descriptor) => descriptor.id),
);
