/**
 * Gateway Transports — Export centralizado de todos os transports disponíveis.
 *
 * Superfícies importam daqui e registram no GatewayClientRegistry no bootstrap.
 */
export { WebSocketGatewayTransport } from './WebSocketGatewayTransport.js';
export { StdioGatewayTransport } from './StdioGatewayTransport.js';
export { IpcGatewayTransport } from './IpcGatewayTransport.js';
export type { WebSocketGatewayTransportOptions } from './WebSocketGatewayTransport.js';
export type { IpcGatewayTransportOptions } from './IpcGatewayTransport.js';