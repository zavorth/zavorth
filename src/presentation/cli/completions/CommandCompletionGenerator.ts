import type { LazyCommandRegistry } from '../registry/LazyCommandRegistry.js';
import type { CommandFlagDescriptor, CommandDescriptor } from '../descriptor/CommandDescriptorContract.js';
import type {
  UnifiedCompletionEntry,
  UnifiedCompletionSubcommand,
} from './ZavorthUnifiedCompletionCatalog.js';

export type ShellType = 'bash' | 'zsh' | 'fish';

/** Completion view of a command: registry metadata merged with the UCR catalog. */
interface CompletionCommand {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly summary: string;
  readonly flags: readonly CommandFlagDescriptor[];
  readonly subcommands: readonly UnifiedCompletionSubcommand[];
}

export class CommandCompletionGenerator {
  public static generate(
    shell: ShellType,
    registry: LazyCommandRegistry,
    unifiedEntries: readonly UnifiedCompletionEntry[] = [],
  ): string {
    const commands = CommandCompletionGenerator.mergeCommands(
      registry.listDescriptors(),
      unifiedEntries,
    );
    switch (shell) {
      case 'bash':
        return this.generateBash(commands);
      case 'zsh':
        return this.generateZsh(commands);
      case 'fish':
        return this.generateFish(commands);
      default:
        throw new Error(`Unsupported shell: ${shell}. Supported shells: bash, zsh, fish.`);
    }
  }

  /**
   * Registry descriptors merged with the UCR catalog: the 15 canonical
   * roots (with aliases and subcommands) replace their registry twin;
   * registry-only descriptors are preserved untouched.
   */
  private static mergeCommands(
    descriptors: readonly CommandDescriptor[],
    unifiedEntries: readonly UnifiedCompletionEntry[],
  ): CompletionCommand[] {
    const mergedById = new Map<string, CompletionCommand>();
    for (const descriptor of descriptors) {
      mergedById.set(descriptor.id, {
        id: descriptor.id,
        aliases: descriptor.aliases ?? [],
        summary: descriptor.summary,
        flags: descriptor.flags ?? [],
        subcommands: [],
      });
    }
    for (const entry of unifiedEntries) {
      const existing = mergedById.get(entry.id);
      if (existing) {
        mergedById.set(entry.id, {
          ...existing,
          aliases: Array.from(new Set([...existing.aliases, ...entry.aliases])),
          summary: entry.summary,
          subcommands: entry.subcommands,
        });
        continue;
      }
      mergedById.set(entry.id, {
        id: entry.id,
        aliases: entry.aliases,
        summary: entry.summary,
        flags: [],
        subcommands: entry.subcommands,
      });
    }
    return Array.from(mergedById.values());
  }

  private static generateBash(commands: readonly CompletionCommand[]): string {
    const commandList = commands.map((d) => d.id).join(' ');
    const aliasList = commands.flatMap((d) => [...d.aliases]).join(' ');
    const allFlags = new Set<string>(['--json', '--quiet', '--help', '--version', '--channel']);
    for (const d of commands) {
      for (const f of d.flags) {
        allFlags.add(`--${f.name}`);
      }
    }
    const flagList = Array.from(allFlags).join(' ');

    return `#!/usr/bin/env bash
# Zavorth dynamic shell completion for bash
# Automatically generated from LazyCommandRegistry + UnifiedCommandRegistry catalogs

_zavorth_complete() {
    local cur prev words cword
    _init_completion || return

    local commands="${commandList} ${aliasList}"
    local flags="${flagList}"
    local channels="stable beta nightly dev"

    if [[ \${prev} == "--channel" ]]; then
        COMPREPLY=( $(compgen -W "\${channels}" -- "\${cur}") )
        return 0
    fi

    if [[ \${cword} -eq 1 ]]; then
        COMPREPLY=( $(compgen -W "\${commands} \${flags}" -- "\${cur}") )
        return 0
    fi

    case "\${words[1]}" in
${commands.map((d) => {
  const flagsForCmd = d.flags.map((f) => `--${f.name}`).concat(['--json', '--help']);
  const wordsForCmd = [...flagsForCmd, ...d.subcommands.map((s) => s.id)].join(' ');
  const aliasPattern = d.aliases.length > 0 ? '|' + d.aliases.join('|') : '';
  return `        ${d.id}${aliasPattern})\n            COMPREPLY=( $(compgen -W "${wordsForCmd}" -- "\${cur}") )\n            return 0\n            ;;`;
}).join('\n')}
        *)
            COMPREPLY=( $(compgen -W "\${flags}" -- "\${cur}") )
            ;;
    esac
}

_zavorth_completions() {
    _zavorth_complete "$@"
}

complete -F _zavorth_complete zavorth
complete -F _zavorth_completions zavorth
`;
  }

  private static generateZsh(commands: readonly CompletionCommand[]): string {
    const escape = (value: string): string => value.replace(/'/g, "\\'").replace(/"/g, '\\"');
    const commandsArray = commands
      .flatMap((d) => [
        `        '${d.id}:${escape(d.summary)}'`,
        ...d.aliases.map((alias) => `        '${alias}:${escape(d.summary)} (alias)'`),
      ])
      .join('\n');
    const subcommandArrays = commands
      .filter((d) => d.subcommands.length > 0)
      .map((d) => {
        const entries = d.subcommands
          .map((s) => `            '${s.id}:${escape(s.summary)}'`)
          .join('\n');
        return `    local -a subcommands_${d.id}\n    subcommands_${d.id}=(\n${entries}\n    )`;
      })
      .join('\n');

    return `#compdef zavorth
# Zavorth dynamic shell completion for zsh
# Automatically generated from LazyCommandRegistry + UnifiedCommandRegistry catalogs

_zavorth() {
    local -a commands
    commands=(
${commandsArray}
    )

${subcommandArrays}

    _arguments -C \\
        '--help[Show help]' \\
        '--version[Show version]' \\
        '--json[Output in JSON]' \\
        '--quiet[Suppress output]' \\
        '1: :->command' \\
        '*:: :->args'

    case $state in
        command)
            _describe -t commands 'zavorth command' commands
            ;;
        args)
            case $words[1] in
${commands.map((d) => {
  const flagArgs = d.flags.map((f) => {
    const escDesc = f.description.replace(/'/g, "\\'");
    return `                    '--${f.name}[${escDesc}]'`;
  }).join(' \\\n');
  const aliasPattern = d.aliases.length > 0 ? '|' + d.aliases.join('|') : '';
  const body = `${flagArgs || "                        '--json[JSON format]'"} \\
                         '--help[Show help]'`;
  if (d.subcommands.length === 0) {
    return `                ${d.id}${aliasPattern})\n                    _arguments \\\n${body}\n                    ;;`;
  }
  return `                ${d.id}${aliasPattern})\n                    if [[ $CURRENT -eq 2 ]]; then\n                        _describe -t commands '${d.id} subcommand' subcommands_${d.id}\n                    fi\n                    _arguments \\\n${body}\n                    ;;`;
}).join('\n')}
            esac
            ;;
    esac
}

compdef _zavorth zavorth 2>/dev/null || true
_zavorth "$@"
`;
  }

  private static generateFish(commands: readonly CompletionCommand[]): string {
    const lines: string[] = [
      '# Zavorth dynamic shell completion for fish',
      '# Automatically generated from LazyCommandRegistry + UnifiedCommandRegistry catalogs',
      '',
      'function __fish_zavorth_needs_command',
      '    set cmd (commandline -opc)',
      '    if [ (count $cmd) -eq 1 ]',
      '        return 0',
      '    end',
      '    return 1',
      'end',
      '',
    ];

    for (const d of commands) {
      const escSummary = d.summary.replace(/'/g, "\\'");
      lines.push(`complete -c zavorth -n "__fish_zavorth_needs_command" -a "${d.id}" -d '${escSummary}'`);
      for (const alias of d.aliases) {
        lines.push(`complete -c zavorth -n "__fish_zavorth_needs_command" -a "${alias}" -d '${escSummary} (alias)'`);
      }
      for (const sub of d.subcommands) {
        const escSubSummary = sub.summary.replace(/'/g, "\\'");
        lines.push(`complete -c zavorth -n "__fish_seen_subcommand_from ${d.id}" -a "${sub.id}" -d '${escSubSummary}'`);
      }
      for (const flag of d.flags) {
        const escFlagDesc = flag.description.replace(/'/g, "\\'");
        lines.push(`complete -c zavorth -n "__fish_seen_subcommand_from ${d.id}" -l "${flag.name}" -d '${escFlagDesc}'`);
      }
    }

    lines.push('complete -c zavorth -l "json" -d "Machine-readable JSON output"');
    lines.push('complete -c zavorth -l "quiet" -d "Suppress output"');
    lines.push('complete -c zavorth -l "help" -d "Show help"');
    lines.push('complete -c zavorth -l "version" -d "Show version"');

    return lines.join('\n') + '\n';
  }
}
