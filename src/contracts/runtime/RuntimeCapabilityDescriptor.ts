import { CONTRACTS } from '../registry.js';
export const RUNTIME_CAPABILITY_DESCRIPTOR_CONTRACT_VERSION = CONTRACTS.RUNTIME_CAPABILITY_DESCRIPTOR;

export type RuntimeCapabilityCategory =
  | 'agent-core'
  | 'memory'
  | 'voice'
  | 'channels'
  | 'providers'
  | 'skills'
  | 'automation'
  | 'execution'
  | 'interfaces'
  | 'extensions'
  | 'governance';

export type RuntimeCapabilityRiskPosture = 'safe-read' | 'approval-gated' | 'external-gated' | 'sandboxed';

export interface RuntimeReadinessResult {
  readonly ready: boolean;
  readonly reason?: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly mode?: 'live' | 'degraded' | 'unavailable' | 'outbox-ready';
  readonly evidence?: string[];
  readonly fixCommand?: string | null;
}

export type RuntimeCapabilityStartVerdict = 'fail-closed' | 'warn';

export type RuntimeCapabilityRuntimeState = 'dormant' | 'active' | 'degraded' | 'fail-closed';

export interface RuntimeCapabilityStatePublication {
  readonly capabilityId: string;
  readonly category: string;
  readonly label: string;
  readonly state: RuntimeCapabilityRuntimeState;
  readonly detail?: string;
  readonly fixCommand?: string | null;
}

export interface RuntimeCapabilityBootContext {
  readonly profile: string;
  updateProgress(stage: string): void;
  log(level: 'info' | 'warn' | 'error', source: string, message: string): void;
}

export interface RuntimeCapabilityBootSpec<C extends RuntimeCapabilityBootContext = RuntimeCapabilityBootContext> {
  readonly progressStage?: string;
  readonly dependsOn?: readonly string[];
  readonly externallyManaged?: boolean;
  readonly onStartError?: (error: unknown, context: C) => RuntimeCapabilityStartVerdict;
  readonly sidecars?: readonly RuntimeCapabilitySidecarSpec<C>[];
}

export interface RuntimeCapabilitySidecarSpec<C extends RuntimeCapabilityBootContext = RuntimeCapabilityBootContext> {
  readonly id: string;
  readonly label: string;
  readonly start: (context: C) => Promise<void> | void;
}

export interface RuntimeCapabilityDescriptor<C extends RuntimeCapabilityBootContext = RuntimeCapabilityBootContext> {
  readonly id: string;
  readonly label: string;
  readonly category: RuntimeCapabilityCategory;
  readonly riskPosture?: RuntimeCapabilityRiskPosture;
  readonly isPublicSurface: boolean;
  readonly transportType?: 'native-api' | 'bridge-http' | 'webhook' | 'local-outbox' | 'in-process';
  readonly supportsMessageEditing?: boolean;
  readonly supportsDrafts?: boolean;
  readonly probeReadiness: (
    env?: Record<string, string | undefined>,
  ) => Promise<RuntimeReadinessResult> | RuntimeReadinessResult;
  readonly boot?: RuntimeCapabilityBootSpec<C>;
  readonly commands?: readonly string[];
  readonly docs?: readonly string[];
  readonly metadata?: Record<string, unknown>;
}
