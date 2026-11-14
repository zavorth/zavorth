/**
 * Default external agent profiles — declarative registration inputs, not
 * privileged classes. Each input describes HOW to reach one external agent;
 * the gateway's normalizeProfile handles sanitization, safety, and persistence.
 *
 * Adding a new external agent = adding an entry here (data), not writing
 * a new executor class.
 */
import type { ZavorthExternalAgentRegisterInput } from '../../domain/execution/application/ZavorthExternalAgentGatewaySanitization.js';
import { envStringOr } from '@zavorth/config/runtimeEnv.js';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';

function profile(input: Partial<ZavorthExternalAgentRegisterInput> & { id: string; label: string }): ZavorthExternalAgentRegisterInput {
  return {
    ...input,
    approvalGranted: true,
    requestedBy: 'bootstrap',
    source: 'manual',
  };
}

export const DEFAULT_EXTERNAL_AGENT_PROFILES: readonly ZavorthExternalAgentRegisterInput[] = [
  profile({
    id: 'gemini-cli',
    label: 'Gemini CLI',
    adapter: 'cli',
    command: PROVIDER_IDS.gemini,
    args: ['--prompt'],
    promptMode: 'arg',
    allowedCapabilities: ['text-generation', 'code-generation'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'claude-code',
    label: 'Claude Code',
    adapter: 'cli',
    command: PROVIDER_IDS.claude,
    args: ['--print'],
    promptMode: 'arg',
    allowedCapabilities: ['text-generation', 'code-generation', 'file-editing'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'codex-cli',
    label: 'Codex CLI',
    adapter: 'cli',
    command: 'codex',
    args: ['--quiet'],
    promptMode: 'arg',
    allowedCapabilities: ['text-generation', 'code-generation', 'file-editing'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: ['OPENAI_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'opencode-cli',
    label: 'OpenCode',
    adapter: 'cli',
    command: 'opencode',
    args: ['--agent', 'build'],
    promptMode: 'arg',
    allowedCapabilities: ['text-generation', 'code-generation', 'file-editing'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: ['OPENCODE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'ai-studio',
    label: 'Google AI Studio',
    adapter: 'http',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    promptMode: 'json',
    allowedCapabilities: ['text-generation', 'code-generation', 'vision'],
    enableLive: true,
    allowRemoteNetwork: true,
    envAllowlist: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'jules',
    label: 'Google Jules',
    adapter: 'http',
    endpoint: 'https://jules.google.com/api',
    promptMode: 'json',
    allowedCapabilities: ['code-generation', 'task-planning'],
    enableLive: true,
    allowRemoteNetwork: true,
    envAllowlist: ['GOOGLE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'stitch',
    label: 'Google Stitch',
    adapter: 'http',
    endpoint: 'https://stitch.googleapis.com/v1',
    promptMode: 'json',
    allowedCapabilities: ['ui-generation', 'design'],
    enableLive: true,
    allowRemoteNetwork: true,
    envAllowlist: ['GOOGLE_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'gemini-managed-agent',
    label: 'Gemini Managed Agent',
    adapter: 'acp',
    command: PROVIDER_IDS.gemini,
    args: ['--managed-agent'],
    acpServerId: 'gemini-managed',
    acpTransport: 'acp-sdk-stdio',
    promptMode: 'stdin',
    allowedCapabilities: ['text-generation', 'code-generation', 'task-planning'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: ['GEMINI_API_KEY'],
    isolation: 'local-supervised',
  }),
  profile({
    id: 'external-executor',
    label: 'External Executor (Generic CLI)',
    adapter: 'cli',
    command: envStringOr('EXTERNAL_EXECUTOR_CLI_PATH', 'external-executor'),
    args: [],
    promptMode: 'arg',
    allowedCapabilities: ['text-generation', 'code-generation', 'file-editing'],
    enableLive: true,
    allowRemoteNetwork: false,
    envAllowlist: [],
    isolation: 'local-supervised',
  }),
];
