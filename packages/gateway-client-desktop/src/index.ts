// Gateway Client Desktop — Main Export
// IPC transport and desktop platform bridge for Electron renderer.

export { IpcTransport } from './ipc-transport.js';
export { DesktopPlatformBridge } from './platform-desktop.js';

// Re-export core types and client for convenience
export type * from '@zavorth/gateway-client-core';