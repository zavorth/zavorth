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
  UPDATES_APPLY: 'zavorth:system:updates-apply',
  UPDATES_GATE: 'zavorth:system:updates-gate',
} as const;

/** Result of an update-apply request. `handed-off` means a real updater was
 *  spawned and observed alive; the app quits only in that state. */
export interface UpdateApplyIpcResult {
  readonly status: 'handed-off' | 'unavailable' | 'failed';
  readonly message?: string;
  readonly handoffKind?: 'script' | 'staged-binary' | 'posix-script';
}

/** Why startup/activation is parked behind a running update, if it is. */
export interface UpdateGateIpcResult {
  readonly reason: 'marker' | 'update-in-flight' | null;
  readonly liveMarkerPid: number | null;
}

export type AppLifecycleIpcChannel =
  (typeof APP_LIFECYCLE_IPC_CHANNELS)[keyof typeof APP_LIFECYCLE_IPC_CHANNELS];
