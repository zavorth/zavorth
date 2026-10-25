import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthDockerComposeTool } from '../domain/ecosystem/tools/ZavorthDockerComposeTool.js';
import { ZavorthSshTunnelTool } from '../domain/ecosystem/tools/ZavorthSshTunnelTool.js';
import { ZavorthFileWatcherTool } from '../domain/ecosystem/tools/ZavorthFileWatcherTool.js';
import { ZavorthNetworkTool } from '../domain/ecosystem/tools/ZavorthNetworkTool.js';
import { ZavorthWebhookReceiverTool } from '../domain/ecosystem/tools/ZavorthWebhookReceiverTool.js';
import { ZavorthRagBuilderTool } from '../domain/ecosystem/tools/ZavorthRagBuilderTool.js';
import { ZavorthPrivacyVaultTool } from '../domain/ecosystem/tools/ZavorthPrivacyVaultTool.js';
import { ZavorthDocProviderTool } from '../domain/ecosystem/tools/ZavorthDocProviderTool.js';
import { ZavorthPromptLibraryTool } from '../domain/ecosystem/tools/ZavorthPromptLibraryTool.js';
import { ZavorthTokenBudgetTool } from '../domain/ecosystem/tools/ZavorthTokenBudgetTool.js';
import { ZavorthSandboxCloudTool } from '../domain/ecosystem/tools/ZavorthSandboxCloudTool.js';

export function registerNetworkDevOpsTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthDockerComposeTool());
  toolRegistry.register(new ZavorthSshTunnelTool());
  toolRegistry.register(new ZavorthFileWatcherTool());
  toolRegistry.register(new ZavorthNetworkTool());
  toolRegistry.register(new ZavorthWebhookReceiverTool());
  toolRegistry.register(new ZavorthRagBuilderTool());
  toolRegistry.register(new ZavorthPrivacyVaultTool());
  toolRegistry.register(new ZavorthDocProviderTool());
  toolRegistry.register(new ZavorthPromptLibraryTool());
  toolRegistry.register(new ZavorthTokenBudgetTool());
  toolRegistry.register(new ZavorthSandboxCloudTool());
}
