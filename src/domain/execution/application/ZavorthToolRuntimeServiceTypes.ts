import type { CapabilityRegistry } from '../../../capabilities/CapabilityRegistry.js';
import type { InternalControlPlaneApiService } from '../../../api/internal/InternalControlPlaneApiService.js';
import type { ZavorthProactivePermissionService } from './ZavorthProactivePermissionService.js';
import type { EchoExecutionBoundaryService } from '../infrastructure/ExecutionBoundaryService.js';
import type { EchoExecutionLedgerService } from '../domain/execution/infrastructure/EchoExecutionLedgerService.js';
import type { EchoPendingExecutionStoreService } from '../domain/execution/infrastructure/EchoPendingExecutionStoreService.js';
import type { EchoVoiceTelemetryService } from '../domain/observability/infrastructure/EchoVoiceTelemetryService.js';
import type { EchoCapabilitySurfaceStateService } from '../domain/platform-ecosystem/application/EchoCapabilitySurfaceStateService.js';
import type { EchoSpeechSynthesisService } from '../domain/surface/application/EchoSpeechSynthesisService.js';
import type { ZavorthWatchModeControlPlaneService } from '../../../application/services/ZavorthWatchModeControlPlaneService.js';
import type { EchoSpeechSynthesisProvider } from '../../surface/domain/SpeechSynthesisPorts.js';
import type { ChatMessage } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { ToolCategory } from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type { EchoToolCall } from '../domain/ecosystem/tool-runtime/types/EchoTypes.js';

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
  pendingExecutionStore?: EchoPendingExecutionStoreService;
  executionBoundary?: EchoExecutionBoundaryService;
  executionLedger?: EchoExecutionLedgerService;
  voiceTelemetry?: EchoVoiceTelemetryService;
  voiceProvider?: EchoSpeechSynthesisProvider;
  geminiVoiceService?: EchoSpeechSynthesisProvider;
  speechSynthesisService?: Pick<EchoSpeechSynthesisService, 'synthesize'>;
  capabilityRegistry?: CapabilityRegistry;
  capabilitySurfaceState?: EchoCapabilitySurfaceStateService;
  controlPlaneApi?: InternalControlPlaneApiService;
  watchModeControlPlane?: Pick<ZavorthWatchModeControlPlaneService, 'buildSnapshot'>;
};

export type ToolExecutionTrace = {
  toolCall: EchoToolCall;
  inlineData?: ChatMessage['inlineData'];
};
