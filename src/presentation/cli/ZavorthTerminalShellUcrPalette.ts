/**
 * Terminal shell slash palette sourced from the Unified Command Registry.
 *
 * The canonical catalog (15 roots + subcommands + aliases) is the single
 * source of truth for capability commands in the palette. Titles are
 * derived from the catalog metadata: the descriptionKey values are meant
 * to resolve through the localization catalogs once `command.*` keys land
 * there; until then a deterministic humanizer keeps the palette honest.
 */

import {
  CANONICAL_ROOTS,
  COMMAND_ALIASES,
} from '../../domain/execution/infrastructure/commands/commandCatalog.js';
import { localizedDescription } from '../../domain/execution/infrastructure/commands/CommandCopy.js';
import type { UnifiedCommandDescriptor } from '../../domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type {
  TerminalShellCommand,
  TerminalShellSectionId,
} from './ZavorthCliTerminalShell.js';

/** Canonical UCR group → terminal shell section (single mapping source). */
export const UCR_GROUP_TO_SECTION: Readonly<Record<string, TerminalShellSectionId>> = {
  core: 'chat',
  channels: 'channels',
  runtime: 'memory',
  plugins: 'sandbox',
  system: 'sandbox',
  operations: 'tasks',
  config: 'sandbox',
  security: 'approvals',
};

function humanizeCommandLabel(text: string): string {
  return text
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Humanized title plus the argument hint: `Channels <name>`. */
function rootUsageTitle(root: UnifiedCommandDescriptor): string {
  const base = localizedDescription(root.descriptionKey);
  return root.argsHint ? `${base} ${root.argsHint}` : base;
}

/** Subcommand palette title: `Channels Pair <name>`. */
function subUsageTitle(descriptionKey: string, argsHint?: string): string {
  const base = localizedDescription(descriptionKey);
  return argsHint ? `${base} ${argsHint}` : base;
}

function aliasesForRoot(rootId: string): string[] {
  const aliases: string[] = [];
  for (const [alias, canonicalId] of Object.entries(COMMAND_ALIASES)) {
    if (canonicalId === rootId) {
      aliases.push(`/${alias}`);
    }
  }
  return aliases;
}

/** Palette entries derived from the UCR catalog: roots, subcommands, alias hints. */
export function buildUcrTerminalShellCommands(): TerminalShellCommand[] {
  const entries: TerminalShellCommand[] = [];
  for (const root of CANONICAL_ROOTS) {
    const section = UCR_GROUP_TO_SECTION[root.group] ?? 'chat';
    entries.push({
      id: `ucr.${root.name}`,
      title: rootUsageTitle(root),
      command: `/${root.name}`,
      aliases: aliasesForRoot(root.id),
      section,
      surface: 'terminal',
      risk: 'read',
    });
    for (const sub of root.subcommands ?? []) {
      entries.push({
        id: `ucr.${root.name}.${sub.id}`,
        title: subUsageTitle(sub.descriptionKey, sub.argsHint),
        command: `/${root.name} ${sub.id}`,
        aliases: [],
        section,
        surface: 'terminal',
        risk: 'read',
      });
    }
  }
  return entries;
}

/**
 * Fuzzy palette filter — the `/` surface of the smart TUI. Matches command
 * text, aliases and titles (no natural-language layer: unknown intents fall
 * through to the governed agent loop, which owns LLM understanding).
 */
export function filterTerminalShellPalette(
  entries: readonly TerminalShellCommand[],
  query: string,
): TerminalShellCommand[] {
  const token = String(query || '').trim().toLowerCase().replace(/^\//, '');
  if (!token) {
    return [...entries];
  }
  return entries.filter((entry) => {
    const command = entry.command.replace(/^\//, '').toLowerCase();
    const title = entry.title.toLowerCase();
    return command.startsWith(token)
      || command.startsWith(`${token} `)
      || entry.aliases.some((alias) => alias.replace(/^\//, '').toLowerCase().startsWith(token))
      || title.includes(token);
  });
}
