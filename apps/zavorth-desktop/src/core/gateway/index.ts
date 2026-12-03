// Gateway Module — Main Export

// Initialization
export { initializeGateway, shutdownGateway, isGatewayInitialized } from './GatewayInit.js';
export type { GatewayInitOptions } from './GatewayInit.js';

// Feature Flags
export { isFeatureEnabled, setFeatureFlag, getAllFeatureFlags, resetFeatureFlags, enableAllFeatures, disableAllFeatures } from './FeatureFlags.js';
export type { FeatureFlag } from './FeatureFlags.js';

// Renderer Client
export {
  getRendererGatewayClient,
  setRendererGatewayClient,
  initializeRendererGatewayClient,
  disconnectRendererGatewayClient,
} from './RendererGatewayClient.js';

// Stores
export {
  // Bots
  botsStore,
  botsLoadingStore,
  botsErrorStore,
  loadBotsFromGateway,
  // Sessions
  gatewaySessionsStore,
  gatewaySessionsLoadingStore,
  gatewaySessionsErrorStore,
  loadSessionsFromGateway,
  createGatewaySession,
  sendMessageToGateway,
  getSessionHistoryFromGateway,
  // Chat
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  sessionUsageTelemetryStore,
  setupChatEventHandlers,
  openChatSession,
  openGroupChatSession,
  activeGroupMembersStore,
  activeGroupIdStore,
  closeChatSession,
  sendChatMessage,
  sendRoomMessageToGateway,
  // Groups (rooms)
  gatewayGroupsStore,
  groupsLoadingStore,
  groupsLoadedStore,
  groupsErrorStore,
  loadGroupsFromGateway,
  createGatewayGroup,
  updateGatewayGroupRules,
  // Connection
  gatewayConnectionStateStore,
  setupConnectionStatusHandlers,
} from './GatewayStores.js';

// Unified Chat Hook
export { useUnifiedChat } from './useUnifiedChat.js';
export type { UnifiedChatMessage, UnifiedSession } from './useUnifiedChat.js';

// Debug Panel
export { FeatureFlagsPanel } from './FeatureFlagsPanel.js';