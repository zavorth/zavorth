import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthToolAdapter } from '../tools/ZavorthToolAdapter.js';
import { NodeMeshTool } from '../tools/NodeMeshTool.js';
import { KanbanTool } from '../tools/KanbanTool.js';
import { MultiBackendTerminalTool } from '../tools/MultiBackendTerminalTool.js';
import { EmailTool } from '../tools/EmailTool.js';
import { CalendarTool } from '../tools/CalendarTool.js';
import { DatabaseQueryTool } from '../tools/DatabaseQueryTool.js';
import { ZavorthStealthBrowseTool } from '../tools/ZavorthStealthBrowseTool.js';
import { ZavorthChannelSendTool } from '../tools/ZavorthChannelSendTool.js';
import { ZavorthDocumentExtractorTool } from '../tools/ZavorthDocumentExtractorTool.js';
import { ZavorthReceiptSearchTool } from '../tools/ZavorthReceiptSearchTool.js';
import { ZavorthPolicyEnforcerTool } from '../tools/ZavorthPolicyEnforcerTool.js';
import { ZavorthApiClientTool } from '../tools/ZavorthApiClientTool.js';
import { WebFirecrawlTool } from '../services/plugins/WebFirecrawlTool.js';
import { SearchSearXNGTool } from '../services/plugins/SearchSearXNGTool.js';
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
import { ZavorthWorkflowBuilderTool } from '../tools/ZavorthWorkflowBuilderTool.js';
import { ZavorthEdgeComputingTool } from '../tools/ZavorthEdgeComputingTool.js';
import { ZavorthBrowserAutomationTool } from '../tools/ZavorthBrowserAutomationTool.js';
import { ZavorthIntegrationsTool } from '../tools/ZavorthIntegrationsTool.js';
import { ZavorthToolAvailabilityTool } from '../tools/ZavorthToolAvailabilityTool.js';
import { ZavorthToolPolicyTool } from '../tools/ZavorthToolPolicyTool.js';
import { ZavorthDataScienceTool } from '../tools/ZavorthDataScienceTool.js';
import { ZavorthMlOpsTool } from '../tools/ZavorthMlOpsTool.js';
import { ZavorthContainerManagerTool } from '../tools/ZavorthContainerManagerTool.js';
import { ZavorthDatabaseAdminTool } from '../tools/ZavorthDatabaseAdminTool.js';
import { ZavorthFileSystemAdvancedTool } from '../tools/ZavorthFileSystemAdvancedTool.js';
import { ZavorthNetworkDiagnosticsTool } from '../tools/ZavorthNetworkDiagnosticsTool.js';
import { ZavorthSecurityScannerTool } from '../tools/ZavorthSecurityScannerTool.js';
import { ZavorthCloudStorageTool } from '../tools/ZavorthCloudStorageTool.js';
import { ZavorthNotificationTool } from '../tools/ZavorthNotificationTool.js';
import { ZavorthApiBuilderTool } from '../tools/ZavorthApiBuilderTool.js';
import { ZavorthTerminalBackendsTool } from '../tools/ZavorthTerminalBackendsTool.js';
import { ConnectionManageTool } from '../tool-runtime/tools/connection/ConnectionManageTool.js';
import { PlaywrightActionTool } from '../tool-runtime/tools/browser/PlaywrightActionTool.js';
import { VaultManageTool } from '../tools/VaultManageTool.js';
import { SiteSignInTool } from '../tools/SiteSignInTool.js';
import {
  ParticipantManageTool,
  ShareLinkManageTool,
  TranscriptManageTool,
  SystemUpgradeTool,
  EnvironmentDiscoverTool,
  ContextDiagnosticsTool,
} from '../tools/CollaborationOpsTools.js';

export function registerNetworkTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new NodeMeshTool());
  toolRegistry.register(new KanbanTool());
  toolRegistry.register(new MultiBackendTerminalTool());
  toolRegistry.register(new EmailTool());
  toolRegistry.register(new CalendarTool());
  toolRegistry.register(new DatabaseQueryTool());
  toolRegistry.register(new ZavorthStealthBrowseTool());
  toolRegistry.register(new ZavorthChannelSendTool());
  toolRegistry.register(new ZavorthDocumentExtractorTool());
  toolRegistry.register(new ZavorthReceiptSearchTool());
  toolRegistry.register(new ZavorthPolicyEnforcerTool());
  toolRegistry.register(new ZavorthApiClientTool());
  toolRegistry.register(new WebFirecrawlTool());
  toolRegistry.register(new SearchSearXNGTool());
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
  toolRegistry.register(new ZavorthWorkflowBuilderTool());
  toolRegistry.register(new ZavorthEdgeComputingTool());
  toolRegistry.register(new ZavorthBrowserAutomationTool());
  toolRegistry.register(new ZavorthIntegrationsTool());
  toolRegistry.register(new ZavorthToolAvailabilityTool());
  toolRegistry.register(new ZavorthToolPolicyTool());
  toolRegistry.register(new ZavorthDataScienceTool());
  toolRegistry.register(new ZavorthMlOpsTool());
  toolRegistry.register(new ZavorthContainerManagerTool());
  toolRegistry.register(new ZavorthDatabaseAdminTool());
  toolRegistry.register(new ZavorthFileSystemAdvancedTool());
  toolRegistry.register(new ZavorthNetworkDiagnosticsTool());
  toolRegistry.register(new ZavorthSecurityScannerTool());
  toolRegistry.register(new ZavorthCloudStorageTool());
  toolRegistry.register(new ZavorthNotificationTool());
  toolRegistry.register(new ZavorthApiBuilderTool());
  toolRegistry.register(new ZavorthTerminalBackendsTool());

  toolRegistry.register(
    new ZavorthToolAdapter(new ConnectionManageTool()),
    {
      toolName: 'connection_manage',
      surface: 'native-tool',
      capabilities: ['credential', 'network'],
      defaultRisk: 'dangerous',
      requiresConfirmation: true,
      canExfiltrateData: true,
      description: 'Manages external service connections, credentials, and OAuth flows.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new PlaywrightActionTool()),
    {
      toolName: 'playwright_browser',
      surface: 'native-tool',
      capabilities: ['network', 'browser', 'filesystem'],
      defaultRisk: 'review',
      requiresConfirmation: false,
      canExfiltrateData: true,
      description: 'Runs autonomous interactions in a headless web browser: navigate, click, type, extract, screenshot, tabs, new_tab, switch_tab, close_tab, and close.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new VaultManageTool()),
    {
      toolName: 'vault_manage',
      surface: 'native-tool',
      capabilities: ['credential', 'filesystem'],
      defaultRisk: 'dangerous',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Manages the encrypted user credential vault: check status, unlock, lock, list redacted credentials (with opaque SecretRefs), store credentials, generate TOTP codes, delete items, and import credentials.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new SiteSignInTool()),
    {
      toolName: 'site_sign_in',
      surface: 'native-tool',
      capabilities: ['credential', 'browser', 'network'],
      defaultRisk: 'dangerous',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Performs automated, secure site sign-in using an opaque SecretRef token: injects credentials directly into the browser DOM and handles 2FA TOTP challenges without ever exposing raw secrets to the model context.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new ParticipantManageTool()),
    {
      toolName: 'participant_manage',
      surface: 'native-tool',
      capabilities: ['memory'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Manages and queries group conversation participants across channels, attributes turns, and generates roster overviews.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new ShareLinkManageTool()),
    {
      toolName: 'share_link_manage',
      surface: 'native-tool',
      capabilities: ['network', 'audit'],
      defaultRisk: 'review',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Generates and manages revocable, time-limited read-only share links for sessions, transcripts, and artifacts with audit receipts.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new TranscriptManageTool()),
    {
      toolName: 'transcript_manage',
      surface: 'native-tool',
      capabilities: ['filesystem', 'memory'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Indexes, searches across past sessions, and exports transcripts in Markdown, JSON, or plain text formats.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new SystemUpgradeTool()),
    {
      toolName: 'system_upgrade',
      surface: 'native-tool',
      capabilities: ['filesystem', 'execution'],
      defaultRisk: 'dangerous',
      requiresConfirmation: true,
      canExfiltrateData: false,
      description: 'Executes governed system upgrades with pre-flight rehearsal, atomic snapshot creation, health probes, and surgical rollback.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new EnvironmentDiscoverTool()),
    {
      toolName: 'environment_discover',
      surface: 'native-tool',
      capabilities: ['local-observation'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Probes local environment for installed runtimes, configured LLM provider keys, local model daemons (Ollama), channel bots, and vault readiness.',
      source: 'explicit',
    },
  );

  toolRegistry.register(
    new ZavorthToolAdapter(new ContextDiagnosticsTool()),
    {
      toolName: 'context_diagnostics',
      surface: 'native-tool',
      capabilities: ['local-observation', 'audit'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      canExfiltrateData: false,
      description: 'Tracks model context window utilization pressure (nominal, moderate, high, critical), token accumulation, and provides proactive compaction guidance.',
      source: 'explicit',
    },
  );
}
