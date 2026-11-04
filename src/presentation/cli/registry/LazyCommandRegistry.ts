import type {
  CommandDescriptor,
  CommandExecutionParams,
  CommandSchemaExport,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/descriptor/CommandDescriptorContract.ts';
import type { CliExecutionResult } from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliContract.ts';

export class LazyCommandRegistry {
  private static instance: LazyCommandRegistry | null = null;
  private readonly descriptors = new Map<string, CommandDescriptor>();
  private readonly aliasMap = new Map<string, string>();

  constructor() {
    this.registerDefaultDescriptors();
  }

  public static getInstance(): LazyCommandRegistry {
    if (!LazyCommandRegistry.instance) {
      LazyCommandRegistry.instance = new LazyCommandRegistry();
    }
    return LazyCommandRegistry.instance;
  }

  public register(descriptor: CommandDescriptor): void {
    const canonicalId = descriptor.id.toLowerCase();
    this.descriptors.set(canonicalId, descriptor);
    if (descriptor.aliases) {
      for (const alias of descriptor.aliases) {
        this.aliasMap.set(alias.toLowerCase(), canonicalId);
      }
    }
  }

  public findDescriptor(name: string): CommandDescriptor | null {
    const normalized = name.trim().toLowerCase();
    const direct = this.descriptors.get(normalized);
    if (direct) {
      return direct;
    }
    const resolvedId = this.aliasMap.get(normalized);
    if (resolvedId) {
      return this.descriptors.get(resolvedId) || null;
    }
    return null;
  }

  public resolve(name: string): CommandDescriptor | null {
    return this.findDescriptor(name);
  }

  public has(name: string): boolean {
    return this.findDescriptor(name) !== null;
  }

  public listDescriptors(): CommandDescriptor[] {
    return Array.from(this.descriptors.values());
  }

  public exportSchema(): CommandSchemaExport[] {
    return this.listDescriptors().map((desc) => ({
      id: desc.id,
      aliases: desc.aliases || [],
      summary: desc.summary,
      category: desc.category,
      jsonCapable: desc.jsonCapable,
      flags: desc.flags || [],
      subcommands: desc.subcommands || [],
      riskLevel: desc.riskLevel || 'safe_mutation',
      requiresApproval: desc.requiresApproval === true,
    }));
  }

  public async dispatch(params: CommandExecutionParams): Promise<CliExecutionResult | null> {
    const descriptor = this.findDescriptor(params.commandName);
    if (!descriptor) {
      return null;
    }
    const handler = await descriptor.load();
    return handler(params);
  }

  private registerDefaultDescriptors(): void {
    // Help namespace
    this.register({
      id: 'help',
      aliases: ['--help', '-h'],
      summary: 'Display unified help and flag descriptions for Zavorth commands.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output help in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { DynamicCommandHelpRenderer } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/help/DynamicCommandHelpRenderer.ts');
        return async (params) => {
          const content = DynamicCommandHelpRenderer.renderHelp(params.args[0], this, { json: params.flags.json });
          params.writer.line(content);
          return { ok: true, handled: true, output: [content], error: null };
        };
      },
    });

    // Version namespace
    this.register({
      id: 'version',
      aliases: ['--version', '-v'],
      summary: 'Display current Zavorth version and architecture status.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output version in JSON format', valueType: 'boolean' },
      ],
      load: async () => async (params) => {
        const info = { version: '2.0.0', codename: 'Agnostic Foundation', surface: 'cli' };
        const body = params.flags.json ? JSON.stringify(info, null, 2) : `Zavorth v${info.version} (${info.codename})`;
        params.writer.line(body);
        return { ok: true, handled: true, output: [body], error: null };
      },
    });

    // Status namespace
    this.register({
      id: 'status',
      aliases: ['st', 'ready'],
      summary: 'Display overall health and operational readiness across all subsystems.',
      category: 'system',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output status in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { runReadyToGo } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliExperienceCommands.ts');
        return async (params) => {
          const code = await runReadyToGo(params.args);
          return { ok: code === 0, handled: true, output: [], error: code !== 0 ? 'Status check failed.' : null };
        };
      },
    });

    // Doctor namespace
    this.register({
      id: 'doctor',
      aliases: ['doc'],
      summary: 'Run automated health diagnostics and configuration checks.',
      category: 'system',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output diagnostics in JSON format', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthProvidersCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthProvidersCliCommand.ts');
        return async (params) => handleZavorthProvidersCliCommand({
          args: ['doctor', ...params.args],
          flags: params.flags,
          writer: params.writer,
        });
      },
    });

    this.register({
      id: 'commands',
      aliases: ['cmd', 'catalog'],
      summary: 'Export machine-readable command schemas, flags, and categories.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output command catalog in machine-readable JSON schema format', valueType: 'boolean' },
      ],
      load: async () => async (params) => {
        const schema = this.exportSchema();
        const body = params.flags.json
          ? JSON.stringify(schema, null, 2)
          : schema.map((cmd) => `${cmd.id.padEnd(16)} [${cmd.category}] ${cmd.summary}`).join('\n');
        params.writer.line(body);
        return { ok: true, handled: true, output: [body], error: null };
      },
    });

    // Providers namespace
    this.register({
      id: 'providers',
      aliases: ['provider'],
      summary: 'Manage model providers, catalogs, probes, live validation, and diagnostic interview.',
      category: 'ai',
      jsonCapable: true,
      subcommands: ['list', 'add', 'doctor', 'author', 'secret'],
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'provider', description: 'Provider identifier', valueType: 'string' },
        { name: 'model', description: 'Model name or ID', valueType: 'string' },
        { name: 'key', description: 'API Key for provider registration', valueType: 'string' },
        { name: 'base-url', description: 'Base URL for custom provider endpoints', valueType: 'string' },
        { name: 'interview', description: 'Run adaptive diagnostic interview', valueType: 'boolean' },
        { name: 'doctor', description: 'Check readiness and resume diagnostics', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthProvidersCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthProvidersCliCommand.ts');
        return async (params) => handleZavorthProvidersCliCommand({
          args: params.args,
          flags: params.flags,
          writer: params.writer,
        });
      },
    });

    // Package settings namespace
    this.register({
      id: 'package',
      aliases: ['pkg'],
      summary: 'Search, install, publish, verify and configure packages from one catalog.',
      category: 'ai',
      jsonCapable: true,
      flags: [
        { name: 'manifest', description: 'Path to the package manifest JSON', valueType: 'string' },
        { name: 'set', description: 'Apply a setting (key=value, repeatable)', valueType: 'array' },
        { name: 'kind', description: 'Package kind for install/publish/verify (skill, capability, provider, channel)', valueType: 'string' },
        { name: 'dir', description: 'Directory to install provider packages from', valueType: 'string' },
        { name: 'json', description: 'Emit machine-readable JSON (search)', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthPackageCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthPackageCliCommand.ts');
        return async (params) => handleZavorthPackageCliCommand({
          args: params.args,
          flags: params.flags,
          writer: params.writer,
        });
      },
    });

    // Channels namespace
    this.register({
      id: 'channels',
      aliases: ['channel'],
      summary: 'Manage omnichannel gateways, surface readiness, and transport bridges.',
      category: 'channels',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'apply', description: 'Apply configuration changes', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthChannelsCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthChannelsCliCommand.ts');
        return async (params) => handleZavorthChannelsCliCommand({
          args: params.args,
          flags: params.flags,
          writer: params.writer,
        });
      },
    });

    // Connect namespace
    this.register({
      id: 'connect',
      summary: 'Connect external mailboxes, calendars, channels, and payment rails.',
      category: 'channels',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'host', description: 'Host address', valueType: 'string' },
        { name: 'user', description: 'Username or account ID', valueType: 'string' },
        { name: 'test', description: 'Test connection immediately', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthConnectCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthConnectCliCommand.ts');
        return async (params) => handleZavorthConnectCliCommand({
          args: params.args,
          flags: params.flags,
          writer: params.writer,
        });
      },
    });

    // Locale namespace
    this.register({
      id: 'locale',
      aliases: ['i18n', 'localization'],
      summary: 'Inspect and configure system and user locale preferences.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'set', description: 'Set preferred locale', valueType: 'string' },
        { name: 'user', description: 'Target user ID', valueType: 'string' },
      ],
      load: async () => {
        const { runLocaleCli } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/LocaleCli.ts');
        return async (params) => {
          const lines: string[] = [];
          const code = await runLocaleCli(params.args, (line) => {
            lines.push(line);
            params.writer.line(line);
          });
          return { ok: code === 0, handled: true, output: lines, error: code !== 0 ? 'Locale command failed' : null };
        };
      },
    });

    // Completions namespace
    this.register({
      id: 'completions',
      aliases: ['completion'],
      summary: 'Generate and install shell auto-completion scripts for bash, zsh, and fish.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Output completion script as JSON', valueType: 'boolean' },
        { name: 'install', description: 'Install completions into shell profile', valueType: 'boolean' },
        { name: 'yes', description: 'Confirm installation without prompting', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthCompletionsCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/completions/ZavorthCompletionsCommand.ts');
        return async (params) => {
          const result = await handleZavorthCompletionsCommand({
            commandName: params.commandName,
            args: params.args.join(' '),
            flags: params.flags,
            writer: params.writer,
          });
          return result || { ok: false, handled: false, output: [], error: 'Completions handler failed.' };
        };
      },
    });

    // Setup namespace
    this.register({
      id: 'setup',
      aliases: ['init'],
      summary: 'Launch Zavorth First Light guided onboarding wizard.',
      category: 'config',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'apply', description: 'Apply changes immediately', valueType: 'boolean' },
        { name: 'dry-run', description: 'Preview changes without saving', valueType: 'boolean' },
        { name: 'interactive', description: 'Run interactive wizard', valueType: 'boolean' },
      ],
      load: async () => {
        const { runZavorthSetupStudioCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/setup-studio/ZavorthSetupStudioCommand.ts');
        return async (params) => {
          const result = await runZavorthSetupStudioCommand({
            projectRoot: process.cwd(),
            args: params.args,
            json: params.flags.json,
          });
          params.writer.line(result.output);
          return { ok: result.exitCode === 0, handled: true, output: [result.output], error: result.exitCode !== 0 ? 'Setup failed' : null };
        };
      },
    });

    // Chat namespace (Terminal as a Channel)
    this.register({
      id: 'chat',
      summary: 'Start an interactive chat session using terminal as a native channel surface.',
      category: 'channels',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        { name: 'quiet', description: 'Suppress status messages and banners', valueType: 'boolean' },
        { name: 'session-id', description: 'Attach or resume a specific session ID', valueType: 'string' },
      ],
      load: async () => {
        const { handleZavorthChatChannelCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/chat/ZavorthChatChannelCommand.ts');
        return async (params) => handleZavorthChatChannelCommand(params);
      },
    });

    // Attach namespace (Omnichannel Continuity)
    this.register({
      id: 'attach',
      summary: 'Attach terminal to an existing channel session with live ledger sync.',
      category: 'channels',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthAttachCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/chat/ZavorthAttachCommand.ts');
        return async (params) => handleZavorthAttachCommand(params);
      },
    });

    // Skin namespace (theme SDK)
    this.register({
      id: 'skin',
      aliases: ['theme', 'skins'],
      summary: 'List, inspect, and apply terminal UI skins and themes.',
      category: 'core',
      jsonCapable: true,
      flags: [
        { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleZavorthSkinCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/theme/ZavorthSkinCommand.ts');
        return async (params) => handleZavorthSkinCommand(params);
      },
    });

    // Live namespaces mapped via live registry delegators
    const liveCommands: Array<{ id: string; aliases?: string[]; summary: string; category: string }> = [
      { id: 'actions', summary: 'List and execute governed actions and manage capability lifecycles', category: 'operations' },
      { id: 'atlas', summary: 'Explore capability atlas and catalog categorization', category: 'runtime' },
      { id: 'autonomy', summary: 'Manage quiet autonomy mode and background runs', category: 'operations' },
      { id: 'background', summary: 'Control background tasks and scheduled tasks', category: 'operations' },
      { id: 'backup', summary: 'Create and list system backup archives', category: 'system' },
      { id: 'board', aliases: ['taskboard'], summary: 'Inspect task boards and operational kanban', category: 'operations' },
      { id: 'certify', summary: 'Run system certification suites and contract audits', category: 'system' },
      { id: 'commitments', summary: 'Inspect commitments ledger and active SLAs', category: 'operations' },
      { id: 'config', summary: 'View and manage system configuration keys', category: 'config' },
      { id: 'cron', summary: 'Manage scheduled cron tasks and recurrence rules', category: 'operations' },
      { id: 'daily', summary: 'Daily operational summary and agent telemetry', category: 'operations' },
      { id: 'daemon', summary: 'Control background daemon processes and services', category: 'system' },
      { id: 'deploy', summary: 'Deploy 24/7 resident daemon on cloud or VPS hosts', category: 'operations' },
      { id: 'devices', summary: 'List and verify registered companion devices', category: 'system' },
      { id: 'directory', summary: 'Inspect workspace directory structures and manifests', category: 'runtime' },
      { id: 'dns', summary: 'Inspect network discovery and proxy status', category: 'system' },
      { id: 'docs', summary: 'Generate and serve system documentation', category: 'core' },
      { id: 'exec-policy', summary: 'Inspect and configure command execution policies', category: 'security' },
      { id: 'health', summary: 'Check health status across all runtime subsystems', category: 'system' },
      { id: 'goals', summary: 'Define, track, and execute autonomous agent goals', category: 'operations' },
      { id: 'hooks', summary: 'Inspect and configure lifecycle event hooks', category: 'runtime' },
      { id: 'host', summary: 'Inspect host environment and presence state', category: 'system' },
      { id: 'infer', summary: 'Run direct inference test queries against configured providers', category: 'ai' },
      { id: 'mcp', summary: 'Manage Model Context Protocol servers and client tool bridges', category: 'tools' },
      { id: 'memory', aliases: ['layered-memory'], summary: 'Inspect and manage layered cognitive memory store', category: 'runtime' },
      { id: 'message', summary: 'Send direct messages across registered channel gateways', category: 'channels' },
      { id: 'mnemos', summary: 'Query and maintain persistent memory indexes', category: 'runtime' },
      { id: 'workflows', aliases: ['workflow'], summary: 'Manage and trigger automated workflows and tasks', category: 'operations' },
      { id: 'learn', summary: 'Guided knowledge learning workflow', category: 'ai' },
      { id: 'tools', summary: 'Inspect available runtime tools and capabilities', category: 'tools' },
      { id: 'gateway', summary: 'Control gateway server and listener processes', category: 'channels' },
      { id: 'node', summary: 'Node host control and peer management', category: 'system' },
      { id: 'nodes', summary: 'List and inspect node cluster participants', category: 'system' },
      { id: 'pairing', summary: 'Manage device and client authentication pairing', category: 'security' },
      { id: 'plugins', aliases: ['plugin'], summary: 'Manage, install, develop, and verify plugins', category: 'plugins' },
      { id: 'proxy', summary: 'Proxy service status, capture, and debug', category: 'system' },
      { id: 'qr', summary: 'Render QR code for mobile client connection pairing', category: 'security' },
      { id: 'reset', summary: 'Reset local caches, transient state, and logs', category: 'system' },
      { id: 'sandbox', summary: 'Manage isolated sandboxed execution environments', category: 'security' },
      { id: 'satellite', summary: 'Satellite nodes management and telemetry', category: 'system' },
      { id: 'state', summary: 'Inspect and debug operational state stores', category: 'system' },
      { id: 'secrets', summary: 'Inspect secret storage status and rotation metadata', category: 'security' },
      { id: 'sessions', summary: 'Inspect active and historical conversation sessions', category: 'runtime' },
      { id: 'skills', aliases: ['skill'], summary: 'Discover, install, verify, and execute skills', category: 'skills' },
      { id: 'system', summary: 'Overall system diagnostic overview', category: 'system' },
      { id: 'swarm', summary: 'Manage multi-agent swarm task distribution', category: 'operations' },
      { id: 'tasks', aliases: ['task'], summary: 'Manage and trigger automated task workloads', category: 'operations' },
      { id: 'webhooks', summary: 'Manage inbound webhook receiver configurations', category: 'channels' },
      { id: 'xai', summary: 'Inspect explainability logs and model decision traces', category: 'ai' },
    ];

    for (const item of liveCommands) {
      this.register({
        id: item.id,
        aliases: item.aliases,
        summary: item.summary,
        category: item.category,
        jsonCapable: true,
        flags: [
          { name: 'json', description: 'Machine-readable output', valueType: 'boolean' },
        ],
        load: async () => {
          const { runZavorthLiveNamespaceCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliLiveNamespaces.ts');
          return async (params) => {
            const result = await runZavorthLiveNamespaceCommand({
              projectRoot: process.cwd(),
              command: params.commandName,
              args: params.args,
            });
            params.writer.line(result.output);
            return {
              ok: result.exitCode === 0,
              handled: true,
              output: [result.output],
              error: result.exitCode !== 0 ? `Command '${params.commandName}' failed.` : null,
            };
          };
        },
      });
    }

    this.register({
      id: 'widget',
      summary: 'Scaffold PrismUI HTML/CSS/JS widgets.',
      category: 'operations',
      jsonCapable: false,
      flags: [
        { name: 'name', description: 'Widget name identifier', valueType: 'string' },
        { name: 'template', description: 'Prism template ID', valueType: 'string' },
        { name: 'output', description: 'Output directory', valueType: 'string' },
        { name: 'global', description: 'Scaffold into canvas templates', valueType: 'boolean' },
      ],
      load: async () => {
        const { handleWidgetScaffoldCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/WidgetScaffoldCommand.ts');
        return handleWidgetScaffoldCommand;
      },
    });

    this.register({
      id: 'prompt',
      summary: 'Generate PrismUI system prompts and template guidelines.',
      category: 'operations',
      jsonCapable: true,
      flags: [
        { name: 'output', description: 'Output markdown or json file', valueType: 'string' },
        { name: 'templates', description: 'Filter templates (comma-separated)', valueType: 'string' },
        { name: 'format', description: 'Format (markdown | json)', valueType: 'string' },
      ],
      load: async () => {
        const { handlePromptGenerateCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/PromptGenerateCommand.ts');
        return handlePromptGenerateCommand;
      },
    });
  }
}
