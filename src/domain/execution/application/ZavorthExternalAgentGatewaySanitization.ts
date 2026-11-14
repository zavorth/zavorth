import { createHash } from 'node:crypto';
import path from 'node:path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import {
  type ZavorthExternalAgentAdapterKind,
  type ZavorthExternalAgentGatewayReceipt,
  type ZavorthExternalAgentIsolationKind,
  type ZavorthExternalAgentNetworkMode,
  type ZavorthExternalAgentProfile,
} from '../../../contracts/external/ZavorthExternalAgentGatewayContract.js';
import { sanitizeTransportChain, type TransportChainEntry } from '../../ecosystem/domain/external-agents/TransportChain.js';
import type { SessionResumeProfileConfig } from '../../ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export const DEFAULT_TIMEOUT_MS = 60_000;
export const MAX_OUTPUT_CHARS = 24_000;

export type CliExecutionPlan = {
  command: string;
  args: string[];
  cwd: string;
  inputText: string | undefined;
  isolationKind: ZavorthExternalAgentIsolationKind;
  isolationStrongBoundary: boolean;
  sandboxCommand: string | null;
  liveNetworkPerformed: boolean;
  blockedReason: string | null;
};

export type ZavorthExternalAgentRegisterInput = {
  id?: string | null;
  label?: string | null;
  adapter?: ZavorthExternalAgentAdapterKind | null;
  transports?: TransportChainEntry[] | null;
  sessionResume?: SessionResumeProfileConfig | null;
  root?: string | null;
  command?: string | null;
  args?: string[];
  endpoint?: string | null;
  acpServerId?: string | null;
  acpTransport?: 'local-jsonrpc' | 'stdio-jsonrpc' | 'acp-sdk-stdio' | 'mock-jsonrpc' | null;
  promptMode?: 'stdin' | 'arg' | 'json' | null;
  allowedCapabilities?: string[];
  enableLive?: boolean;
  allowRemoteNetwork?: boolean;
  envAllowlist?: string[];
  isolation?: ZavorthExternalAgentIsolationKind | 'local' | null;
  sandboxImage?: string | null;
  dockerImage?: string | null;
  wslDistro?: string | null;
  workspaceMount?: string | null;
  sandboxWorkdir?: string | null;
  workingDirectory?: string | null;
  network?: ZavorthExternalAgentNetworkMode | null;
  readOnlyRoot?: boolean;
  requireStrongIsolation?: boolean;
  requestedBy?: string | null;
  approvalGranted?: boolean;
  onboardingCandidateId?: string | null;
  source?: 'manual' | 'onboarding-candidate' | 'api' | typeof CHANNEL_IDS.telegram;
};

export function sanitizeEnvAllowlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const entry of value) {
    const name = String(entry || '').trim();
    if (name && isValidEnvName(name) && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

export function isValidEnvName(name: string): boolean {
  if (name.length === 0 || name.length > 128) return false;
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    const isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const isDigit = code >= 48 && code <= 57;
    const isUnderscore = code === 95;
    if (index === 0 && !isLetter && !isUnderscore) return false;
    if (!isLetter && !isDigit && !isUnderscore) return false;
  }
  return true;
}

export function sanitizeProfile(value: unknown): ZavorthExternalAgentProfile | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as ZavorthExternalAgentProfile;
  const adapter = ['cli', 'http', 'acp', 'mcp', 'pty'].includes(entry.adapter) ? entry.adapter : null;
  const id = normalizeId(entry.id || '');
  if (!adapter || !id) return null;
  const isolation = sanitizeIsolation(entry.isolation, adapter, entry.root || null);
  const args = Array.isArray(entry.args) ? entry.args.map((arg) => String(arg)) : [];
  const endpoint = typeof entry.endpoint === 'string' ? entry.endpoint : null;
  const promptMode = entry.promptMode === 'arg' || entry.promptMode === 'json' ? entry.promptMode : 'stdin';
  const command = typeof entry.command === 'string' ? entry.command : null;
  const transports = sanitizeTransportChain(
    { transports: entry.transports },
    { kind: adapter, command, args, endpoint, promptMode },
  ).transports;
  const sessionResume = sanitizeSessionResume(entry.sessionResume);
  const envAllowlist = sanitizeEnvAllowlist((entry as { envAllowlist?: unknown }).envAllowlist);
  return {
    ...entry,
    id,
    adapter,
    transports,
    sessionResume,
    status: entry.status === 'disabled' ? 'disabled' : 'enabled',
    args,
    allowedCapabilities: Array.isArray(entry.allowedCapabilities)
      ? entry.allowedCapabilities.map((cap) => String(cap))
      : [],
    envAllowlist,
    liveExecutionEnabled: entry.liveExecutionEnabled === true,
    allowRemoteNetwork: entry.allowRemoteNetwork === true,
    isolation,
    safety: {
      requiresApprovalPerInvocation: true,
      noDefaultRuntimeBinding: true,
      secretsPassedThroughEnv: envAllowlist.length > 0,
      toolExposureByDefault: false,
      strongIsolationAvailable: true,
      localCliIsNotOsSandbox: adapter === 'cli' && isolation.kind === 'local-supervised',
    },
  };
}

export function sanitizeReceipt(value: unknown): ZavorthExternalAgentGatewayReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const receipt = value as ZavorthExternalAgentGatewayReceipt;
  if (receipt.surface !== 'external-agent-gateway') return null;
  return {
    ...receipt,
    profile: sanitizeProfileForReceipt(sanitizeProfile(receipt.profile)),
    unified: receipt.unified
      ? {
        sessionId: receipt.unified.sessionId,
        toolObservations: receipt.unified.toolObservations.map((observation) => ({
          ...observation,
          summary: redactSensitiveText(observation.summary),
        })),
        eventCount: receipt.unified.eventCount,
      }
      : receipt.unified,
    request: {
      ...receipt.request,
      promptPreview: receipt.request?.promptPreview ? redactSensitiveText(receipt.request.promptPreview) : null,
    },
    execution: {
      ...receipt.execution,
      args: Array.isArray(receipt.execution?.args) ? receipt.execution.args.map((arg) => redactSensitiveText(arg)) : [],
      endpoint: receipt.execution?.endpoint ? redactSensitiveText(receipt.execution.endpoint) : null,
    },
    output: {
      text: truncate(redactSensitiveText(receipt.output?.text || '')),
      stdout:
        receipt.output?.stdout === null || receipt.output?.stdout === undefined
          ? null
          : truncate(redactSensitiveText(receipt.output.stdout)),
      stderr:
        receipt.output?.stderr === null || receipt.output?.stderr === undefined
          ? null
          : truncate(redactSensitiveText(receipt.output.stderr)),
    },
  };
}

export function normalizeIsolation(
  input: ZavorthExternalAgentRegisterInput,
  adapter: ZavorthExternalAgentAdapterKind,
  root: string | null,
  projectRoot: string,
): ZavorthExternalAgentProfile['isolation'] {
  const kind = adapter === 'cli' ? normalizeIsolationKind(input.isolation) : 'local-supervised';
  const network = normalizeNetworkMode(input.network);
  const required = input.requireStrongIsolation === true;
  const image = clean(input.sandboxImage || input.dockerImage);
  const distro = clean(input.wslDistro);
  const workspaceMount = input.workspaceMount
    ? resolveHostWorkspaceMount(String(input.workspaceMount))
    : kind === 'docker'
      ? root || projectRoot
      : null;
  const workingDirectory =
    clean(input.sandboxWorkdir || input.workingDirectory) || (kind === 'docker' ? '/workspace' : null);
  const notes = buildIsolationNotes(adapter, kind, required);
  return {
    kind,
    required,
    strongBoundary: kind === 'docker' || kind === 'wsl',
    image: kind === 'docker' ? image : null,
    distro: kind === 'wsl' ? distro || 'Ubuntu' : null,
    workspaceMount,
    workingDirectory,
    network,
    readOnlyRoot: kind === 'docker' ? input.readOnlyRoot !== false : input.readOnlyRoot === true,
    notes,
  };
}

export function sanitizeIsolation(
  value: unknown,
  adapter: ZavorthExternalAgentAdapterKind,
  root: string | null,
): ZavorthExternalAgentProfile['isolation'] {
  const entry = value && typeof value === 'object' ? (value as Partial<ZavorthExternalAgentProfile['isolation']>) : {};
  const kind = adapter === 'cli' ? normalizeIsolationKind(entry.kind) : 'local-supervised';
  const required = entry.required === true;
  return {
    kind,
    required,
    strongBoundary: kind === 'docker' || kind === 'wsl',
    image: kind === 'docker' ? clean(entry.image) : null,
    distro: kind === 'wsl' ? clean(entry.distro) || 'Ubuntu' : null,
    workspaceMount: clean(entry.workspaceMount) || (kind === 'docker' ? root : null),
    workingDirectory: clean(entry.workingDirectory) || (kind === 'docker' ? '/workspace' : null),
    network: normalizeNetworkMode(entry.network),
    readOnlyRoot: kind === 'docker' ? entry.readOnlyRoot !== false : entry.readOnlyRoot === true,
    notes: Array.isArray(entry.notes)
      ? entry.notes.map((note) => String(note)).filter(Boolean)
      : buildIsolationNotes(adapter, kind, required),
  };
}

export function normalizeIsolationKind(value: unknown): ZavorthExternalAgentIsolationKind {
  if (value === 'docker') return 'docker';
  if (value === 'wsl') return 'wsl';
  return 'local-supervised';
}

export function normalizeNetworkMode(value: unknown): ZavorthExternalAgentNetworkMode {
  if (value === 'profile') return 'profile';
  if (value === 'local-only') return 'local-only';
  return 'disabled';
}

export function buildIsolationNotes(
  adapter: ZavorthExternalAgentAdapterKind,
  kind: ZavorthExternalAgentIsolationKind,
  required: boolean,
): string[] {
  const notes: string[] = [];
  if (adapter !== 'cli') notes.push('isolation currently applies to CLI adapter execution');
  if (kind === 'local-supervised') notes.push('local supervised CLI is not an operating-system sandbox');
  if (kind === 'docker') notes.push('Docker run provides the process boundary for this profile');
  if (kind === 'wsl') notes.push('WSL provides the process boundary for this profile');
  if (required) notes.push('strong isolation is required before live invocation');
  return notes;
}

export function emptyCliPlan(
  profile: ZavorthExternalAgentProfile,
  inputText: string | undefined,
  blockedReason: string,
): CliExecutionPlan {
  return {
    command: profile.command || '',
    args: profile.args,
    cwd: profile.root || process.cwd(),
    inputText,
    isolationKind: profile.isolation.kind,
    isolationStrongBoundary: profile.isolation.strongBoundary,
    sandboxCommand: null,
    liveNetworkPerformed: false,
    blockedReason,
  };
}

export function resolveHostWorkspaceMount(value: string): string {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  if (/^[a-zA-Z]:[\\/]/.test(raw) || /(?:^|[\\/])[a-zA-Z]:[\\/]/.test(raw)) {
    return raw;
  }
  return path.resolve(raw);
}

export function toWslPath(value: string): string {
  const raw = String(value || '').trim();
  if (!raw) return '~';

  const embeddedDrive = raw.match(/(?:^|[\\/])([a-zA-Z]):[\\/](.*)$/);
  if (embeddedDrive) {
    const rest = embeddedDrive[2].replace(/\\/g, '/').replace(/^\/+/g, '');
    return `/mnt/${embeddedDrive[1].toLowerCase()}/${rest}`;
  }

  if (raw.startsWith('/')) return raw;
  const uncMatch = raw.match(/^\\\\(?:wsl(?:\.localhost)?\$?)\\[^\\]+\\(.+)$/i);
  if (uncMatch) return `/${uncMatch[1].replace(/\\/g, '/')}`;
  const driveMatch = raw.match(/^([a-zA-Z]):[\\/](.+)$/);
  if (driveMatch) return `/mnt/${driveMatch[1].toLowerCase()}/${driveMatch[2].replace(/\\/g, '/')}`;
  return raw.replace(/\\/g, '/');
}

export function inferAdapter(input: ZavorthExternalAgentRegisterInput): ZavorthExternalAgentAdapterKind {
  if (input.adapter) return input.adapter;
  if (input.endpoint && String(input.endpoint).toLowerCase().includes('mcp')) return 'mcp';
  if (input.endpoint) return 'http';
  if (input.acpServerId || input.acpTransport) return 'acp';
  return 'cli';
}

export function clean(value: unknown): string | null {
  const text = String(value || '').trim();
  return text ? text.slice(0, 1000) : null;
}

export function cleanCommand(value: unknown): string | null {
  const text = clean(value);
  if (!text) return null;
  return /[|;&<>`]/.test(text) ? null : text;
}

export function normalizeId(value: unknown): string {
  const base = String(value || 'external-agent')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || `external-agent-${Date.now()}`;
}

export function sortProfiles(profiles: ZavorthExternalAgentProfile[]): ZavorthExternalAgentProfile[] {
  return [...profiles].sort((a, b) => a.id.localeCompare(b.id));
}

export function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

export function hashPrompt(prompt: string): string {
  return createHash('sha256').update(prompt).digest('hex').slice(0, 24);
}

export function truncate(value: string, max = MAX_OUTPUT_CHARS): string {
  return String(value || '').length > max ? `${String(value).slice(0, max)}\n[truncated]` : String(value || '');
}

export function redactSensitiveText(value: unknown): string {
  return String(value || '')
    .replace(/\b(sk-[A-Za-z0-9_-]{12})\b/g, 'sk-[redacted]')
    .replace(/\b(xox[baprs]-[A-Za-z0-9-]{12})\b/g, 'xox-[redacted]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{12})\b/g, 'gh_[redacted]')
    .replace(/\b([A-Za-z0-9+/]{40}={0,2})\b/g, '[redacted-secret-like-token]')
    .replace(
      /\b([A-Z0-9_]*(?:api[_-]?key|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL)[A-Z0-9_]*)\s*[:=]\s*([^\s"'`,;]+)/gi,
      '$1=[redacted]',
    );
}

export function sanitizeProfileForReceipt(profile: ZavorthExternalAgentProfile | null): ZavorthExternalAgentProfile | null {
  if (!profile) return null;
  return {
    ...profile,
    args: profile.args.map((arg) => redactSensitiveText(arg)),
    endpoint: profile.endpoint ? redactSensitiveText(profile.endpoint) : null,
    acp: {
      ...profile.acp,
      serverId: profile.acp.serverId ? redactSensitiveText(profile.acp.serverId) : null,
    },
    transports: profile.transports?.map((entry) => ({
      ...entry,
      args: entry.args?.map((arg) => redactSensitiveText(arg)),
      endpoint: entry.endpoint ? redactSensitiveText(entry.endpoint) : null,
    })),
  };
}

export function isLocalEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  } catch (error: unknown) {
    logger.warn('[Zavorth External Agent way] operation failed', error);
    return false;
  }
}

export function isMissingFileError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

export function sanitizeSessionResume(value: unknown): SessionResumeProfileConfig | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<SessionResumeProfileConfig>;
  if (candidate.mode !== 'flag' && candidate.mode !== 'none') return null;
  if (candidate.mode === 'none') return { mode: 'none', flagTemplate: null };
  const template = typeof candidate.flagTemplate === 'string' && candidate.flagTemplate.includes('{sessionId}')
    ? candidate.flagTemplate
    : null;
  return { mode: 'flag', flagTemplate: template };
}

/**
 * Resolves a CLI command the way the host shell would, before any spawn:
 * a command naming a location is checked directly, a bare name is searched
 * along PATH (with PATHEXT candidates on Windows). Deterministic and
 * locale-independent, unlike matching the shell's localized stderr.
 */
export function isCommandResolvable(
  command: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  exists: (filePath: string) => boolean,
): boolean {
  if (/[\\/]/u.test(command)) {
    return exists(command);
  }
  const pathValue = env.PATH ?? env.Path ?? '';
  if (!pathValue) return false;
  const pathSeparator = platform === 'win32' ? ';' : ':';
  const extensions = platform === 'win32'
    ? ['', ...(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')]
    : [''];
  return pathValue
    .split(pathSeparator)
    .filter(Boolean)
    .some((directory) => extensions.some((extension) => exists(path.join(directory, `${command}${extension}`))));
}

export function buildSafeEnv(profile?: { envAllowlist?: readonly string[] } | null): NodeJS.ProcessEnv {
  const allowed = [
    'PATH',
    'Path',
    'SystemRoot',
    'COMSPEC',
    'PATHEXT',
    'HOME',
    'USERPROFILE',
    'TMP',
    'TEMP',
    'LANG',
    'LC_ALL',
    'APPDATA',
    'LOCALAPPDATA',
    'PROGRAMDATA',
    'USERDOMAIN',
    'USERNAME',
    'PROCESSOR_ARCHITECTURE',
    'NUMBER_OF_PROCESSORS',
    'OS',
  ];
  const env: NodeJS.ProcessEnv = {};
  for (const key of allowed) {
    if (process.env[key]) env[key] = process.env[key];
  }
  for (const name of profile?.envAllowlist ?? []) {
    if (process.env[name]) env[name] = process.env[name];
  }
  env.ZAVORTH_EXTERNAL_AGENT_GATEWAY = '1';
  return env;
}
