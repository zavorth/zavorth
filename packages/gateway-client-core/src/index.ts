// Gateway Client Core — Main Export
// Shared types, client implementation, WebSocket transport, and factory base.

// Transport layer
export type {
  Transport,
  TransportConfig,
  WsTransportConfig,
  ReconnectPolicy,
  ConnectionState,
  GatewayClient,
  PlatformBridge,
  PlatformInfo,
  PlatformCapability,
  SaveDialogOptions,
  OpenDialogOptions,
  NotificationOptions,
  ClientFactory,
} from './transport.js';

export { WsTransport } from './ws-transport.js';

// Client implementation
export { GatewayClientImpl, createGatewayClient } from './client.js';

// Factory
export {
  BaseClientFactory,
  getClientFactory,
  setClientFactory,
  createDefaultGatewayClient,
  createDefaultPlatformBridge,
} from './factory.js';

// Re-export protocol types for convenience
export type {
  SessionId,
  ConnectionId,
  AgentId,
  GroupId,
  RequestId,
  RowId,
  SessionCreateParams,
  SessionListParams,
  SessionHistoryParams,
  SessionSendParams,
  SessionSendResult,
  SessionCloseParams,
  SessionDeleteParams,
  SessionRewindParams,
  SessionCreateResult,
  SessionListResult,
  SessionHistoryResult,
  SessionSummary,
  SessionRewindResult,
  AgentListParams,
  AgentListResult,
  AgentCreateParams,
  AgentUpdateParams,
  AgentSummary,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  GroupRoutingPolicy,
  RoomSendParams,
  RoomSendResult,
  RoomHistoryParams,
  RoomHistoryResult,
  RoomHistoryEntry,
  McpCatalogParams,
  McpCatalogResult,
  McpServerSummary,
  McpServersAddParams,
  McpServersTestParams,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  PendingApproval,
  ApprovalScope,
  SpendApprovalRequest,
  SpendApprovalResponse,
  McpCostEstimate,
  McpCostCapLimits,
  TranscriptRow,
  TranscriptRowKind,
  TranscriptAuthor,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  GatewayEventName,
  GatewayEventMap,
  ServerRequestMap,
  ServerRequestMethod,
} from './transport.js';

export type {
  RoomAssignment,
  RoomRoutedEventPayload,
  RoomAssignmentEventPayload,
  RoomMessageEventPayload,
  RoomMessageDeltaEventPayload,
} from './protocol.js';

export { GatewayCallError, gatewayErrorCode } from './errors.js';