import type { SecurityAuditLogger } from '../services/SecurityAuditLogger.js';
import type { ToolHookPipelineService } from '../services/ToolHookPipelineService.js';
import type { TelemetryRuntimeService } from '../observability/telemetry/TelemetryRuntimeService.js';
import type { MessageActionRegistry } from '../domain/surface/application/surface-response/MessageActionRegistry.js';
import type { TaskLifecycleAffordanceService } from '../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import type { SurfaceAffordancePortRegistry } from '../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import type { ChannelCapabilityEvidenceStore } from '../channels/capabilities/ChannelCapabilityEvidenceStore.js';
import type { RuntimeCapabilityStateTracker } from '../services/lifecycle/RuntimeCapabilityStateTracker.js';

export interface ServiceToken<_T> {
  readonly id: symbol;
  readonly description: string;
}

export const ServiceTokens = {
  SecurityAuditLogger: {
    id: Symbol.for('zavorth.SecurityAuditLogger'),
    description: 'SecurityAuditLogger',
  } as ServiceToken<SecurityAuditLogger>,
  ToolHookPipelineService: {
    id: Symbol.for('zavorth.ToolHookPipelineService'),
    description: 'ToolHookPipelineService',
  } as ServiceToken<ToolHookPipelineService>,
  TelemetryRuntimeService: {
    id: Symbol.for('zavorth.TelemetryRuntimeService'),
    description: 'TelemetryRuntimeService',
  } as ServiceToken<TelemetryRuntimeService>,
  MessageActionRegistry: {
    id: Symbol.for('zavorth.MessageActionRegistry'),
    description: 'MessageActionRegistry',
  } as ServiceToken<MessageActionRegistry>,
  TaskLifecycleAffordanceService: {
    id: Symbol.for('zavorth.TaskLifecycleAffordanceService'),
    description: 'TaskLifecycleAffordanceService',
  } as ServiceToken<TaskLifecycleAffordanceService>,
  SurfaceAffordancePortRegistry: {
    id: Symbol.for('zavorth.SurfaceAffordancePortRegistry'),
    description: 'SurfaceAffordancePortRegistry',
  } as ServiceToken<SurfaceAffordancePortRegistry>,
  ChannelCapabilityEvidenceStore: {
    id: Symbol.for('zavorth.ChannelCapabilityEvidenceStore'),
    description: 'ChannelCapabilityEvidenceStore',
  } as ServiceToken<ChannelCapabilityEvidenceStore>,
  RuntimeCapabilityStateTracker: {
    id: Symbol.for('zavorth.RuntimeCapabilityStateTracker'),
    description: 'RuntimeCapabilityStateTracker',
  } as ServiceToken<RuntimeCapabilityStateTracker>,
} as const;
