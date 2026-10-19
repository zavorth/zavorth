/**
 * Shell completion catalog sourced from the Unified Command Registry.
 *
 * The UCR canonical catalog is the single source of truth for the 15
 * command roots, their subcommands and legacy aliases. Shell scripts
 * generated from it offer transparent alias resolution: typing any
 * legacy name completes and dispatches to the canonical root.
 */

import {
  CANONICAL_ROOTS,
  COMMAND_ALIASES,
} from '../../../domain/execution/infrastructure/commands/commandCatalog.js';
import { localizedDescription } from '../../../domain/execution/infrastructure/commands/CommandCopy.js';
import type { UnifiedCommandDescriptor } from '../../../domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';

export interface UnifiedCompletionSubcommand {
  readonly id: string;
  readonly summary: string;
}

export interface UnifiedCompletionEntry {
  readonly id: string;
  readonly summary: string;
  readonly aliases: readonly string[];
  readonly subcommands: readonly UnifiedCompletionSubcommand[];
}

/** Alias → canonical root map (transparent resolution for completion consumers). */
export const UNIFIED_COMMAND_ALIAS_MAP: Readonly<Record<string, string>> = COMMAND_ALIASES;

function humanizeCompletionSummary(descriptionKey: string): string {
  const tail = descriptionKey.split('.').slice(1).join(' ');
  // Root keys end with a generic `description` segment; subcommand keys do not.
  const withoutGeneric = tail.replace(/\bdescription\b/i, '').trim();
  return (withoutGeneric || tail)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function aliasesForRoot(rootId: string): string[] {
  return Object.entries(COMMAND_ALIASES)
    .filter(([, canonicalId]) => canonicalId === rootId)
    .map(([alias]) => alias);
}

/** Catalog description plus the argument hint: `Connected channels <name>`. */
function usageSummary(root: UnifiedCommandDescriptor): string {
  const base = localizedDescription(root.descriptionKey);
  return root.argsHint ? `${base} ${root.argsHint}` : base;
}

/** One entry per canonical root: summary, aliases and subcommands. */
export function buildUnifiedCompletionEntries(): UnifiedCompletionEntry[] {
  return CANONICAL_ROOTS.map((root) => ({
    id: root.name,
    summary: usageSummary(root),
    aliases: aliasesForRoot(root.id),
    subcommands: (root.subcommands ?? []).map((sub) => ({
      id: sub.id,
      summary: sub.argsHint
        ? `${localizedDescription(sub.descriptionKey)} ${sub.argsHint}`
        : localizedDescription(sub.descriptionKey),
    })),
  }));
}
