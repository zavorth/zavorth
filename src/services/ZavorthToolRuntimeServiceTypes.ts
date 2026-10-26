import type { CapabilityRegistry } from '../capabilities/CapabilityRegistry.js';
import type { InternalControlPlaneApiService } from '../api/internal/InternalControlPlaneApiService.js';
import type { ZavorthProactivePermissionService } from './ZavorthProactivePermissionService.js';
import type { EchoExecutionBoundaryService } from '../domain/execution/infrastructure/ExecutionBoundaryService.js';
import type { ExecutionLedgerService } from '../domain/execution/infrastructure/ExecutionLedgerService.js';
import type { PendingExecutionStoreService } from '../domain/execution/infrastructure/PendingExecutionStoreService.js';
import type { VoiceTelemetryService } from '../domain/observability/infrastructure/VoiceTelemetryService.js';
import type { CapabilitySurfaceStateService } from '../domain/ecosystem/application/CapabilitySurfaceStateService.js';
import type { SpeechSynthesisService } from '../domain/surface/application/SpeechSynthesisService.js';
import type { ZavorthWatchModeControlPlaneService } from './ZavorthWatchModeControlPlaneService.js';
import type { EchoSpeechSynthesisProvider } from '../domain/surface/domain/SpeechSynthesisPorts.js';
import type { ChatMessage } from '../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type { ToolCategory } from '../domain/ecosystem/tool-runtime/types/IZavorthTool.js';
import type { EchoToolCall } from '../domain/ecosystem/tool-runtime/types/ToolRuntimeTypes.js';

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
  geminiVoiceService?: EchoSpeechSynthesisProvider;
  speechSynthesisService?: Pick<SpeechSynthesisService, 'synthesize'>;
  capabilityRegistry?: CapabilityRegistry;
  capabilitySurfaceState?: CapabilitySurfaceStateService;
  controlPlaneApi?: InternalControlPlaneApiService;
  watchModeControlPlane?: Pick<ZavorthWatchModeControlPlaneService, 'buildSnapshot'>;
};

export type ToolExecutionTrace = {
  toolCall: EchoToolCall;
  inlineData?: ChatMessage['inlineData'];
};
