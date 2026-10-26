import type { McpRuntimeService } from '../../../../../../domain/ecosystem/mcp/McpRuntimeService.js';
import type { McpCapabilityControlPlaneService } from '../../../../../ecosystem/application/McpCapabilityControlPlaneService.js';
import type { CapabilityLifecycleService } from '../../../../../ecosystem/application/CapabilityLifecycleService.js';
import type { RuntimeProfileService } from '../../../../../../../src/domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import type { TelegramChannelContractService } from '../TelegramChannelContractService.js';
import type { ContextEngine } from '../../../../../memory/application/context-engine/ContextEngine.js';
import type { LegacyUnifiedGatewayAdapter } from '../../../../../memory/application/context-engine/LegacyUnifiedGatewayAdapter.js';
import type { ZavorthAgentGateway } from '../../../../../../runtime/agent/index.js';

export type BotGatewayRuntimeOptions = {
  runtimeProfileService?: RuntimeProfileService;
  contextEngine?: ContextEngine;
  legacyUnifiedGateway?: LegacyUnifiedGatewayAdapter;
  agentGateway?: ZavorthAgentGateway;
  capabilityLifecycleService?: CapabilityLifecycleService;
  mcpRuntimeService?: Pick<McpRuntimeService, 'readSnapshot' | 'reloadServer' | 'stopServer'>;
  mcpCapabilityControlPlaneService?: McpCapabilityControlPlaneService;
  telegramChannelContractService?: TelegramChannelContractService;
};
