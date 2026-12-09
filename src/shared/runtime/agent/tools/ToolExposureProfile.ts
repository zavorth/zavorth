/**
 * Pure helpers for native tool-loop exposure profiles (safe / daily-ops / full).
 * Keeps MAX caps, declarative always-expose semantics, and profile name
 * resolution unit-testable.
 *
 * Fase 3: exposure membership is DECLARATIVE. A tool is always-exposed when
 * its `ToolDeclarativeMetadata` declares `exposure: 'always'` — there are no
 * literal tool-name lists in selection/exposure/routing rules. Bulk
 * marketplace surfaces are deferred from the lean hot path when they declare
 * the `marketplace` capability tag/category, and channel affordance
 * requirements are derived from declared tags instead of tool names.
 *
 * Tools without a valid declaration fall back to UNDECLARED_TOOL_METADATA
 * (on-demand, read_only, tags ['uncategorized']): they are never
 * always-exposed, match no capability directive, and remain selectable via
 * the semantic ranker — parity with pre-F3 behavior.
 */

import type { SurfaceAffordanceId } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { loadSkillsYaml } from '../../../../shared/config/skillsGate.js';
import { yamlFirst } from '../../../../shared/config/yamlPrecedence.js';
import type { SurfaceCapabilityContext } from '../../../../domain/channels/application/capabilities/SurfaceCapabilityGate.js';
import { PromptCachePreservationPolicy } from '../../../../domain/governance/domain/actors/policies/PromptCachePreservationPolicy.js';
import type { ToolDeclarativeMetadata } from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import {
  resolveToolDeclarativeMetadata,
  UNDECLARED_TOOL_METADATA,
} from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import { isPrismUiEnabled } from '../../../../domain/surface/application/services/SurfacePreferencesStore.js';

export type ToolExposureProfileName = 'safe' | 'daily-ops' | 'full';

export const SAFE_MAX_EXPOSED_TOOLS = 12;
/** leaner daily-ops hot path (was 24). */
export const DAILY_OPS_MAX_EXPOSED_TOOLS = 18;
export const FULL_MAX_EXPOSED_TOOLS = 40;

/**
 * A tool as seen by exposure rules: its identity plus the metadata channel
 * that carries the declarative self-description
 * (`metadata[TOOL_DECLARATIVE_METADATA_KEY]`).
 */
export interface ToolExposureSubject {
  readonly name: string;
  readonly metadata?: unknown;
}

/** Declarative metadata of a subject, or the legacy undeclared fallback. */
export function effectiveToolDeclarativeMetadata(subject: ToolExposureSubject): ToolDeclarativeMetadata {
  return resolveToolDeclarativeMetadata(subject.metadata) ?? UNDECLARED_TOOL_METADATA;
}

/**
 * Channel affordance requirements derived from DECLARED capability tags.
 * A tool declaring any tag mapped here requires the corresponding channel
 * affordance to be exposed (e.g. tags ['reaction'] require a channel that
 * supports reactions). Replaces the legacy name→affordance map.
 */
const TOOL_TAG_AFFORDANCE_REQUIREMENTS: Readonly<Partial<Record<SurfaceAffordanceId, readonly string[]>>> = Object.freeze({
  reactions: Object.freeze(['reaction', 'reactions', 'react', 'emoji']),
  progress_live_edit: Object.freeze(['live-edit', 'message-edit', 'progress-edit']),
  voice_reply: Object.freeze(['voice', 'voice-reply', 'tts', 'stt', 'speech']),
  url_button: Object.freeze(['url-button', 'link-button']),
  inline_buttons: Object.freeze(['inline-button', 'buttons', 'interactive', 'button']),
});

export function getToolAffordanceRequirements(subject: ToolExposureSubject): readonly SurfaceAffordanceId[] {
  const declared = resolveToolDeclarativeMetadata(subject.metadata);
  if (!declared) return [];
  const declaredTags = new Set(declared.tags);
  const requirements: SurfaceAffordanceId[] = [];
  for (const [affordance, tags] of Object.entries(TOOL_TAG_AFFORDANCE_REQUIREMENTS) as Array<
    [SurfaceAffordanceId, readonly string[]]
  >) {
    if (tags.some((tag) => declaredTags.has(tag))) {
      requirements.push(affordance);
    }
  }
  return requirements;
}

export interface CapabilityFilteredToolsResult<T extends { id?: string; name?: string; metadata?: unknown }> {
  readonly visibleTools: T[];
  readonly removedTools: {
    readonly tool: T;
    readonly missingAffordances: readonly SurfaceAffordanceId[];
    readonly reason: string;
  }[];
  readonly notices: string[];
}

export function filterToolsByCapabilityContext<T extends { id?: string; name?: string; metadata?: unknown }>(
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

  const prismEnabled = capabilityContext.supportsInteractive !== false && isPrismUiEnabled();

  for (const tool of tools) {
    const subject: ToolExposureSubject = {
      name: tool.name || tool.id || '',
      metadata: tool.metadata,
    };
    const declaredMeta = resolveToolDeclarativeMetadata(tool.metadata);
    const hasPrismTag = declaredMeta
      ? declaredMeta.tags.includes('prism') || declaredMeta.tags.includes('widget')
      : false;
    if (!prismEnabled && hasPrismTag) {
      removedTools.push({
        tool,
        missingAffordances: capabilityContext.supportsInteractive === false ? ['interactive'] : [],
        reason: 'PrismUI interactive widgets disabled by user surface preference.',
      });
      continue;
    }
    const requirements = getToolAffordanceRequirements(subject);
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

/** Capability tag/category that marks bulk marketplace/install surfaces. */
const HOT_PATH_DEFERRED_TAG = 'marketplace';
const HOT_PATH_DEFERRED_CATEGORY = 'marketplace';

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

/**
 * True when the tool declares itself a bulk marketplace/install surface, so
 * the lean daily-ops hot path defers it (reach via capability-miss suggest or
 * the full profile) unless env/YAML re-includes it.
 */
export function isHotPathDeferredBulkTool(subject: ToolExposureSubject): boolean {
  const declared = resolveToolDeclarativeMetadata(subject.metadata);
  if (!declared) return false;
  return declared.tags.includes(HOT_PATH_DEFERRED_TAG) || declared.category === HOT_PATH_DEFERRED_CATEGORY;
}

/**
 * True when the tool DECLARES itself always exposed
 * (`exposure: 'always'` in its declarative metadata). No name lists.
 */
export function isAlwaysExposedTool(subject: ToolExposureSubject): boolean {
  const declared = resolveToolDeclarativeMetadata(subject.metadata);
  return declared?.exposure === 'always';
}

/**
 * Whether the tool should be force-included when present in definitions
 * for the given profile (subject to destructive / policy gates in the caller).
 *
 * Declarative semantics:
 * - `exposure: 'always'` tools are force-included in every profile;
 * - bulk marketplace surfaces (declared `marketplace` tag/category) are
 *   deferred on daily-ops (unless re-included via env/YAML config) and
 *   force-included on full;
 * - everything else — including undeclared legacy tools — is never
 *   force-included and stays reachable via ranking/approval.
 */
export function isProfileAlwaysExpose(profile: ToolExposureProfileName, subject: ToolExposureSubject): boolean {
  if (isAlwaysExposedTool(subject)) return true;
  if (profile === 'safe') return false;
  if (profile === 'full') {
    // full profile may still prefer deferred bulk tools when registered
    return isHotPathDeferredBulkTool(subject);
  }
  // daily-ops keeps the hot path lean: declared bulk surfaces stay deferred
  // unless config re-includes them.
  if (isHotPathDeferredBulkTool(subject)) {
    return includeMarketplaceOnHotPath();
  }
  return false;
}

function splitByDelimiters(value: string, delimiters: readonly string[]): string[] {
  let parts: string[] = [value];
  for (const delim of delimiters) {
    parts = parts.flatMap((part) => part.split(delim));
  }
  return parts.filter((part) => part.length > 0);
}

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
    metadata.toolExposureProfile ?? metadata.exposureProfile ?? metadata.tool_exposure_profile ?? metadata.exposure_profile,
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
      input.envValue ?? (typeof process !== 'undefined' ? process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE : undefined) ?? null,
  });
}

export function resolveMaxExposedTools(profile: ToolExposureProfileName): number {
  if (profile === 'full') return FULL_MAX_EXPOSED_TOOLS;
  if (profile === 'daily-ops') return DAILY_OPS_MAX_EXPOSED_TOOLS;
  return SAFE_MAX_EXPOSED_TOOLS;
}

/**
 * SAFETY FALLBACK (documented, non-routing): observation-verb vocabulary for
 * arbitrary `plugin.*` namespaces that carry no declarative metadata. This is
 * a capability-verb pattern, not a tool-name list, and it only ever widens
 * safe observation — declared tools are governed by their metadata instead.
 */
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

export function isSafePluginObservationTool(toolName: string): boolean {
  const name = normalizeToolName(toolName);
  if (!name.startsWith('plugin.')) return false;
  const rest = name.slice('plugin.'.length);
  if (!rest) return false;
  // Observation-style verbs in any segment (plugin.foo.status, plugin.search, …).
  const segments = splitByDelimiters(rest, ['.', '_', ':', '-']);
  return segments.some((segment) => (SAFE_PLUGIN_OBSERVATION_TOKENS as readonly string[]).includes(segment));
}

/**
 * SAFETY FALLBACK (documented, non-routing): destructive-capability pattern
 * vocabulary for tools that carry no declarative metadata. This never routes
 * or boosts — it fail-closes auto-exposure of undeclared destructive surfaces
 * behind explicit approval. Declared tools are gated by their
 * `requiredTrustLevel` (trust gating) instead of by name.
 */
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

/** SAFETY FALLBACK (documented, non-routing): undeclared write-like surfaces. */
const WRITE_LIKE_EXACT = new Set(['memory_write', 'memory.write']);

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
  return WRITE_LIKE_EXACT.has(name);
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

/**
 * Declarative replacement of the nominal DAILY_OPS preferred-boost: on the
 * daily-ops/full profiles, tools that DECLARE themselves always-exposed get
 * the operational-surface boost, and every declared tag that intersects the
 * run's intent capability tags adds a semantic satisfaction boost. Safe
 * profile: no boost. No tool names involved.
 */
export const DECLARED_ALWAYS_EXPOSURE_BOOST = 25;
export const INTENT_TAG_SATISFACTION_BOOST = 8;

export function rankingBoostForProfile(
  profile: ToolExposureProfileName,
  subject: ToolExposureSubject,
  intentCapabilityTags: readonly string[] = [],
): number {
  if (profile === 'safe') return 0;
  const declared = resolveToolDeclarativeMetadata(subject.metadata);
  if (!declared) return 0;
  let boost = declared.exposure === 'always' ? DECLARED_ALWAYS_EXPOSURE_BOOST : 0;
  if (intentCapabilityTags.length > 0) {
    const intent = new Set(intentCapabilityTags);
    boost += INTENT_TAG_SATISFACTION_BOOST * declared.tags.filter((tag) => intent.has(tag)).length;
  }
  return boost;
}

export const DEFAULT_TOOL_SCHEMA_BUDGET_BYTES = 8192;

export interface ToolSchemaBudgetResult<T> {
  readonly exposed: readonly T[];
  readonly deferred: readonly T[];
  readonly usedBytes: number;
  readonly maxBytes: number;
}

/**
 * Enforces a byte budget over exposed tool schemas while prioritizing pinned
 * tools; overflow tools defer cleanly to progressive `tool_search`/`tool_describe`.
 */
export function enforceToolSchemaBudget<T extends { readonly name: string }>(
  tools: readonly T[],
  options?: {
    readonly maxBytes?: number;
    readonly pinnedNames?: readonly string[];
    readonly measureBytes?: (tool: T) => number;
  },
): ToolSchemaBudgetResult<T> {
  const maxBytes = Math.max(512, options?.maxBytes ?? DEFAULT_TOOL_SCHEMA_BUDGET_BYTES);
  const pinnedSet = new Set((options?.pinnedNames ?? []).map((n) => normalizeToolName(n)));
  const measure = options?.measureBytes ?? ((tool: T) => Buffer.byteLength(JSON.stringify(tool), 'utf8'));

  const pinned: T[] = [];
  const rest: T[] = [];
  for (const tool of tools) {
    if (pinnedSet.has(normalizeToolName(tool.name))) {
      pinned.push(tool);
    } else {
      rest.push(tool);
    }
  }

  const exposed: T[] = [];
  const deferred: T[] = [];
  let usedBytes = 0;

  for (const tool of [...pinned, ...rest]) {
    const size = Math.max(1, measure(tool));
    const isPinned = pinnedSet.has(normalizeToolName(tool.name));
    if (usedBytes + size <= maxBytes || (isPinned && exposed.length === 0)) {
      exposed.push(tool);
      usedBytes += size;
    } else {
      deferred.push(tool);
    }
  }

  return { exposed, deferred, usedBytes, maxBytes };
}
