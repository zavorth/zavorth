import { LazyCommandRegistry } from '../registry/LazyCommandRegistry.js';
import type {
  CommandDescriptor,
  CommandFlagDescriptor,
} from '../descriptor/CommandDescriptorContract.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { TerminalPanel } from '../presentation/TerminalPanel.js';

export interface DynamicHelpOptions {
  readonly json?: boolean;
}

export class DynamicCommandHelpRenderer {
  public static renderHelp(
    targetNamespace?: string | null,
    registry?: LazyCommandRegistry,
    options: DynamicHelpOptions = {},
  ): string {
    const reg = registry || LazyCommandRegistry.getInstance();
    const normalizedTarget = String(targetNamespace || '').trim().toLowerCase();

    if (normalizedTarget && normalizedTarget !== 'root' && normalizedTarget !== 'all') {
      const descriptor = reg.findDescriptor(normalizedTarget);
      if (descriptor) {
        return this.renderNamespaceHelp(descriptor, options);
      }
      return TerminalPanel.render(
        `Command namespace "${targetNamespace}" not found.\nRun "zavorth help" to see all available commands.`,
        { title: 'Help: Unknown Command', type: 'warning' },
      );
    }

    return this.renderRootHelp(reg, options);
  }

  public static renderNamespaceHelp(
    descriptor: CommandDescriptor,
    options: DynamicHelpOptions = {},
  ): string {
    if (options.json) {
      return JSON.stringify({
        id: descriptor.id,
        aliases: descriptor.aliases || [],
        summary: descriptor.summary,
        category: descriptor.category,
        jsonCapable: descriptor.jsonCapable,
        flags: descriptor.flags || [],
      }, null, 2);
    }

    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary(TerminalTheme.format.bold(`zavorth ${descriptor.id}`)));
    lines.push(descriptor.summary);
    lines.push('');

    if (descriptor.aliases && descriptor.aliases.length > 0) {
      lines.push(`${TerminalTheme.colors.dim('Aliases:')} ${descriptor.aliases.join(', ')}`);
    }
    lines.push(`${TerminalTheme.colors.dim('Category:')} ${descriptor.category}`);
    lines.push(`${TerminalTheme.colors.dim('JSON capable:')} ${descriptor.jsonCapable ? 'yes' : 'no'}`);
    lines.push('');

    if (descriptor.flags && descriptor.flags.length > 0) {
      lines.push(TerminalTheme.format.bold('Options:'));
      for (const flag of descriptor.flags) {
        const flagName = flag.aliases && flag.aliases.length > 0
          ? `--${flag.name}, -${flag.aliases.join(', -')}`
          : `--${flag.name}`;
        const typeStr = flag.valueType ? ` <${flag.valueType}>` : '';
        const reqStr = flag.required ? ' (required)' : '';
        lines.push(`  ${TerminalTheme.colors.accent(flagName.padEnd(24))}${typeStr}${reqStr}`);
        lines.push(`      ${TerminalTheme.colors.dim(flag.description)}`);
      }
    } else {
      lines.push(TerminalTheme.colors.dim('No specific flags defined for this command.'));
    }

    return lines.join('\n');
  }

  public static renderRootHelp(
    registry: LazyCommandRegistry,
    options: DynamicHelpOptions = {},
  ): string {
    const descriptors = registry.listDescriptors();

    if (options.json) {
      return JSON.stringify(registry.exportSchema(), null, 2);
    }

    const categories = new Map<string, CommandDescriptor[]>();
    for (const desc of descriptors) {
      const cat = desc.category || 'general';
      if (!categories.has(cat)) {
        categories.set(cat, []);
      }
      categories.get(cat)!.push(desc);
    }

    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary(TerminalTheme.format.bold('ZAVORTH - Agnostic Adaptive Agent Runtime')));
    lines.push('Unified Command Line Interface');
    lines.push('');
    lines.push(TerminalTheme.format.bold('Usage:'));
    lines.push('  zavorth <command> [subcommand|args] [options]');
    lines.push('  zavorth chat                  Start terminal-as-a-channel REPL');
    lines.push('  zavorth attach <sessionId>    Attach to existing channel session');
    lines.push('  zavorth commands --json       Export full live schema');
    lines.push('  zavorth help <command>        Get detailed help for a specific command');
    lines.push('');

    const categoryOrder = ['core', 'channels', 'ai', 'operations', 'system', 'runtime', 'config'];
    const sortedCategories = Array.from(categories.keys()).sort((a, b) => {
      const idxA = categoryOrder.indexOf(a);
      const idxB = categoryOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    for (const cat of sortedCategories) {
      const catCommands = categories.get(cat) || [];
      catCommands.sort((a, b) => a.id.localeCompare(b.id));
      lines.push(TerminalTheme.colors.primary(TerminalTheme.format.bold(`[ ${cat.toUpperCase()} ]`)));
      for (const cmd of catCommands) {
        const aliasHint = cmd.aliases && cmd.aliases.length > 0 ? ` (${cmd.aliases.join(', ')})` : '';
        lines.push(`  ${TerminalTheme.colors.accent(cmd.id.padEnd(16))}${cmd.summary}${TerminalTheme.colors.dim(aliasHint)}`);
      }
      lines.push('');
    }

    lines.push(TerminalTheme.format.bold('Global Options:'));
    lines.push(`  ${TerminalTheme.colors.accent('--json'.padEnd(16))}Output in machine-readable JSON format`);
    lines.push(`  ${TerminalTheme.colors.accent('--quiet'.padEnd(16))}Suppress banners and decorative progress spinners`);
    lines.push(`  ${TerminalTheme.colors.accent('--help, -h'.padEnd(16))}Show help for command`);
    lines.push(`  ${TerminalTheme.colors.accent('--version, -v'.padEnd(16))}Show runtime version`);
    lines.push('');

    return lines.join('\n');
  }
}
