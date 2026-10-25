/** The shared native specs, re-exported so surfaces import from one place. */
export { CORE_BUILD_SPEC, CORE_ORCHESTRATOR_SPEC, CORE_PLAN_SPEC } from "@zavorth/shared/modes/index"

import { CORE_BUILD_SPEC, CORE_ORCHESTRATOR_SPEC, CORE_PLAN_SPEC, type ModeSpec } from "@zavorth/shared/modes/index"

/**
 * The CLI's native agents are views over the shared mode domain — one source
 * of truth, no restated invariants. The hard permission rules DERIVE from the
 * shared ModeSpec (capabilities + tool denials): a channel the spec does not
 * grant becomes a non-relaxable deny; the plan-file carve-out derives from
 * the `write_plan_file` capability.
 *
 * Compose derives from core/orchestrator: orchestrators delegate execution
 * (direct shell is denied non-relaxably) and write only plan/workflow
 * artifacts. Compose skills that need execution dispatch build subagents —
 * the same contract the backend orchestrator enforces.
 */

/** CLI permission channels the mode domain can gate, pattern → action. */
export type HardPermissionInfo = {
  bash?: Record<string, "allow" | "deny" | "ask">
  edit?: Record<string, "allow" | "deny" | "ask">
  change_directory?: Record<string, "allow" | "deny" | "ask">
  workflow?: Record<string, "allow" | "deny" | "ask">
}

/** Shared native specs the CLI agents mirror, by agent name. */
export const NATIVE_AGENT_SPECS = {
  plan: CORE_PLAN_SPEC,
  build: CORE_BUILD_SPEC,
  compose: CORE_ORCHESTRATOR_SPEC,
} as const

/**
 * Derive the CLI's hard (non-relaxable) permission rules from a shared
 * ModeSpec. `planFilePatterns` are the caller's runtime plan-file paths —
 * granted only when the spec carries the `write_plan_file` capability.
 */
export function deriveHardPermission(
  spec: ModeSpec,
  planFilePatterns: readonly string[] = [],
): HardPermissionInfo {
  const allowed = new Set(spec.capabilities.allow)
  // tools is optional in some schema shapes — absent means no tool-level
  // denies (fail-open only for tool VISIBILITY; capability gating above
  // still applies).
  const deniedTools = new Set(spec.tools?.deny ?? [])
  const result: HardPermissionInfo = {}

  // Shell: granted only by the execute_commands capability.
  if (!allowed.has("execute_commands")) {
    result.bash = { "*": "deny" }
  }

  // Edit: granted only by write_files; the plan-file carve-out derives from
  // write_plan_file so plan mode can still write its own plan file.
  if (!allowed.has("write_files")) {
    result.edit = allowed.has("write_plan_file")
      ? Object.fromEntries([
          ["*", "deny" as const],
          ...planFilePatterns.map((pattern) => [pattern, "allow" as const]),
        ])
      : { "*": "deny" }
  }

  if (deniedTools.has("change_directory")) {
    result.change_directory = { "*": "deny" }
  }
  if (deniedTools.has("workflow")) {
    result.workflow = { "*": "deny" }
  }

  return result
}
