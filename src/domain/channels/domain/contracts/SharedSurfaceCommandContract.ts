export type DiscordCommandExposure = 'none' | 'minimal' | 'operator';
import { tService } from '../../../../i18n/services.js';
import { CANONICAL_COMMANDS } from '../../../commands/canonicalCommands.js';
import { listChannelLocalCommands } from '../../application/commands/ChannelCommandCatalog.js';

export type SharedSurfaceCommandHandler = 'dispatcher' | 'shared-service' | 'channel-local';
export type SharedSurfaceSlashVisibility = 'none' | 'public' | 'operator';
export type SharedSurfaceSlashOptionType = 'string' | 'boolean' | 'attachment';

export type SharedSurfaceSlashOption = {
  type: SharedSurfaceSlashOptionType;
  name: string;
  description: string;
  required?: boolean;
  choices?: Array<{
    name: string;
    value: string;
  }>;
};

export type SharedSurfaceCommandContractEntry = {
  commandType: string;
  surfaceCommand: string;
  handler: SharedSurfaceCommandHandler;
  fallbackVisible: boolean;
  /**
   * Surfaces where the command executes. Omitted = available on every surface.
   * Channel-local commands are scoped to their owning channel here.
   */
  surfaces?: string[];
  discordSlashName?: string;
  discordSlashVisibility: SharedSurfaceSlashVisibility;
  description?: string;
  options?: SharedSurfaceSlashOption[];
};

/**
 * P8/S2 command-plane unification: the shared contract array (which described
 * the SAME commands as the menu catalog with CONFLICTING descriptions — 67
 * drifted pairs) is now a PROJECTION over the canonical command plane. Each
 * command is declared once with its surface facet there; this module keeps
 * only the classification logic.
 */
const SHARED_SURFACE_COMMAND_CONTRACT: SharedSurfaceCommandContractEntry[] = CANONICAL_COMMANDS.flatMap(
  (descriptor) => {
    if (!descriptor.surface) return [];
    const surface = descriptor.surface;
    // A tool-backed command is not a user-facing surface command: it has no
    // menu and no slash classification.
    if (surface.handler === 'tool') return [];
    return [{
      commandType: descriptor.command,
      surfaceCommand: descriptor.command,
      handler: surface.handler,
      fallbackVisible: surface.fallbackVisible,
      ...(surface.surfaces ? { surfaces: [...surface.surfaces] } : {}),
      ...(surface.discordSlashName ? { discordSlashName: surface.discordSlashName } : {}),
      discordSlashVisibility: surface.discordSlashVisibility,
      description: descriptor.description,
      ...(Array.isArray(surface.options) && surface.options.length
        ? { options: surface.options as SharedSurfaceSlashOption[] }
        : {}),
    }];
  },
);

function normalizeCommandType(commandType: string): string {
  return String(commandType || '')
    .trim()
    .toLowerCase();
}

function formatCommandList(commands: string[]): string {
  if (commands.length <= 1) {
    return commands[0] || '';
  }

  // A missing catalog key must never leak to the user as a raw `contract.*`
  // string, so the separator falls back to the literal word.
  const connector = tService('contract.or_connector') === 'contract.or_connector'
    ? 'or'
    : tService('contract.or_connector');

  if (commands.length === 2) {
    return `${commands[0]} ${connector} ${commands[1]}`;
  }

  return `${commands.slice(0, -1).join(', ')} ${connector} ${commands[commands.length - 1]}`;
}

/**
 * Channel-scoped commands derived from each channel's own registrations.
 * They execute on their owning channel only, but stay visible to the whole
 * agent (command catalogs, CLI help, tool discovery) through this contract.
 *
 * Commands that already exist in the shared contract keep their shared entry:
 * the shared implementation serves every surface, and the owning channel uses
 * its native handler through dispatch precedence (channel router runs first).
 * There is never more than one registration per command type.
 */
function buildChannelLocalContractEntries(): SharedSurfaceCommandContractEntry[] {
  const scoped = (command: string, description: string, surfaces: string[]): SharedSurfaceCommandContractEntry => ({
    commandType: command,
    surfaceCommand: command,
    handler: 'channel-local',
    fallbackVisible: false,
    surfaces,
    discordSlashVisibility: 'none',
    description,
  });

  const sharedTypes = new Set(SHARED_SURFACE_COMMAND_CONTRACT.map((entry) => entry.commandType));
  const entries = new Map<string, SharedSurfaceCommandContractEntry>();
  for (const registered of listChannelLocalCommands()) {
    if (sharedTypes.has(registered.command)) {
      continue;
    }
    const key = `${registered.command}@${registered.surface}`;
    const existing = entries.get(key);
    entries.set(key, existing ?? scoped(registered.command, registered.description, [registered.surface]));
  }
  return Array.from(entries.values());
}

export function getSharedSurfaceCommandContract(): SharedSurfaceCommandContractEntry[] {
  return [...SHARED_SURFACE_COMMAND_CONTRACT, ...buildChannelLocalContractEntries()].map((entry) => ({
    ...entry,
    options: entry.options ? entry.options.map((option) => ({ ...option })) : undefined,
  }));
}

/**
 * Commands registered on a surface (scoped) plus shared ones. Surfaces consult
 * this for rendering command catalogs and validating that a command exists at all.
 */
export function isCommandRegisteredForSurface(commandType: string, surface: string): boolean {
  const normalized = normalizeCommandType(commandType);
  return getSharedSurfaceCommandContract().some((entry) => {
    if (normalizeCommandType(entry.commandType) !== normalized) {
      return false;
    }
    if (!entry.surfaces) {
      return true;
    }
    return entry.surfaces.includes(String(surface || '').trim().toLowerCase());
  });
}

export function isSharedSurfaceServiceCommandType(commandType: string): boolean {
  const normalized = normalizeCommandType(commandType);
  return SHARED_SURFACE_COMMAND_CONTRACT.some(
    (entry) => entry.handler === 'shared-service' && normalizeCommandType(entry.commandType) === normalized,
  );
}

export function isSharedSurfaceDispatcherCommandType(commandType: string): boolean {
  const normalized = normalizeCommandType(commandType);
  return SHARED_SURFACE_COMMAND_CONTRACT.some(
    (entry) => entry.handler === 'dispatcher' && normalizeCommandType(entry.commandType) === normalized,
  );
}

export function isSharedSurfaceCommandType(commandType: string, hasSharedService: boolean): boolean {
  if (isSharedSurfaceDispatcherCommandType(commandType)) {
    return true;
  }

  return hasSharedService && isSharedSurfaceServiceCommandType(commandType);
}

export function formatSharedSurfaceUnavailableReply(platform: string): string {
  const commands = SHARED_SURFACE_COMMAND_CONTRACT.filter((entry) => entry.fallbackVisible).map(
    (entry) => entry.surfaceCommand,
  );
  const commandList = formatCommandList(commands);
  const normalizedPlatform = String(platform || '').trim() || 'this surface';
  const translated = tService('contract.command_unavailable', {
    commands: commandList,
    platform: normalizedPlatform,
  });
  if (!translated || translated === 'contract.command_unavailable') {
    return `Command unavailable on ${normalizedPlatform}. Try: ${commandList}`;
  }
  return translated;
}

export function getDiscordSlashCommandManifest(options: {
  commandExposure: DiscordCommandExposure;
  publicServerMode: boolean;
}): SharedSurfaceCommandContractEntry[] {
  if (options.commandExposure === 'none') {
    return [];
  }

  return getSharedSurfaceCommandContract().filter((entry) => {
    if (!entry.discordSlashName || entry.discordSlashVisibility === 'none') {
      return false;
    }

    if (options.publicServerMode || options.commandExposure === 'minimal') {
      return entry.discordSlashVisibility === 'public';
    }

    return entry.discordSlashVisibility === 'public' || entry.discordSlashVisibility === 'operator';
  });
}
