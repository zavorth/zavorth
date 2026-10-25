import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthToolAdapter } from '../domain/ecosystem/tools/ZavorthToolAdapter.js';
import { ConnectionManageTool } from '../domain/ecosystem/tool-runtime/tools/connection/ConnectionManageTool.js';
import { PlaywrightActionTool } from '../domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';
import { VaultManageTool } from '../domain/ecosystem/tools/VaultManageTool.js';
import { SiteSignInTool } from '../domain/ecosystem/tools/SiteSignInTool.js';
import {
  ParticipantManageTool,
  ShareLinkManageTool,
  TranscriptManageTool,
  SystemUpgradeTool,
  EnvironmentDiscoverTool,
  ContextDiagnosticsTool,
} from '../domain/ecosystem/tools/CollaborationOpsTools.js';

export function registerNetworkGovernedAdapterTools(toolRegistry: ToolRegistry): void {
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
      description: 'Runs autonomous interactions in a headless web browser: navigate, click, type, extract, screenshot, tabs, new_tab, switch_tab, and close.',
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
