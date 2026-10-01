/**
 * Channel Gateway Architecture.
 * Static vendor barrel eliminated in favor of ChannelGatewayRegistry and dynamic platform descriptors.
 */
export {
  ChannelGatewayRegistry,
  defaultChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
  type SurfaceReadinessResult,
} from '../../../../gateways/ChannelGatewayRegistry.js';

