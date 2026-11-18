import { CONTRACTS } from '../registry.js';
export const ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION = CONTRACTS.ZAVORTH_EXTERNAL_AGENT_GATEWAY;

import type { TransportChainEntry } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import type { UnifiedToolObservation } from '../../domain/ecosystem/domain/external-agents/UnifiedExternalReceipt.js';
import type { SessionResumeProfileConfig } from '../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import type { TransportDegradationNotice } from '../../domain/ecosystem/domain/external-agents/TransportDegradationNotice.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export type ZavorthExternalAgentAdapterKind = 'cli' | 'http' | 'acp' | 'mcp' | 'pty';
export type ZavorthExternalAgentIsolationKind = 'local-supervised' | 'wsl' | 'docker';
export type ZavorthExternalAgentNetworkMode = 'disabled' | 'local-only' | 'profile';
export type ZavorthExternalAgentProfileStatus = 'enabled' | 'disabled';
export type ZavorthExternalAgentInvocationStatus =
  | 'preview'
  | 'registered'
  | 'approval-required'
  | 'completed'
  | 'blocked'
  | 'failed';

export type ZavorthExternalAgentProfile = {
  id: string;
  label: string;
  adapter: ZavorthExternalAgentAdapterKind;
  /**
   * Ordered transport chain (richest first). When absent, consumers must fall
   * back to a one-element chain derived from the legacy `adapter` field.
   */
  transports?: TransportChainEntry[];
  status: ZavorthExternalAgentProfileStatus;
  root: string | null;
  command: string | null;
  args: string[];
  endpoint: string | null;
  acp: {
    serverId: string | null;
    transport: 'local-jsonrpc' | 'stdio-jsonrpc' | 'acp-sdk-stdio' | 'mock-jsonrpc' | null;
  };
  promptMode: 'stdin' | 'arg' | 'json';
  /** Session resume configuration; absent/none means every invocation is fresh. */
  sessionResume?: SessionResumeProfileConfig | null;
  allowedCapabilities: string[];
  liveExecutionEnabled: boolean;
  allowRemoteNetwork: boolean;
  /**
   * Host environment names forwarded into the agent process. Values are never
   * stored: only names, resolved from the host at spawn time. Empty by default.
   */
  envAllowlist: string[];
  isolation: {
    kind: ZavorthExternalAgentIsolationKind;
    required: boolean;
    strongBoundary: boolean;
    image: string | null;
    distro: string | null;
    workspaceMount: string | null;
    workingDirectory: string | null;
    network: ZavorthExternalAgentNetworkMode;
    readOnlyRoot: boolean;
    notes: string[];
  };
  createdAt: string;
  updatedAt: string;
  provenance: {
    source: 'manual' | 'onboarding-candidate' | 'api' | typeof CHANNEL_IDS.telegram;
    onboardingCandidateId: string | null;
  };
  safety: {
    requiresApprovalPerInvocation: true;
    noDefaultRuntimeBinding: true;
    secretsPassedThroughEnv: boolean;
    toolExposureByDefault: false;
    strongIsolationAvailable: boolean;
    localCliIsNotOsSandbox: boolean;
  };
};

export type ZavorthExternalAgentGatewayRegistrySnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION;
  surface: 'external-agent-gateway';
  status: 'empty' | 'ready';
  registryFile: string;
  profiles: ZavorthExternalAgentProfile[];
  summary: {
    total: number;
    enabled: number;
    liveEnabled: number;
    cli: number;
    http: number;
    acp: number;
    mcp: number;
    stronglyIsolated: number;
    withTransportChain: number;
  };
  safety: {
    noAgentUsedDuringRegistryRead: true;
    noToolExposure: true;
    noCredentialSerialization: true;
    liveUseRequiresApproval: true;
    strongIsolationAvailable: true;
    localCliDeclaredNonSandboxed: true;
  };
};

export type ZavorthExternalAgentGatewayZavorthControlSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION;
  surface: 'external-agent-zavorthControl';
  registry: ZavorthExternalAgentGatewayRegistrySnapshot;
  latestReceipt: ZavorthExternalAgentGatewayReceipt | null;
  summary: {
    profiles: number;
    liveEnabled: number;
    stronglyIsolated: number;
    latestReceiptStatus: ZavorthExternalAgentInvocationStatus | 'none';
  };
  safety: {
    noAgentUsedDuringZavorthControlRead: true;
    liveUseRequiresApproval: true;
    localCliDeclaredNonSandboxed: true;
    rawSecretsSerialized: false;
  };
};

export type ZavorthExternalAgentGatewayReceipt = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION;
  surface: 'external-agent-gateway';
  kind: 'profile-registration' | 'agent-invocation';
  status: ZavorthExternalAgentInvocationStatus;
  profile: ZavorthExternalAgentProfile | null;
  request: {
    requestedBy: string;
    promptHash: string | null;
    promptPreview: string | null;
    approvalProvided: boolean;
    dryRun: boolean;
  };
  execution: {
    adapterInvoked: boolean;
    adapter: ZavorthExternalAgentAdapterKind | null;
    /** Transport kind actually used for this invocation (chain entry). */
    transportUsed?: ZavorthExternalAgentAdapterKind | null;
    /** True when the transport itself failed (spawn error, timeout, network, 5xx). */
    transportFailed?: boolean;
    /** True when the persisted session must not be reused (transport failure or agent error exit). */
    sessionInvalidated?: boolean;
    command: string | null;
    args: string[];
    cwd: string | null;
    endpoint: string | null;
    exitCode: number | null;
    durationMs: number;
    timedOut: boolean;
    isolationKind: ZavorthExternalAgentIsolationKind | null;
    isolationStrongBoundary: boolean;
    sandboxCommand: string | null;
    liveExecutionPerformed: boolean;
    liveNetworkPerformed: boolean;
  };
  /** Present when a richer transport in the chain failed and the invocation fell back. */
  degradation?: {
    from: ZavorthExternalAgentAdapterKind;
    to: ZavorthExternalAgentAdapterKind | null;
    reason: string;
  } | null;
  /**
   * Visible degradation trail: probe-level and invocation-time
   * transport losses with the canonical failure classification for each.
   */
  transportNotices?: TransportDegradationNotice[];
  /**
   * Transport-agnostic observation fields: the same shape exists for ACP
   * (sessionId + tool observations) and CLI (stdout only, no session).
   */
  unified?: {
    sessionId: string | null;
    toolObservations: UnifiedToolObservation[];
    eventCount: number;
  } | null;
  /** Session resume audit for this invocation. */
  sessionResume?: {
    attempted: boolean;
    applied: boolean;
    sessionIdUsed: string | null;
    reason: string | null;
  } | null;
  /** Transport and runtime capability declaration (PLANO-5 L1-B). */
  capabilities?: {
    toolCallInterception: boolean;
    structuredProgress: boolean;
    fileChangeTracking: boolean;
    liveCredentialBroker: boolean;
  };
  output: {
    text: string;
    stdout: string | null;
    stderr: string | null;
  };
  nextAction: {
    label: string;
    command: string | null;
  };
  safety: {
    approvalRequired: true;
    approvalBypassAllowed: false;
    noShellInterpolation: true;
    rawSecretsSerialized: false;
    profileOnlyNoDefaultBinding: true;
    filesystemSandboxClaimed: boolean;
    localCliIsNotOsSandbox: boolean;
    strongIsolationRequiredForUntrustedCli: true;
  };
};
