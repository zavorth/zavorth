/**
 * Tier-0 intrinsic meta-tools — the agent's own governance surface.
 *
 * These nine tools are always exposed to every run: they are how the agent
 * inspects and governs itself (system_introspect, system_config,
 * ui_extension, subagent_spawn, selfmod, knowledge_recall, remember_fact,
 * conversation_recall, update_steps). They are NOT request-scoped
 * capabilities.
 *
 * Governance surfaces that scan the whole tool exposure (capability
 * negotiation, tool rehearsal, ask-before-assumption) must not read them as
 * "the user asked for a risky/mutating capability", otherwise every plain
 * conversation inherits the heaviest tool of the set and opens a governance
 * round it never needed.
 *
 * Their heavier governance is unchanged and lives in the dedicated flows:
 * selfmod is preview-first, config changes go through proposals.
 *
 * Single source of truth for the id list.
 */
export const TIER_0_INTRINSIC_META_TOOLS: readonly string[] = [
  'system_introspect',
  'system_config',
  'ui_extension',
  'zavorth_show_widget',
  'subagent_spawn',
  'selfmod',
  'knowledge_recall',
  'remember_fact',
  'conversation_recall',
  'update_steps',
  'capability_search',
  'capability_describe',
  'capability_invoke',
] as const;

/** Lowercased id set for O(1) lookups. */
export const INTRINSIC_META_TOOL_IDS: ReadonlySet<string> = new Set(
  TIER_0_INTRINSIC_META_TOOLS.map((id) => id.toLowerCase()),
);

/** True when the id belongs to the always-on intrinsic governance surface. */
export function isIntrinsicMetaTool(toolId: string): boolean {
  return INTRINSIC_META_TOOL_IDS.has(String(toolId || '').trim().toLowerCase());
}
