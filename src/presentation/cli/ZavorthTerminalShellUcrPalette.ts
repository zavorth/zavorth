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
        title: titleFromDescriptionKey(sub.descriptionKey),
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
