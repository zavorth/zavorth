/**
 * Pure helpers for native tool-loop exposure profiles (safe / daily-ops / full).
 * Keeps MAX caps, always-expose sets, and profile name resolution unit-testable.
 */

import type { SurfaceAffordanceId } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { loadSkillsYaml } from '../../../../config/skillsGate.js';
import { yamlFirst } from '../../../../config/yamlPrecedence.js';
import type { SurfaceCapabilityContext } from '../../../../channels/capabilities/SurfaceCapabilityGate.js';
import { PromptCachePreservationPolicy } from '../../../../domain/actors/policies/PromptCachePreservationPolicy.js';

export type ToolExposureProfileName = 'safe' | 'daily-ops' | 'full';

export const SAFE_MAX_EXPOSED_TOOLS = 12;
/** leaner daily-ops hot path (was 24). */
export const DAILY_OPS_MAX_EXPOSED_TOOLS = 18;
export const FULL_MAX_EXPOSED_TOOLS = 40;

export const DEFAULT_TOOL_AFFORDANCE_REQUIREMENTS: Record<string, readonly SurfaceAffordanceId[]> = {
  react: ['reactions'],
  reactions: ['reactions'],
  reaction: ['reactions'],
  send_reaction: ['reactions'],
  edit_message: ['progress_live_edit'],
  message_edit: ['progress_live_edit'],
  progress_live_edit: ['progress_live_edit'],
  voice_reply: ['voice_reply'],
  request_voice_input: ['voice_reply'],
  speech_to_text: ['voice_reply'],
  voice_mode: ['voice_reply'],
  zavorth_voice_mode: ['voice_reply'],
  url_button: ['url_button'],
  inline_buttons: ['inline_buttons'],
  interactive_buttons: ['inline_buttons'],
  button_click: ['inline_buttons'],
};

export function getToolAffordanceRequirements(toolName: string): readonly SurfaceAffordanceId[] {
  const norm = normalizeToolName(toolName);
  return DEFAULT_TOOL_AFFORDANCE_REQUIREMENTS[norm] || [];
}

export interface CapabilityFilteredToolsResult<T extends { id?: string; name?: string }> {
  readonly visibleTools: T[];
  readonly removedTools: {
    readonly tool: T;
    readonly missingAffordances: readonly SurfaceAffordanceId[];
    readonly reason: string;
  }[];
  readonly notices: string[];
}

export function filterToolsByCapabilityContext<T extends { id?: string; name?: string }>(
  tools: readonly T[],
  capabilityContext: SurfaceCapabilityContext | null | undefined,
  options: {
    isTurnActive?: boolean;
    previousTools?: readonly T[];
  } = {},
): CapabilityFilteredToolsResult<T> {
  if (!capabilityContext) {
    return {
      visibleTools: [...tools],
      removedTools: [],
      notices: [],
    };
  }

  const visibleTools: T[] = [];
  const removedTools: {
    tool: T;
    missingAffordances: readonly SurfaceAffordanceId[];
    reason: string;
  }[] = [];
  const notices: string[] = [];

  const affordanceMap: Partial<Record<SurfaceAffordanceId, boolean>> = {
    inline_buttons: capabilityContext.supportsInlineButtons,
    button_rows: capabilityContext.supportsInlineButtons,
    slash_commands: capabilityContext.supportsSlashCommands,
    text: capabilityContext.supportsFreeText,
    reactions: capabilityContext.supportsReactions,
    progress_live_edit: capabilityContext.supportsProgressLiveEdit,
    voice_reply: capabilityContext.supportsVoiceReply,
    url_button: capabilityContext.supportsUrlButton,
    select_menu: Boolean(capabilityContext.supportsSelectMenu),
  };

  for (const tool of tools) {
    const toolName = tool.name || tool.id || '';
    const requirements = getToolAffordanceRequirements(toolName);
    const missing = requirements.filter((affordance) => !affordanceMap[affordance]);

    if (missing.length > 0) {
      const reason = `${missing.map((a) => a.replaceAll('_', ' ')).join(', ')} unavailable in this ${capabilityContext.chatId ? 'chat' : 'channel'} (evidence: ${capabilityContext.evidenceSource}); use buttons or text fallback.`;
      removedTools.push({
        tool,
        missingAffordances: missing,
        reason,
      });
      if (!notices.includes(reason)) {
        notices.push(reason);
      }
    } else {
      visibleTools.push(tool);
    }
  }

  // Ensure deterministic, stable ordering for KV/prefix cache preservation
  visibleTools.sort((a, b) => {
    const nameA = (a.name || a.id || '').toLowerCase();
    const nameB = (b.name || b.id || '').toLowerCase();
    return nameA.localeCompare(nameB);
  });

  // C1.3: Prompt cache preservation - defer capability changes mid-turn, but
  // only when the fresh set actually differs from the previous one: emitting
  // a "deferred" notice on every mid-turn build would itself churn the cache
  // the deferral is meant to protect.
  if (options.isTurnActive && options.previousTools && options.previousTools.length > 0) {
    const toolKey = (tool: T): string => (tool.name || tool.id || '').toLowerCase();
    const freshIds = new Set(visibleTools.map(toolKey));
    const previousIds = new Set(options.previousTools.map(toolKey));
    const identical = freshIds.size === previousIds.size
      && [...previousIds].every((id) => freshIds.has(id));
    if (!identical) {
      const timingDecision = PromptCachePreservationPolicy.evaluateUpdateTiming(true);
      if (timingDecision.deferred) {
        return {
          visibleTools: [...options.previousTools],
          removedTools: [],
          notices: [`Deferred toolset update to next turn: ${timingDecision.reason}`],
        };
      }
    }
  }

  return {
    visibleTools,
    removedTools,
    notices,
  };
}

/**
 * bulk marketplace/install tools — not always-exposed on daily-ops hot path.
 * Reach via capability-miss (`plugin_suggest`) or full profile / explicit approve.
 * Env ZAVORTH_TOOL_EXPOSURE_INCLUDE_MARKETPLACE=1 re-includes them in preferred set.
 */
export const HOT_PATH_DEFERRED_BULK_TOOLS = new Set(['zavorth_skill_marketplace', 'zavorth_mcp_marketplace']);

/** Baseline always-safe set used by the default "safe" profile (legacy hard-coded 12). */
export const SAFE_ALWAYS_EXPOSE_TOOLS = new Set([
  'read_file',
  'list_directory',
  'workspace.read',
  'workspace.list',
  'get_datetime',
  'zavorth_action',
  'session_search',
  'zavorth_session_search',
  'sessions.search',
  'zavorth_tool_catalog',
  'zavorth_tool_plan',
  // Mid-turn semantic capability activation (registered runtime meta-tool)
  'activate_capabilities',
  // Tier-0 Intrinsic Meta-Tools (Always-Available for semantic agentic routing)
  'system_introspect',
  'system_config',
  'self_modification',
  'selfmod_preview',
  'selfmod_apply',
]);

/**
 * Daily-ops preferred + always-include names when present in definitions.
 * Synthetic catalog/planner tools stay included via SAFE_ALWAYS_EXPOSE_TOOLS.
 */
/**
 * Daily-ops preferred + always-include names when present in definitions.
 * skill install mesh + worker mesh surfaces are first-class for operators.
 */
export const DAILY_OPS_PREFERRED_TOOLS = new Set([
  'read_file',
  'list_directory',
  'workspace.read',
  'workspace.list',
  'get_datetime',
  // Tier-0 Intrinsic Meta-Tools (Always-Available)
  'system_introspect',
  'system_config',
  'self_modification',
  'selfmod_preview',
  'selfmod_apply',
  'zavorth_action',
  'plugin_recommend',
  'plugin_suggest',
  // Worker mesh (lean) — marketplace deferred to miss/suggest unless INCLUDE_MARKETPLACE
  'agent_manager',
  'zavorth_delegate',
  'search_query',
  'search_status',
  'web_search',
  'doctor_run',
  'doctor_env',
  'security_scan',
  'secrets_scan',
  'secrets_scan_path',
  'github_status',
  'github_pr_list',
  'github_issue_list',
  'pr_ship_status',
  'pr_ship_diff',
  'pr_ship_checklist',
  'pr_ship_draft',
  'ci_status',
  'ci_latest',
  'ci_failed',
  'task_status',
  'task_list',
  'task_add',
  'task_move',
  'task_complete',
  'memory_get',
  'memory_search',
  'memory_write',
  'recall_search',
  'recall_recent',
  'cost_summary',
  'session_search',
  'zavorth_session_search',
  'sessions.search',
]);

function includeMarketplaceOnHotPath(): boolean {
  return yamlFirst(
    loadSkillsYaml().toolExposureIncludeMarketplace ?? null,
    process.env.ZAVORTH_TOOL_EXPOSURE_INCLUDE_MARKETPLACE,
    'ZAVORTH_TOOL_EXPOSURE_INCLUDE_MARKETPLACE',
    'skills.toolExposureIncludeMarketplace',
    (raw) => {
      const normalized = raw.trim().toLowerCase();
      return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
    },
    false,
  );
}

/** True when tool is deferred from lean daily-ops always-expose. */
export function isHotPathDeferredBulkTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (!HOT_PATH_DEFERRED_BULK_TOOLS.has(name)) return false;
  if (includeMarketplaceOnHotPath()) return false;
  return true;
}

/** Product surface tools that daily-ops/full must prefer when registered. */
export const MESH_PRODUCT_SURFACE_TOOLS = [
  'zavorth_skill_marketplace',
  'agent_manager',
  'zavorth_delegate',
  'plugin_suggest',
  'plugin_recommend',
  'zavorth_action',
] as const;

const SAFE_PLUGIN_OBSERVATION_TOKENS = [
  'status',
  'list',
  'search',
  'get',
  'scan',
  'doctor',
  'recommend',
  'suggest',
] as const;

const DESTRUCTIVE_EXACT = new Set([
  'rm',
  'remove',
  'delete',
  'unlink',
  'bash',
  'bash_unsafe',
  'shell.exec',
  'shell_exec',
  'remote_shell',
  'send_mail',
  'send_email',
  'mail.send',
  'forge.apply',
  'forge_apply',
  'plugin.forge.apply',
  'pr_ship_create',
]);

const WRITE_LIKE_EXACT = new Set(['memory_write', 'memory.write']);

function normalizeToolName(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function readProfileCandidate(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().replaceAll('_', '-');
}

function profileFromRaw(raw: string): ToolExposureProfileName | null {
  const normalized = raw.trim().toLowerCase().replaceAll('_', '-');
  if (!normalized) return null;
  if (normalized === 'safe' || normalized === 'default' || normalized === 'safe-12') return 'safe';
  if (normalized === 'daily-ops' || normalized === 'dailyops' || normalized === 'daily') return 'daily-ops';
  if (normalized === 'full' || normalized === 'all' || normalized === 'wide') return 'full';
  return null;
}

function metadataProfile(metadata?: Record<string, unknown> | null): string {
  if (!metadata || typeof metadata !== 'object') return '';
  return readProfileCandidate(
    metadata.toolExposureProfile ??       metadata.exposureProfile ??       metadata.tool_exposure_profile ??       metadata.exposure_profile,
  );
}

/**
 * Resolve exposure profile name from request/run metadata and env.
 * Precedence: request metadata > run metadata > env > safe.
 */
export function resolveExposureProfileName(input?: {
  envValue?: string | null;
  requestMetadata?: Record<string, unknown> | null;
  runMetadata?: Record<string, unknown> | null;
  /** Convenience bag used by some call sites (merged after request/run). */
  metadata?: Record<string, unknown> | null;
}): ToolExposureProfileName {
  const candidates = [
    metadataProfile(input?.requestMetadata),
    metadataProfile(input?.runMetadata),
    metadataProfile(input?.metadata),
    readProfileCandidate(input?.envValue),
  ];
  for (const candidate of candidates) {
    const resolved = profileFromRaw(candidate);
    if (resolved) return resolved;
  }
  return 'safe';
}

/** Convenience resolver used by AgentRunNativeToolLoopService. */
export function resolveExposureProfile(input: {
  run?: { metadata?: Record<string, unknown> | null } | null;
  request?: { metadata?: Record<string, unknown> | null } | null;
  envValue?: string | null;
}): ToolExposureProfileName {
  return resolveExposureProfileName({
    requestMetadata: input.request?.metadata ?? null,
    runMetadata: input.run?.metadata ?? null,
    envValue:
      input.envValue ??       (typeof process !== 'undefined' ? process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE : undefined) ??       null,
  });
}

export function resolveMaxExposedTools(profile: ToolExposureProfileName): number {
  if (profile === 'full') return FULL_MAX_EXPOSED_TOOLS;
  if (profile === 'daily-ops') return DAILY_OPS_MAX_EXPOSED_TOOLS;
  return SAFE_MAX_EXPOSED_TOOLS;
}

function splitByDelimiters(value: string, delimiters: readonly string[]): string[] {
  let parts: string[] = [value];
  for (const delim of delimiters) {
    parts = parts.flatMap((part) => part.split(delim));
  }
  return parts.filter((part) => part.length > 0);
}

export function isSafePluginObservationTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (!name.startsWith('plugin.')) return false;
  const rest = name.slice('plugin.'.length);
  if (!rest) return false;
  // Observation-style verbs in any segment (plugin.foo.status, plugin.search, …).
  const segments = splitByDelimiters(rest, ['.', '_', ':', '-']);
  return segments.some((segment) => (SAFE_PLUGIN_OBSERVATION_TOKENS as readonly string[]).includes(segment));
}

export function isDailyOpsPreferredTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (isHotPathDeferredBulkTool(name)) return false;
  if (includeMarketplaceOnHotPath() && HOT_PATH_DEFERRED_BULK_TOOLS.has(name)) return true;
  if (DAILY_OPS_PREFERRED_TOOLS.has(name)) return true;
  if (SAFE_ALWAYS_EXPOSE_TOOLS.has(name)) return true;
  if (isSafePluginObservationTool(name)) return true;
  // Dotted aliases for underscore preferred names (memory.get ↔ memory_get).
  const underscored = name.replaceAll('.', '_');
  const dotted = name.replaceAll('_', '.');
  if (isHotPathDeferredBulkTool(underscored) || isHotPathDeferredBulkTool(dotted)) return false;
  return DAILY_OPS_PREFERRED_TOOLS.has(underscored) || DAILY_OPS_PREFERRED_TOOLS.has(dotted);
}

/**
 * Whether the tool should be force-included when present in definitions
 * for the given profile (subject to destructive / policy gates in the caller).
 */
export function isProfileAlwaysExpose(profile: ToolExposureProfileName, toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (!name) return false;
  if (SAFE_ALWAYS_EXPOSE_TOOLS.has(name)) return true;
  if (profile === 'safe') return false;
  // full profile may still prefer deferred bulk tools when registered
  if (profile === 'full' && HOT_PATH_DEFERRED_BULK_TOOLS.has(name)) return true;
  // daily-ops + full share the expanded daily-ops always-include set (minus hot-path deferred)
  if (isDailyOpsPreferredTool(name)) return true;
  return false;
}

/**
 * Destructive tools that must not be auto-exposed unless the approved set contains them.
 */
export function isDestructiveExposureTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (!name) return false;
  if (DESTRUCTIVE_EXACT.has(name)) return true;
  if (name.includes('forge.apply') || name.endsWith('.forge.apply')) return true;
  if (name.includes('pr_ship_create') || name.endsWith('pr.ship.create')) return true;

  const tokens = splitByDelimiters(name, ['.', '_', '-']);
  const tokenSet = new Set(tokens);

  // File / resource deletion
  if (tokenSet.has('rm') || tokenSet.has('unlink')) return true;

  // Outbound email / communication
  if (
    (tokenSet.has('send') && (tokenSet.has('mail') || tokenSet.has('email'))) ||
    name.includes('sendmail') ||
    name.includes('sendemail') ||
    name === 'mail.send' ||
    name === 'mail_send'
  ) {
    return true;
  }

  // Dangerous / unrestricted shell execution
  if (
    (tokenSet.has('bash') && tokenSet.has('unsafe')) ||
    (tokenSet.has('shell') && (tokenSet.has('exec') || tokenSet.has('remote') || tokenSet.has('unrestricted'))) ||
    name.includes('bash_unsafe') ||
    name.includes('remote_shell')
  ) {
    return true;
  }

  return false;
}

export function isWriteLikeExposureTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (WRITE_LIKE_EXACT.has(name)) return true;
  return name === 'memory_write' || name === 'memory.write';
}

/**
 * Full-profile gate using optional security definition fields.
 * Allows safe + review tools that do not require confirmation; never auto-exposes
 * dangerous/forbidden or confirmation-required tools.
 */
export function isFullProfileSecurityExposable(input: {
  toolName: string;
  defaultRisk?: string | null;
  requiresConfirmation?: boolean | null;
}): boolean {
  const name = normalizeToolName(input.toolName);
  if (!name || isDestructiveExposureTool(name)) return false;
  if (input.requiresConfirmation === true) return false;
  const risk = String(input.defaultRisk || '')
    .trim()
    .toLowerCase();
  if (!risk) {
    // No security definition: do not force-include in full always-path
    // (caller may still expose via approved / safe observation paths).
    return false;
  }
  if (risk === 'forbidden' || risk === 'dangerous' || risk === 'danger') return false;
  return risk === 'safe' || risk === 'review';
}

export function rankingBoostForProfile(profile: ToolExposureProfileName, toolName: string): number {
  if (profile === 'safe') return 0;
  if (isDailyOpsPreferredTool(toolName)) return 25;
  return 0;
}
