export { WebhookGateway, type WebhookGatewayMode, type WebhookGatewayOptions, type WebhookGatewayStatusSnapshot } from './WebhookGateway.js';
export { ChannelGatewayRegistry } from '../../../../domain/channels/infrastructure/gateway/ChannelGatewayRegistry.js';
export { ChannelGatewayFactory } from '../../../../domain/channels/infrastructure/gateway/ChannelGatewayFactory.js';
export { ChannelGatewayBridge } from '../../../../domain/channels/infrastructure/gateway/ChannelGatewayBridge.js';
export { ScaleToZeroManager, type ScaleToZeroConfig, type GatewayIdleState, type ScaleToZeroEvent } from './ScaleToZeroManager.js';
export {
  getScaleToZeroManager,
  configureScaleToZeroRuntime,
  resetScaleToZeroRuntimeForTests,
} from './ScaleToZeroRuntime.js';
export * from '../../../../domain/../../../../domain/channels/infrastructure/plugins/email/EmailGateway.js';
export { GatewayRuntime, type GatewayRuntimeOptions, type GatewayRuntimeSnapshot } from './core/GatewayRuntime.js';
export { GatewayEventBus, type GatewayEvent, type InternalGatewayEvent } from './events/GatewayEventBus.js';
export { GatewayLifecycle, type GatewayState } from './core/GatewayLifecycle.js';
export type { GatewayChannelAdapter } from '../../../../domain/channels/infrastructure/gateway/GatewayChannelAdapter.js';
export { GatewaySessionRouter, type GatewayClientSession } from './session-routing/GatewaySessionRouter.js';
export { GatewayHostService, type GatewayHostOptions } from './core/GatewayHostService.js';
export { bootstrapGateway, startGatewayHost, buildGatewayCore } from './GatewayHostBootstrap.js';
export { AcpGenericChannelAdapter } from '../../../../domain/channels/infrastructure/adapters/AcpGenericChannelAdapter.js';
