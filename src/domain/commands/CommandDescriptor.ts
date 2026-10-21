/**
 * CommandDescriptor — the ONE unified model of an agent command.
 *
 * The command plane (src/domain/commands/) declares every command ONCE with
 * optional facets. The three former parallel systems are now projections
 * over this single source of truth:
 *
 *   - menu facet      -> ChannelCommandCatalog (menus, known-commands, aliases)
 *   - surface facet   -> SharedSurfaceCommandContract (classification/visibility)
 *   - execution facet -> executor binding (+ the UniversalCommandRegistry for
 *                        tool-backed descriptors registered at runtime)
 *
 * A command with only some facets is honest: a menu-only command has no
 * surface classification until a surface claims it; a tool-backed command
 * may never be a user-facing slash command.
 */

export type CommandHandling = 'dispatcher' | 'shared-service' | 'channel-local' | 'tool';

/** Menu-facing facet: what the channel menus and command inventories render. */
export interface CommandMenuFacet {
  section: string;
  usage?: string;
  hidden?: boolean;
  privateMenu?: boolean;
  groupMenu?: boolean;
}

/** How visible a command is in a channel's slash menu. */
export type CanonicalSlashVisibility = 'none' | 'public' | 'operator';

/** Slash option declared by a command (rendered by the owning surface pack). */
export interface CanonicalCommandOption {
  type: 'string' | 'boolean' | 'attachment';
  name: string;
  description: string;
  required?: boolean;
  choices?: ReadonlyArray<{
    name: string;
    value: string;
  }>;
}

/** Surface-classification facet: how surfaces route and render the command. */
export interface CommandSurfaceFacet {
  handler: CommandHandling;
  fallbackVisible: boolean;
  /** Owning surfaces for channel-local commands (omitted = every surface). */
  surfaces?: string[];
  discordSlashName?: string;
  discordSlashVisibility: CanonicalSlashVisibility;
  /** Whether the command declares slash options (rendered by the owning pack). */
  declaresOptions?: boolean;
  /** Slash options the owning pack renders for this command. */
  options?: readonly CanonicalCommandOption[];
}

/** The canonical declaration: identity + facets. */
export interface CanonicalCommandDescriptor {
  /** Canonical slash command, always with the leading '/'. */
  readonly command: string;
  readonly description: string;
  /** Alternate slash forms that resolve to this command. */
  readonly aliases?: readonly string[];
  /** Explicit executor binding (e.g. 'planner', 'local_executor'). */
  readonly executor?: string;
  readonly menu?: CommandMenuFacet;
  readonly surface?: CommandSurfaceFacet;
}
