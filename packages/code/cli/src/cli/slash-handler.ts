/**
 * Code CLI Slash Handler — consumes @zavorth/shared command registry
 *
 * Single implementation for slash commands in Code CLI TUI.
 * Uses the central registry from @zavorth/shared.
 */

import { getCommand, getSlashCommands, type CommandMetadata, type SubcommandMetadata } from '@zavorth/shared/command-registry';

export interface SlashContext {
  services: Record<string, any>;
  tui: any;
  sessionId: string;
}

export interface SlashResult {
  handled: boolean;
  output?: string;
  error?: string;
}

export class SlashHandler {
  /**
   * Parse slash command input into command name and arguments
   */
  static parse(input: string): { command: string; args: string[] } | null {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return null;
    const parts = trimmed.slice(1).split(/\s+/);
    return { command: parts[0].toLowerCase(), args: parts.slice(1) };
  }

  /**
   * Execute a slash command
   */
  static async handle(input: string, context: SlashContext): Promise<SlashResult> {
    const parsed = this.parse(input);
    if (!parsed) return { handled: false };

    const cmdDef = getCommand(parsed.command);
    if (!cmdDef) return { handled: false };

    // Check if command is available in TUI surface
    if (!cmdDef.surfaces.includes('tui')) {
      return { handled: false, error: `Command '/${parsed.command}' not available in TUI` };
    }

    try {
      const handler = context.services[cmdDef.handlerToken];
      if (!handler) {
        return { handled: false, error: `Handler not registered: ${cmdDef.handlerToken}` };
      }

      // Build argv from args and subcommand
      const argv = this.buildArgv(parsed.args, cmdDef);
      const result = await handler(argv, context);

      return { handled: true, output: result?.output };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { handled: false, error: message };
    }
  }

  /**
   * Get completions for slash command prefix
   */
  static getCompletions(prefix: string): readonly string[] {
    if (!prefix.startsWith('/')) return [];
    const all = getSlashCommands();
    return all.filter((cmd) => cmd.startsWith(prefix));
  }

  /**
   * Build argv object from raw args and command definition
   */
  private static buildArgv(args: string[], cmdDef: CommandMetadata): Record<string, any> {
    const argv: Record<string, any> = { _: [] };

    if (cmdDef.subcommands.length === 0) {
      // No subcommands, treat all args as positional
      argv._ = args;
      return argv;
    }

    // First arg might be subcommand
    const subName = args[0]?.toLowerCase();
    const subDef = cmdDef.subcommands.find((s) => s.name === subName);

    if (subDef) {
      argv.subcommand = subDef.name;
      argv._ = args.slice(1);
    } else {
      // No subcommand, treat all as positional
      argv._ = args;
    }

    return argv;
  }
}

/**
 * Create a yargs command module from registry definition
 */
export function createYargsCommand(cmdDef: CommandMetadata, handlers: Record<string, any>) {
  return {
    command: cmdDef.name + (cmdDef.subcommands.length > 0 ? ' <subcommand>' : ''),
    describe: cmdDef.description,
    aliases: cmdDef.aliases,
    builder: (yargs: any) => {
      if (cmdDef.subcommands.length > 0) {
        yargs.command(cmdDef.subcommands.map((s) => ({
          command: s.name + (s.builder ? ' [args..]' : ''),
          describe: s.description,
          builder: s.builder || (() => {}),
          handler: async (argv: any) => {
            const handler = handlers[argv.handlerToken || `${argv.cmd}.${argv.subcommand}`];
            if (!handler) return;
            await handler(argv, { services: {}, tui: null, sessionId: 'cli' });
          },
        })));
        yargs.demandCommand(1, 'Subcommand required');
      }
      return yargs;
    },
    handler: async (argv: any) => {
      const handler = handlers[cmdDef.handlerToken];
      if (!handler) return;
      await handler(argv, { services: {}, tui: null, sessionId: 'cli' });
    },
  };
}