/**
 * Channels owned by the application lifecycle.
 *
 * The preload whitelist already accepts every `zavorth:` channel, so these
 * constants are the contract between the main process and the renderer.
 */

export const APP_LIFECYCLE_IPC_CHANNELS = {
  DEEP_LINK: 'zavorth:deep-link',
  DEEP_LINK_READY: 'zavorth:deep-link-ready',
  UPDATES_CHECK: 'zavorth:system:updates-check',
} as const;

export type AppLifecycleIpcChannel =
  (typeof APP_LIFECYCLE_IPC_CHANNELS)[keyof typeof APP_LIFECYCLE_IPC_CHANNELS];
