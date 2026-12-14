import { z } from 'zod';

/**
 * Canonical declarative metadata contract for agent tools (Fase 3).
 *
 * Tools describe themselves: what functional domain they belong to, the
 * minimum session trust they require, semantic capability tags, and whether
 * they are always exposed or pulled on demand. Selectors cross these
 * declarations with the run's semantic intent and mandate — literal tool
 * names are forbidden in routing rules.
 */
export const TOOL_TRUST_LEVELS = ['read_only', 'workspace_write', 'system_admin'] as const;
export type ToolTrustLevel = (typeof TOOL_TRUST_LEVELS)[number];

export const TOOL_EXPOSURE_MODES = ['always', 'on-demand'] as const;
export type ToolExposureMode = (typeof TOOL_EXPOSURE_MODES)[number];

export const TOOL_EFFECT_CLASSES = [
  'ephemeral_ui_state',
  'observation',
  'workspace_mutation',
  'external_egress',
  'shell_exec',
  'secret_access',
  'selfmod',
] as const;
export type ToolEffectClass = (typeof TOOL_EFFECT_CLASSES)[number];

export const EPHEMERAL_UI_STATE_TOOLS: ReadonlySet<string> = new Set([
  'update_steps',
  'capability_search',
  'capability_describe',
  'zavorth_show_widget',
]);

export function isEphemeralUiStateTool(toolName: string): boolean {
  return EPHEMERAL_UI_STATE_TOOLS.has(toolName.trim().toLowerCase());
}

const TAG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const toolDeclarativeMetadataSchema = z
  .object({
    category: z.string().min(1).regex(TAG_PATTERN),
    requiredTrustLevel: z.enum(TOOL_TRUST_LEVELS),
    tags: z.array(z.string().min(1).regex(TAG_PATTERN)).min(1),
    exposure: z.enum(TOOL_EXPOSURE_MODES),
    effectClass: z.enum(TOOL_EFFECT_CLASSES).optional(),
  })
  .strict();

export type ToolDeclarativeMetadata = z.infer<typeof toolDeclarativeMetadataSchema>;

/** Key under which declarative metadata rides the existing tool metadata channel. */
export const TOOL_DECLARATIVE_METADATA_KEY = 'declarative';

/**
 * Legacy default for tools that have not declared metadata yet: selectable
 * everywhere (matches pre-F3 behavior) via the semantic ranker, never
 * always-exposed. Migration to explicit declarations is tracked in the
 * ecosystem unification backlog.
 */
export const UNDECLARED_TOOL_METADATA: Readonly<ToolDeclarativeMetadata> = Object.freeze({
  category: 'uncategorized',
  requiredTrustLevel: 'read_only',
  tags: ['uncategorized'],
  exposure: 'on-demand',
});

const TRUST_LEVEL_ORDER: Readonly<Record<ToolTrustLevel, number>> = Object.freeze({
  read_only: 0,
  workspace_write: 1,
  system_admin: 2,
});

/** True when the session trust level satisfies the tool requirement (fail-closed on ties is impossible: equal passes). */
export function meetsTrustLevel(sessionTrustLevel: ToolTrustLevel, requiredTrustLevel: ToolTrustLevel): boolean {
  return TRUST_LEVEL_ORDER[sessionTrustLevel] >= TRUST_LEVEL_ORDER[requiredTrustLevel];
}

export function isToolDeclarativeMetadata(value: unknown): value is ToolDeclarativeMetadata {
  return toolDeclarativeMetadataSchema.safeParse(value).success;
}

/**
 * Resolves the declarative metadata carried under
 * `metadata[TOOL_DECLARATIVE_METADATA_KEY]`. Only OWN properties are read —
 * a prototype-injected `declarative` is ignored (fail-closed against
 * inheritance attacks). Returns null when the tool did not declare valid
 * metadata — callers then fall back to UNDECLARED_TOOL_METADATA.
 */
export function resolveToolDeclarativeMetadata(metadata: unknown): ToolDeclarativeMetadata | null {
  if (!metadata || typeof metadata !== 'object' || !Object.prototype.hasOwnProperty.call(metadata, TOOL_DECLARATIVE_METADATA_KEY)) {
    return null;
  }
  const candidate = (metadata as Record<string, unknown>)[TOOL_DECLARATIVE_METADATA_KEY];
  return isToolDeclarativeMetadata(candidate) ? candidate : null;
}
