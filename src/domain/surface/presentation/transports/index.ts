/**
 * Gateway Transports — Centralized export of all available transports.
 *
 * Surfaces import from here and register with the GatewayClientRegistry at bootstrap.
 */
export { WebSocketGatewayTransport } from './WebSocketGatewayTransport.js';
export { StdioGatewayTransport } from './StdioGatewayTransport.js';
export { IpcGatewayTransport } from './IpcGatewayTransport.js';
export type { WebSocketGatewayTransportOptions } from './WebSocketGatewayTransport.js';
export type { IpcGatewayTransportOptions } from './IpcGatewayTransport.js';