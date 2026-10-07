import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthDockerComposeTool } from '../tools/ZavorthDockerComposeTool.js';
import { ZavorthSshTunnelTool } from '../tools/ZavorthSshTunnelTool.js';
import { ZavorthFileWatcherTool } from '../tools/ZavorthFileWatcherTool.js';
import { ZavorthNetworkTool } from '../tools/ZavorthNetworkTool.js';
import { ZavorthWebhookReceiverTool } from '../tools/ZavorthWebhookReceiverTool.js';
import { ZavorthRagBuilderTool } from '../tools/ZavorthRagBuilderTool.js';
import { ZavorthPrivacyVaultTool } from '../tools/ZavorthPrivacyVaultTool.js';
import { ZavorthDocProviderTool } from '../tools/ZavorthDocProviderTool.js';
import { ZavorthPromptLibraryTool } from '../tools/ZavorthPromptLibraryTool.js';
import { ZavorthTokenBudgetTool } from '../tools/ZavorthTokenBudgetTool.js';
import { ZavorthSandboxCloudTool } from '../tools/ZavorthSandboxCloudTool.js';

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
