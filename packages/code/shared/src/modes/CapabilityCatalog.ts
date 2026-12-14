/**
 * CapabilityCatalog — the stable, tool-agnostic capability language (PLAN §8.7).
 *
 * Modes declare WHAT they may do (`capabilities`); this catalog declares which
 * concrete tools implement each capability. When the toolset changes, modes
 * keep working — the mapping is the only thing that moves. An unknown
 * capability id fails loudly (CAPABILITY_MISSING): a typoed capability must
 * never silently grant nothing.
 */
import { ModeErrorCode, ModeSpecError } from './ModeSpec.js';

export const CAPABILITY_TOOLS: Readonly<Record<string, readonly string[]>> = {
  read_files: ['read'],
  search_files: ['grep', 'glob'],
  analyze_code: ['lsp', 'read'],
  read_git_history: ['bash'],
  write_files: ['write', 'edit', 'multiedit', 'apply_patch', 'notebook_edit'],
  write_plan_file: ['write'],
  execute_commands: ['bash'],
  run_tests: ['bash'],
  delegate: ['task', 'actor'],
  manage_tasks: ['task'],
  read_state: ['read'],
  // Tier-gated, not tool-mapped: the ExecutionGateway enforces these.
  network: [],
  network_read: [],
  network_egress: [],
  delete: [],
};

export function isKnownCapability(capability: string): boolean {
  return Object.prototype.hasOwnProperty.call(CAPABILITY_TOOLS, capability);
}

export function assertKnownCapability(capability: string): void {
  if (!isKnownCapability(capability)) {
    throw new ModeSpecError(
      ModeErrorCode.CapabilityMissing,
      `capability "${capability}" is not in the catalog — modes may only declare known capabilities`,
    );
  }
}

/** Tools implementing a capability. Unknown capabilities throw. */
export function toolsForCapability(capability: string): readonly string[] {
  assertKnownCapability(capability);
  return CAPABILITY_TOOLS[capability];
}

/** Union of tools for a capability set (order-stable, de-duplicated). */
export function toolsForCapabilities(capabilities: readonly string[]): string[] {
  const out = new Set<string>();
  for (const capability of capabilities) {
    for (const tool of toolsForCapability(capability)) {
      out.add(tool);
    }
  }
  return [...out];
}
