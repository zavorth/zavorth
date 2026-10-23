/**
 * Integration — the bridge between the mode domain and the live systems it
 * must coexist with until the Phase 4 cutover: the legacy OperationalMode
 * axis (tier mapping, dual-write, divergence observation), the central
 * approval machinery (switch escalations and authority raises), and the
 * runtime turn seam. Nothing here changes mode semantics — it moves values
 * across the boundary, fail-closed, and logs every divergence.
 */
export * from './OperationalModeBridge.js';
export * from './ModeDivergenceLog.js';
export * from './ModeShadowSync.js';
export * from './ModeApprovalGateway.js';
export * from './ModeApprovalCoordinatorBridge.js';
export * from './ModeTurnBoundaryHook.js';
export * from './LlmChatModeAuthoringPort.js';
export * from './LegacyAuthorityBridge.js';
export * from './LegacyModeCommandAdapter.js';
