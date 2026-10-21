import { getDefaultCapabilityRegistry } from '../../../../capabilities/CapabilityRegistry.js';
import { CANONICAL_COMMANDS } from '../../../commands/canonicalCommands.js';

/**
 * ChannelCommandCatalog — the menu/alias/executor PROJECTION over the
 * canonical command plane (src/domain/commands/canonicalCommands.ts).
 *
 * P8/S2 command-plane unification: the static data that used to live in this
 * file (139 menu entries, alias map, executor map) and in the parallel
 * SharedSurfaceCommandContract array (67 of them describing THE SAME commands
 * with conflicting descriptions) is declared ONCE in the canonical plane;
 * this module projects it into the menu shape and merges the DYNAMIC
 * capability-registry entries exactly as before (extend-never-duplicate).
 */

export type CommandSection =
  | 'entry'
  | 'execution'
  | 'monitoring'
  | 'permissions'
  | 'zavorthBridge'
  | 'skills'
  | 'search'
  | 'memory'
  | 'fun'
  | 'group_admin';

export type CommandCatalogEntry = {
  command: string;
  description: string;
  section: CommandSection;
  usage?: string;
  hidden?: boolean;
  privateMenu?: boolean;
  groupMenu?: boolean;
};

const capabilityRegistry = getDefaultCapabilityRegistry();

/** Canonical (static) menu projection: entries that declare a menu facet. */
const CANONICAL_MENU_CATALOG: CommandCatalogEntry[] = CANONICAL_COMMANDS.flatMap((descriptor) => {
  if (!descriptor.menu) return [];
  const command = descriptor.command.replace(/^\//, '');
  return [{
    command,
    description: descriptor.description,
    section: descriptor.menu.section as CommandSection,
    ...(descriptor.menu.usage ? { usage: descriptor.menu.usage } : {}),
    ...(descriptor.menu.hidden ? { hidden: true } : {}),
    ...(descriptor.menu.privateMenu ? { privateMenu: true } : {}),
    ...(descriptor.menu.groupMenu ? { groupMenu: true } : {}),
  }];
});

/** Canonical (static) alias map: every declared alias resolves to its command. */
const CANONICAL_ALIASES: Record<string, string> = {};
for (const descriptor of CANONICAL_COMMANDS) {
  for (const alias of descriptor.aliases ?? []) {
    CANONICAL_ALIASES[alias] = descriptor.command;
  }
}

/** Canonical (static) executor bindings. */
const CANONICAL_EXECUTORS: Record<string, string | null> = {};
for (const descriptor of CANONICAL_COMMANDS) {
  if (descriptor.executor) {
    CANONICAL_EXECUTORS[descriptor.command] = descriptor.executor;
  }
}

/** Dynamic capability-registry entries (unchanged runtime merge, deduped). */
const CAPABILITY_COMMAND_CATALOG: CommandCatalogEntry[] = capabilityRegistry
  .getCommandCatalogEntries()
  .map((entry) => ({
    command: entry.command,
    description: entry.description,
    section: (entry.section || 'execution') as CommandSection,
    usage: entry.usage,
    hidden: entry.hidden,
    privateMenu: entry.privateMenu,
    groupMenu: entry.groupMenu,
  }));

export const COMMAND_ALIASES: Record<string, string> = {
  ...CANONICAL_ALIASES,
  ...capabilityRegistry.getAliasMap(),
};

export const COMMAND_EXECUTORS: Record<string, string | null> = {
  ...CANONICAL_EXECUTORS,
  ...capabilityRegistry.getExplicitExecutorMap(),
};

export const CHANNEL_COMMAND_CATALOG: CommandCatalogEntry[] = [
  ...CANONICAL_MENU_CATALOG,
  ...CAPABILITY_COMMAND_CATALOG.filter(
    (entry) => !CANONICAL_MENU_CATALOG.some((canonicalEntry) => canonicalEntry.command === entry.command),
  ),
];

export const KNOWN_COMMANDS = new Set(CHANNEL_COMMAND_CATALOG.map((entry) => `/${entry.command}`));

/**
 * Channel-local command declarations (P8/S2 residual closure) — the dynamic
 * layer of THIS catalog. Plugins declare their own surface-scoped slash
 * commands here (plugin → center direction, the only allowed one); the
 * shared surface contract reads the aggregate to classify them as
 * channel-local. A command that also exists in the static shared catalog
 * keeps its shared entry — the merge happens at the contract layer.
 */
export interface ChannelLocalCommandBinding {
  command: string;
  description: string;
}

export interface ChannelLocalCommandRegistration {
  /** The owning surface (channel id), e.g. 'telegram'. */
  surface: string;
  privateBindings?: readonly ChannelLocalCommandBinding[];
  groupAdminBindings?: readonly ChannelLocalCommandBinding[];
  bareCommands?: readonly string[];
  bareCommandDescription?: string;
}

interface StoredChannelLocalCommand {
  command: string;
  description: string;
  surface: string;
}

const channelLocalCommands: StoredChannelLocalCommand[] = [];

function normalizeCommand(command: string): string {
  return String(command || '').trim().toLowerCase();
}

/** Idempotent per (command, surface); the ORIGINAL command text is preserved. */
export function declareChannelLocalCommands(registration: ChannelLocalCommandRegistration): number {
  const surface = String(registration.surface || '').trim().toLowerCase();
  if (!surface) {
    throw new Error('declareChannelLocalCommands requires a surface id');
  }
  const seen = new Set(channelLocalCommands.map((entry) => `${normalizeCommand(entry.command)}@${entry.surface}`));
  let added = 0;
  const add = (command: string, description: string): void => {
    const trimmed = String(command || '').trim();
    const normalized = normalizeCommand(trimmed);
    if (!normalized) return;
    const key = `${normalized}@${surface}`;
    if (seen.has(key)) return;
    seen.add(key);
    channelLocalCommands.push({ command: trimmed, description, surface });
    added += 1;
  };
  for (const binding of registration.privateBindings ?? []) add(binding.command, binding.description);
  for (const binding of registration.groupAdminBindings ?? []) add(binding.command, binding.description);
  for (const command of registration.bareCommands ?? []) {
    add(command, registration.bareCommandDescription ?? `${surface} command`);
  }
  return added;
}

export function listChannelLocalCommands(): readonly StoredChannelLocalCommand[] {
  return channelLocalCommands.map((entry) => ({ ...entry }));
}

export function resetChannelLocalCommandsForTests(): void {
  channelLocalCommands.length = 0;
}

export function resolveCommandAlias(commandType: string): string {
  return COMMAND_ALIASES[commandType] || commandType;
}

export function getExplicitExecutorForCommand(commandType: string): string | null {
  return commandType in COMMAND_EXECUTORS ? COMMAND_EXECUTORS[commandType] : null;
}

export function isKnownCommand(commandType: string): boolean {
  return KNOWN_COMMANDS.has(commandType);
}
