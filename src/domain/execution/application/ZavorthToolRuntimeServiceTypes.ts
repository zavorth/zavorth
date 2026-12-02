import type { CapabilityRegistry } from '../../../capabilities/CapabilityRegistry.js';
import type { InternalControlPlaneApiPort } from '../../../contracts/core/InternalControlPlanePort.js';
import type { ZavorthProactivePermissionService } from './ZavorthProactivePermissionService.js';
import type { EchoExecutionBoundaryService } from '../infrastructure/ExecutionBoundaryService.js';
import type { ExecutionLedgerService } from '../infrastructure/ExecutionLedgerService.js';
import type { PendingExecutionStoreService } from '../infrastructure/PendingExecutionStoreService.js';
import type { VoiceTelemetryService } from '../../observability/infrastructure/VoiceTelemetryService.js';
import type { CapabilitySurfaceStateService } from '../../ecosystem/application/CapabilitySurfaceStateService.js';
import type { SpeechSynthesisService } from '../../surface/application/SpeechSynthesisService.js';
import type { ZavorthWatchModeControlPlaneService } from '../../../application/services/ZavorthWatchModeControlPlaneService.js';
import type { EchoSpeechSynthesisProvider } from '../../surface/domain/SpeechSynthesisPorts.js';
import type { ChatMessage } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { IZavorthTool, ToolCategory } from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type { EchoToolCall } from '../../ecosystem/tool-runtime/types/ToolRuntimeTypes.js';

export type EchoSurfaceOptions = {
  category?: ToolCategory;
  sessionId?: string;
  requestedBy?: string;
  surface?: string;
};

export type NormalizedEchoSurfaceOptions = {
  category?: ToolCategory;
  sessionId: string;
  requestedBy: string;
  surface: string;
};

export type ZavorthEchoRuntime = {
  llmProvider?: string;
  llmFallbackOrder?: string[];
  permissionService?: ZavorthProactivePermissionService;
  pendingExecutionStore?: PendingExecutionStoreService;
  executionBoundary?: EchoExecutionBoundaryService;
  executionLedger?: ExecutionLedgerService;
  voiceTelemetry?: VoiceTelemetryService;
  voiceProvider?: EchoSpeechSynthesisProvider;
  speechSynthesisService?: Pick<SpeechSynthesisService, 'synthesize'>;
  capabilityRegistry?: CapabilityRegistry;
  capabilitySurfaceState?: CapabilitySurfaceStateService;
  controlPlaneApi?: InternalControlPlaneApiPort;
  watchModeControlPlane?: Pick<ZavorthWatchModeControlPlaneService, 'buildSnapshot'>;
  /** Extra IZavorthTool instances to register in the orchestrator (e.g. gateway room manage tool). */
  extraTools?: IZavorthTool[];
};

export type ToolExecutionTrace = {
  toolCall: EchoToolCall;
  inlineData?: ChatMessage['inlineData'];
};
