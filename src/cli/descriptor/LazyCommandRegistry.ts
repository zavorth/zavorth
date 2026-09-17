import type {
  CommandDescriptor,
  CommandExecutionParams,
  CommandHandler,
  CommandSchemaExport,
} from './CommandDescriptorContract.js';
import type { CliExecutionResult } from '../ZavorthCliContract.js';

export interface CommandDispatchResult extends CliExecutionResult {
  readonly matchedCommand?: string;
}

export class LazyCommandRegistry {
  private readonly descriptorsById = new Map<string, CommandDescriptor>();
  private readonly aliasMap = new Map<string, string>();
  private readonly loadedHandlers = new Map<string, CommandHandler>();

  constructor() {
    this.registerBuiltins();
  }

  public register(descriptor: CommandDescriptor): void {
    const normalizedId = this.normalizeToken(descriptor.id);
    this.descriptorsById.set(normalizedId, descriptor);
    this.aliasMap.set(normalizedId, normalizedId);

    if (descriptor.aliases) {
      for (const alias of descriptor.aliases) {
        const normalizedAlias = this.normalizeToken(alias);
        this.aliasMap.set(normalizedAlias, normalizedId);
      }
    }
  }

  public get(nameOrAlias: string): CommandDescriptor | null {
    const normalized = this.normalizeToken(nameOrAlias);
    const resolvedId = this.aliasMap.get(normalized);
    if (!resolvedId) return null;
    return this.descriptorsById.get(resolvedId) ?? null;
  }

  public has(nameOrAlias: string): boolean {
    return this.get(nameOrAlias) !== null;
  }

  public list(): readonly CommandDescriptor[] {
    return Array.from(this.descriptorsById.values());
  }

  public dumpJson(): CommandSchemaExport[] {
    return this.list().map((desc) => ({
      id: desc.id,
      aliases: desc.aliases ? [...desc.aliases] : [],
      summary: desc.summary,
      category: desc.category,
      jsonCapable: desc.jsonCapable,
      flags: desc.flags ? [...desc.flags] : [],
    }));
  }

  public generateCompletions(partial: string): string[] {
    const cleanPartial = this.normalizeToken(partial);
    const candidates = new Set<string>();

    for (const [alias, id] of this.aliasMap.entries()) {
      if (alias.startsWith(cleanPartial) || id.startsWith(cleanPartial)) {
        candidates.add(alias);
      }
    }

    return Array.from(candidates).sort();
  }

  public generateHelp(commandName?: string): string {
    if (commandName) {
      const desc = this.get(commandName);
      if (!desc) {
        return `Unknown command: "${commandName}". Run "zavorth commands" for available commands.`;
      }

      const lines: string[] = [
        `Command: ${desc.id}`,
        `Summary: ${desc.summary}`,
        `Category: ${desc.category}`,
        `JSON Support: ${desc.jsonCapable ? 'Yes (--json)' : 'No'}`,
      ];

      if (desc.aliases && desc.aliases.length > 0) {
        lines.push(`Aliases: ${desc.aliases.join(', ')}`);
      }

      if (desc.flags && desc.flags.length > 0) {
        lines.push('Flags:');
        for (const flag of desc.flags) {
          const aliasStr = flag.aliases && flag.aliases.length > 0 ? ` (${flag.aliases.map((a) => `--${a}`).join(', ')})` : '';
          const reqStr = flag.required ? ' [required]' : '';
          const typeStr = flag.valueType ? ` <${flag.valueType}>` : '';
          lines.push(`  --${flag.name}${aliasStr}${typeStr}${reqStr}`);
          lines.push(`      ${flag.description}`);
        }
      }

      return lines.join('\n');
    }

    const schemas = this.dumpJson();
    const byCategory = new Map<string, CommandSchemaExport[]>();
    for (const schema of schemas) {
      const list = byCategory.get(schema.category) || [];
      list.push(schema);
      byCategory.set(schema.category, list);
    }

    const lines: string[] = ['Zavorth CLI Command Catalog', ''];
    for (const [category, items] of byCategory.entries()) {
      lines.push(`[${category.toUpperCase()}]`);
      for (const item of items) {
        const aliasStr = item.aliases.length > 0 ? ` (aliases: ${item.aliases.join(', ')})` : '';
        lines.push(`  ${item.id.padEnd(20)} ${item.summary}${aliasStr}`);
      }
      lines.push('');
    }

    lines.push('Run "zavorth commands --json" for machine-readable schema inspection.');
    return lines.join('\n');
  }

  public async dispatch(
    commandName: string,
    params: CommandExecutionParams,
  ): Promise<CommandDispatchResult | null> {
    const desc = this.get(commandName);
    if (!desc) return null;

    let handler = this.loadedHandlers.get(desc.id);
    if (!handler) {
      handler = await desc.load();
      this.loadedHandlers.set(desc.id, handler);
    }

    const result = await handler(params);
    return {
      ...result,
      matchedCommand: desc.id,
    };
  }

  private registerBuiltins(): void {
    // 1. commands catalog
    this.register({
      id: 'commands',
      aliases: ['help-catalog', 'command-list'],
      summary: 'List all available Zavorth commands and parameter schemas',
      category: 'system',
      jsonCapable: true,
      flags: [
        {
          name: 'json',
          description: 'Output command catalog in structured JSON schema format',
          valueType: 'boolean',
        },
      ],
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          if (params.flags.json) {
            const schemaJson = JSON.stringify(this.dumpJson(), null, 2);
            params.writer.line(schemaJson);
            return {
              ok: true,
              handled: true,
              output: [schemaJson],
              error: null,
            };
          }

          const helpText = this.generateHelp();
          params.writer.line(helpText);
          return {
            ok: true,
            handled: true,
            output: helpText.split('\n'),
            error: null,
          };
        };
      },
    });

    // 2. help for specific command
    this.register({
      id: 'help',
      aliases: ['h', '--help', '-h'],
      summary: 'Show help and usage documentation for a command',
      category: 'system',
      jsonCapable: false,
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const targetCommand = params.args[0];
          const helpText = this.generateHelp(targetCommand);
          params.writer.line(helpText);
          return {
            ok: true,
            handled: true,
            output: helpText.split('\n'),
            error: null,
          };
        };
      },
    });

    // 3. version
    this.register({
      id: 'version',
      aliases: ['-v', '--version'],
      summary: 'Show Zavorth CLI version and runtime build metadata',
      category: 'system',
      jsonCapable: true,
      load: async () => {
        return async (params: CommandExecutionParams): Promise<CliExecutionResult> => {
          const versionPayload = {
            version: '2.0.0',
            runtime: 'node-lts',
            build: 'sovereign-production',
          };

          if (params.flags.json) {
            const jsonText = JSON.stringify(versionPayload, null, 2);
            params.writer.line(jsonText);
            return {
              ok: true,
              handled: true,
              output: [jsonText],
              error: null,
            };
          }

          const line = `Zavorth v${versionPayload.version} (${versionPayload.build})`;
          params.writer.line(line);
          return {
            ok: true,
            handled: true,
            output: [line],
            error: null,
          };
        };
      },
    });
  }

  private normalizeToken(token: string): string {
    return token.trim().toLowerCase();
  }
}

export const globalLazyCommandRegistry = new LazyCommandRegistry();
