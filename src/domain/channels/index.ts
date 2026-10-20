export * from './ChannelsFacade';
export * from './application/ChannelMeshUseCases';
export * from './domain/ChannelsDomainTypes';
export * from './infrastructure/ChannelMeshServiceAdapter';
export * from './presentation/ChannelsDomainPresenter';

// Consolidated from src/channels/index.ts (M3)
export * from './infrastructure/transports/slack/SlackChannelAdapter.js';
export * from './infrastructure/transports/whatsapp/WhatsAppChannelAdapter.js';
export * from '../../gateways/channels/signal/SignalChannelAdapter.js';
export * from '../../gateways/channels/imessage/IMessageMacBridgeAdapter.js';
export * from '../../gateways/channels/teams/TeamsChannelAdapter.js';
export * from '../../gateways/channels/email/EmailChannelAdapter.js';
export * from '../../channels/contracts/ChannelMessageContract.js';
export * from '../../channels/ledger/ChannelDeliveryLedgerService.js';
export * from '../../channels/policies/ChannelPolicyManager.js';
export * from '../../channels/commands/ChannelCommandCatalog.js';
export * from '../../channels/commands/ChannelCommandParser.js';
export * from '../../channels/commands/ExternalExecutorIdentity.js';
export {
  channelIdsEqual,
  listChannelIdAliases,
  normalizeChannelId,
} from '../../channels/normalizeChannelId.js';
export * from '../../channels/plugins/defineChannel.js';
// Channel plugin system (P8/S0): contract, catalog, factory.
export * from './application/plugins/ChannelPluginManifest.js';
export * from './application/plugins/ChannelPluginContract.js';
export * from './application/plugins/ChannelPluginCatalogContract.js';
export * from './application/plugins/defineChannelPlugin.js';
export * from './domain/ChannelFeatureProfile.js';
export * from './application/capabilities/ChannelCapabilityEvidenceStore.js';
export * from './application/capabilities/SurfaceCapabilityGate.js';
export * from './application/commands/ChannelMeshCommandParser.js';
export * from './application/format/ChannelSemanticChunker.js';
export * from './application/format/ChannelTableFormatAdapter.js';
export * from './application/formatting/ChannelFormattingService.js';
export * from './application/formatting/ChannelMessageLimitDirectory.js';
export * from './application/formatting/visibleMessageSize.js';
export * from './application/identity/ParticipantIdentityContracts.js';
export * from './application/identity/ParticipantIdentityService.js';
export * from './application/onboarding/ChannelMeshOnboardingGate.js';
export * from './application/presence/TypingHeartbeat.js';
export * from './infrastructure/security/ChannelPiiRedactionService.js';
export * from './application/mesh/ZavorthFederatedMeshControlPlaneService.js';
export * from './infrastructure/mesh/RemoteMeshNotebookScopedMcpServerService.js';
export * from './infrastructure/mesh/RemoteMeshNotebookScopedMcpToolCatalog.js';
export * from './infrastructure/transports/index.js';
export * from './infrastructure/gateway/ChannelGatewayBridge.js';
export * from './infrastructure/gateway/ChannelGatewayFactory.js';
export * from './infrastructure/gateway/ChannelGatewayRegistry.js';
export * from './infrastructure/gateway/ChannelLiveTransportRegistry.js';
export * from './infrastructure/gateway/GatewayChannelAdapter.js';
export * from './application/services/ZavorthChannelMeshService.js';
export * from './application/services/ZavorthChannelMessagingBridgeService.js';
export * from './application/services/ZavorthChannelActionService.js';

// Absorbed from domain/gateway (M10.3 channel consolidation)
export * from './GatewayFacade.js';
export * from './application/GatewayUseCases.js';
export * from './domain/GatewayDomainTypes.js';
export * from './infrastructure/GatewayRuntimeAdapter.js';
export * from './presentation/GatewayDomainPresenter.js';
// Absorbed from domain/transports (M10.3 channel consolidation)
export * from './TransportsFacade.js';
export * from './application/TransportsUseCases.js';
export * from './domain/TransportsDomainTypes.js';
export * from './infrastructure/RemoteTransportAdapter.js';
export * from './presentation/TransportsDomainPresenter.js';
