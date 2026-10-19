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
import {
  resolveCommandIntent,
  type CommandIntentVocabulary,
} from '../../domain/execution/infrastructure/commands/commandIntent.js';
import { getCommandIntentVocabulary } from '../../domain/execution/infrastructure/commands/commandIntentVocabulary.js';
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

function titleFromDescriptionKey(descriptionKey: string): string {
  const tail = descriptionKey.split('.').slice(1).join(' ');
  // Root keys end with a generic `description` segment; subcommand keys do not.
  const withoutGeneric = tail.replace(/\bdescription\b/i, '').trim();
  return humanizeCommandLabel(withoutGeneric || tail || descriptionKey);
}

/** Humanized title plus the argument hint: `Channels <name>`. */
function rootUsageTitle(root: UnifiedCommandDescriptor): string {
  const base = titleFromDescriptionKey(root.descriptionKey);
  return root.argsHint ? `${base} ${root.argsHint}` : base;
}

/** Subcommand palette title: `Channels Pair <name>`. */
function subUsageTitle(title: string, argsHint?: string): string {
  return argsHint ? `${title} ${argsHint}` : title;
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
        title: subUsageTitle(titleFromDescriptionKey(sub.descriptionKey), sub.argsHint),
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
 * text, aliases, titles and natural-language intents (`conectar` surfaces
 * `/channels pair` first), tolerating typos through the intent resolver.
 * The vocabulary defaults to the active locale's (English base + locale).
 */
export function filterTerminalShellPalette(
  entries: readonly TerminalShellCommand[],
  query: string,
  vocabulary: CommandIntentVocabulary = getCommandIntentVocabulary(),
): TerminalShellCommand[] {
  const token = String(query || '').trim().toLowerCase().replace(/^\//, '');
  if (!token) {
    return [...entries];
  }
  const intent = resolveCommandIntent(token, vocabulary);
  const scored: Array<{ entry: TerminalShellCommand; score: number }> = [];
  for (const entry of entries) {
    const command = entry.command.replace(/^\//, '').toLowerCase();
    const title = entry.title.toLowerCase();
    const aliasHit = entry.aliases.some((alias) =>
      alias.replace(/^\//, '').toLowerCase().startsWith(token));
    let score = Number.POSITIVE_INFINITY;
    if (command === token) {
      score = 0;
    } else if (command.startsWith(`${token} `)) {
      score = 1;
    } else if (intent?.subcommand && command === `${intent.canonical} ${intent.subcommand}`) {
      score = 1;
    } else if (command.startsWith(token)) {
      score = 2;
    } else if (aliasHit) {
      score = 3;
    } else if (title.includes(token)) {
      score = 4;
    } else if (intent && command.split(' ')[0] === intent.canonical) {
      score = 5;
    }
    if (score < Number.POSITIVE_INFINITY) {
      scored.push({ entry, score });
    }
  }
  return scored
    .sort((a, b) => a.score - b.score || a.entry.command.localeCompare(b.entry.command))
    .map((item) => item.entry);
}
