import type { LazyCommandRegistry } from '../registry/LazyCommandRegistry.js';
import type { CommandDescriptor } from '../descriptor/CommandDescriptorContract.js';

export type ShellType = 'bash' | 'zsh' | 'fish';

export class CommandCompletionGenerator {
  public static generate(shell: ShellType, registry: LazyCommandRegistry): string {
    const descriptors = registry.listDescriptors();
    switch (shell) {
      case 'bash':
        return this.generateBash(descriptors);
      case 'zsh':
        return this.generateZsh(descriptors);
      case 'fish':
        return this.generateFish(descriptors);
      default:
        throw new Error(`Unsupported shell: ${shell}. Supported shells: bash, zsh, fish.`);
    }
  }

  private static generateBash(descriptors: readonly CommandDescriptor[]): string {
    const commandList = descriptors.map((d) => d.id).join(' ');
    const allFlags = new Set<string>(['--json', '--quiet', '--help', '--version', '--channel']);
    for (const d of descriptors) {
      if (d.flags) {
        for (const f of d.flags) {
          allFlags.add(`--${f.name}`);
        }
      }
    }
    const flagList = Array.from(allFlags).join(' ');

    return `#!/usr/bin/env bash
# Zavorth dynamic shell completion for bash
# Automatically generated from LazyCommandRegistry descriptors

_zavorth_complete() {
    local cur prev words cword
    _init_completion || return

    local commands="${commandList}"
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
${descriptors.map((d) => {
  const flagsForCmd = (d.flags || []).map((f) => `--${f.name}`).concat(['--json', '--help']).join(' ');
  return `        ${d.id}${d.aliases && d.aliases.length > 0 ? '|' + d.aliases.join('|') : ''})\n            COMPREPLY=( $(compgen -W "${flagsForCmd}" -- "\${cur}") )\n            return 0\n            ;;`;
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

  private static generateZsh(descriptors: readonly CommandDescriptor[]): string {
    const commandsArray = descriptors.map((d) => {
      const escapedSummary = d.summary.replace(/'/g, "\\'").replace(/"/g, '\\"');
      return `        '${d.id}:${escapedSummary}'`;
    }).join('\n');

    return `#compdef zavorth
# Zavorth dynamic shell completion for zsh
# Automatically generated from LazyCommandRegistry descriptors

_zavorth() {
    local -a commands
    commands=(
${commandsArray}
    )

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
${descriptors.map((d) => {
  const flagArgs = (d.flags || []).map((f) => {
    const escDesc = f.description.replace(/'/g, "\\'");
    return `                    '--${f.name}[${escDesc}]'`;
  }).join(' \\\n');
  return `                ${d.id}${d.aliases && d.aliases.length > 0 ? '|' + d.aliases.join('|') : ''})\n                    _arguments \\\n${flagArgs || "                        '--json[JSON format]'"} \\
                        '--help[Show help]'\n                    ;;`;
}).join('\n')}
            esac
            ;;
    esac
}

compdef _zavorth zavorth 2>/dev/null || true
_zavorth "$@"
`;
  }

  private static generateFish(descriptors: readonly CommandDescriptor[]): string {
    const lines: string[] = [
      '# Zavorth dynamic shell completion for fish',
      '# Automatically generated from LazyCommandRegistry descriptors',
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

    for (const d of descriptors) {
      const escSummary = d.summary.replace(/'/g, "\\'");
      lines.push(`complete -c zavorth -n "__fish_zavorth_needs_command" -a "${d.id}" -d '${escSummary}'`);
      if (d.aliases) {
        for (const alias of d.aliases) {
          lines.push(`complete -c zavorth -n "__fish_zavorth_needs_command" -a "${alias}" -d '${escSummary} (alias)'`);
        }
      }
      if (d.flags) {
        for (const flag of d.flags) {
          const escFlagDesc = flag.description.replace(/'/g, "\\'");
          lines.push(`complete -c zavorth -n "__fish_seen_subcommand_from ${d.id}" -l "${flag.name}" -d '${escFlagDesc}'`);
        }
      }
    }

    lines.push('complete -c zavorth -l "json" -d "Machine-readable JSON output"');
    lines.push('complete -c zavorth -l "quiet" -d "Suppress output"');
    lines.push('complete -c zavorth -l "help" -d "Show help"');
    lines.push('complete -c zavorth -l "version" -d "Show version"');

    return lines.join('\n') + '\n';
  }
}
