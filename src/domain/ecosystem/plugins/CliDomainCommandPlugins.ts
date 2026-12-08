import type {
  CommandExecutionResult,
  CommandParameterSchema,
  UniversalCommandDescriptor,
} from '../../../contracts/commands/UniversalCommandContract.js';
import type { RuntimeAgentToolGroup } from '../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import type { KernelCommandLike } from './BackendPluginKernelBridges.js';
import { registerMigratedSlashCommandPlugin } from './SlashCommandKernelPlugins.js';
import { globalCommandRegistry } from '../../execution/infrastructure/commands/UniversalCommandRegistry.js';

export interface CliDomainCommandHandlers {
  readonly listModels?: (filter?: string) => string;
  readonly inspectPlugins?: () => string;
  readonly getOutputStyle?: (style?: string) => string;
  readonly listSessions?: (args?: string) => string;
  readonly inspectMemory?: (args?: string) => string;
  readonly listSkills?: (args?: string) => string;
  readonly listTools?: (args?: string) => string;
  readonly runDoctor?: () => string;
  readonly runCompact?: (args?: string) => string;
  readonly inspectConfig?: (args?: string) => string;
  readonly setThinking?: (args?: string) => string;
  readonly listVariants?: (args?: string) => string;
  readonly resumeSession?: (args?: string) => string;
  readonly forkSession?: (args?: string) => string;
  readonly runUndo?: (args?: string) => string;
  readonly runCheckpoint?: (args?: string) => string;
  readonly runSearch?: (args?: string) => string;
  readonly runWorkflow?: (args?: string) => string;
  readonly runSwarm?: (args?: string) => string;
  readonly runBrief?: (args?: string) => string;
  readonly resetSession?: (args?: string) => string;
  readonly inspectLsp?: (args?: string) => string;
}

let boundCliHandlers: CliDomainCommandHandlers = {};

/**
 * Binds live CLI surface handlers into the pluginized command descriptors without
 * introducing circular imports between domain/ecosystem and presentation/cli.
 */
export function bindCoreCliCommandHandlers(handlers: CliDomainCommandHandlers): void {
  boundCliHandlers = { ...boundCliHandlers, ...handlers };
}

export function resetBoundCoreCliCommandHandlersForTests(): void {
  boundCliHandlers = {};
}

interface CliCommandSpec {
  readonly id: string;
  readonly name: string;
  readonly toolName: string;
  readonly description: string;
  readonly slashAliases: readonly string[];
  readonly group: RuntimeAgentToolGroup;
  readonly handlerKey: keyof CliDomainCommandHandlers;
  readonly argDescription?: string;
  readonly fallback: (arg?: string) => string;
}

const CLI_COMMAND_SPECS: readonly CliCommandSpec[] = [
  {
    id: 'plugin.models',
    name: 'Models',
    toolName: 'plugin_cli_models',
    description: 'List or filter available LLM models through the unified plugin kernel.',
    slashAliases: ['models', 'model'],
    group: 'general',
    handlerKey: 'listModels',
    argDescription: 'Optional model filter.',
    fallback: (filter) => `Model catalog query${filter ? ` (${filter})` : ''} handled by plugin.models.`,
  },
  {
    id: 'plugin.plugins',
    name: 'Plugins',
    toolName: 'plugin_cli_plugins',
    description: 'Inspect active plugins in ZavorthPluginKernel.',
    slashAliases: ['plugins', 'plugin'],
    group: 'general',
    handlerKey: 'inspectPlugins',
    fallback: () => JSON.stringify(getSharedZavorthPluginKernel().snapshot(), null, 2),
  },
  {
    id: 'plugin.output-style',
    name: 'Output Style',
    toolName: 'plugin_cli_output_style',
    description: 'Configure or inspect active output style via plugin.',
    slashAliases: ['output_style', 'output-style'],
    group: 'general',
    handlerKey: 'getOutputStyle',
    argDescription: 'Optional output style name.',
    fallback: (style) => `Output style${style ? ` set to "${style}"` : ' inspected'} via plugin.output-style.`,
  },
  {
    id: 'plugin.session',
    name: 'Session',
    toolName: 'plugin_cli_session',
    description: 'Inspect or switch active sessions through the unified plugin kernel.',
    slashAliases: ['sessions', 'session'],
    group: 'general',
    handlerKey: 'listSessions',
    argDescription: 'Session arguments.',
    fallback: (arg) => `Session command${arg ? ` (${arg})` : ''} handled by plugin.session.`,
  },
  {
    id: 'plugin.memory',
    name: 'Memory',
    toolName: 'plugin_cli_memory',
    description: 'Inspect or query memory engine through the unified plugin kernel.',
    slashAliases: ['memory'],
    group: 'memory',
    handlerKey: 'inspectMemory',
    argDescription: 'Memory arguments.',
    fallback: (arg) => `Memory command${arg ? ` (${arg})` : ''} handled by plugin.memory.`,
  },
  {
    id: 'plugin.skills',
    name: 'Skills',
    toolName: 'plugin_cli_skills',
    description: 'List installed skills through the unified plugin kernel.',
    slashAliases: ['skills'],
    group: 'workspace',
    handlerKey: 'listSkills',
    argDescription: 'Skills filter.',
    fallback: (arg) => `Skills command${arg ? ` (${arg})` : ''} handled by plugin.skills.`,
  },
  {
    id: 'plugin.tools',
    name: 'Tools',
    toolName: 'plugin_cli_tools',
    description: 'List available tools through the unified plugin kernel.',
    slashAliases: ['tools'],
    group: 'workspace',
    handlerKey: 'listTools',
    argDescription: 'Tools filter.',
    fallback: (arg) => `Tools command${arg ? ` (${arg})` : ''} handled by plugin.tools.`,
  },
  {
    id: 'plugin.doctor',
    name: 'Doctor',
    toolName: 'plugin_cli_doctor',
    description: 'Run unified system diagnostics through the plugin kernel.',
    slashAliases: ['doctor'],
    group: 'general',
    handlerKey: 'runDoctor',
    fallback: () => 'Diagnostics handled by plugin.doctor.',
  },
  {
    id: 'plugin.compact',
    name: 'Compact',
    toolName: 'plugin_cli_compact',
    description: 'Trigger context compaction through the unified plugin kernel.',
    slashAliases: ['compact', 'compaction'],
    group: 'general',
    handlerKey: 'runCompact',
    argDescription: 'Compaction arguments.',
    fallback: (arg) => `Compaction${arg ? ` (${arg})` : ''} handled by plugin.compact.`,
  },
  {
    id: 'plugin.config',
    name: 'Config',
    toolName: 'plugin_cli_config',
    description: 'Inspect or update configuration through the unified plugin kernel.',
    slashAliases: ['config'],
    group: 'general',
    handlerKey: 'inspectConfig',
    argDescription: 'Config arguments.',
    fallback: (arg) => `Config command${arg ? ` (${arg})` : ''} handled by plugin.config.`,
  },
  {
    id: 'plugin.think',
    name: 'Thinking',
    toolName: 'plugin_cli_think',
    description: 'Configure thinking/reasoning effort via plugin.',
    slashAliases: ['thinking', 'think'],
    group: 'general',
    handlerKey: 'setThinking',
    argDescription: 'Thinking level.',
    fallback: (arg) => `Thinking${arg ? ` (${arg})` : ''} handled by plugin.think.`,
  },
  {
    id: 'plugin.variants',
    name: 'Variants',
    toolName: 'plugin_cli_variants',
    description: 'List or select model variants via plugin.',
    slashAliases: ['variants', 'variant'],
    group: 'general',
    handlerKey: 'listVariants',
    argDescription: 'Variant name.',
    fallback: (arg) => `Variants${arg ? ` (${arg})` : ''} handled by plugin.variants.`,
  },
  {
    id: 'plugin.resume',
    name: 'Resume',
    toolName: 'plugin_cli_resume',
    description: 'Resume a previous session via plugin.',
    slashAliases: ['resume'],
    group: 'general',
    handlerKey: 'resumeSession',
    argDescription: 'Session id.',
    fallback: (arg) => `Resume${arg ? ` (${arg})` : ''} handled by plugin.resume.`,
  },
  {
    id: 'plugin.fork',
    name: 'Fork',
    toolName: 'plugin_cli_fork',
    description: 'Fork active conversation via plugin.',
    slashAliases: ['fork'],
    group: 'general',
    handlerKey: 'forkSession',
    argDescription: 'Fork label.',
    fallback: (arg) => `Fork${arg ? ` (${arg})` : ''} handled by plugin.fork.`,
  },
  {
    id: 'plugin.undo',
    name: 'Undo',
    toolName: 'plugin_cli_undo',
    description: 'Undo last workspace mutation via plugin.',
    slashAliases: ['undo'],
    group: 'workspace',
    handlerKey: 'runUndo',
    argDescription: 'Undo arguments.',
    fallback: (arg) => `Undo${arg ? ` (${arg})` : ''} handled by plugin.undo.`,
  },
  {
    id: 'plugin.checkpoint',
    name: 'Checkpoint',
    toolName: 'plugin_cli_checkpoint',
    description: 'Create or restore workspace checkpoint via plugin.',
    slashAliases: ['checkpoint'],
    group: 'workspace',
    handlerKey: 'runCheckpoint',
    argDescription: 'Checkpoint arguments.',
    fallback: (arg) => `Checkpoint${arg ? ` (${arg})` : ''} handled by plugin.checkpoint.`,
  },
  {
    id: 'plugin.search',
    name: 'Search',
    toolName: 'plugin_cli_search',
    description: 'Search workspace or history via plugin.',
    slashAliases: ['search', 'find'],
    group: 'workspace',
    handlerKey: 'runSearch',
    argDescription: 'Search query.',
    fallback: (arg) => `Search${arg ? ` (${arg})` : ''} handled by plugin.search.`,
  },
  {
    id: 'plugin.workflow',
    name: 'Workflow',
    toolName: 'plugin_cli_workflow',
    description: 'Run or inspect macro workflows via plugin.',
    slashAliases: ['macro', 'workflow'],
    group: 'general',
    handlerKey: 'runWorkflow',
    argDescription: 'Workflow arguments.',
    fallback: (arg) => `Workflow${arg ? ` (${arg})` : ''} handled by plugin.workflow.`,
  },
  {
    id: 'plugin.swarm',
    name: 'Swarm',
    toolName: 'plugin_cli_swarm',
    description: 'Coordinate swarm teamwork via plugin.',
    slashAliases: ['swarm', 'teamwork'],
    group: 'general',
    handlerKey: 'runSwarm',
    argDescription: 'Swarm arguments.',
    fallback: (arg) => `Swarm${arg ? ` (${arg})` : ''} handled by plugin.swarm.`,
  },
  {
    id: 'plugin.brief',
    name: 'Brief',
    toolName: 'plugin_cli_brief',
    description: 'Generate morning/status brief via plugin.',
    slashAliases: ['brief', 'morning_brief'],
    group: 'general',
    handlerKey: 'runBrief',
    argDescription: 'Brief arguments.',
    fallback: (arg) => `Brief${arg ? ` (${arg})` : ''} handled by plugin.brief.`,
  },
  {
    id: 'plugin.new',
    name: 'New Session',
    toolName: 'plugin_cli_new',
    description: 'Start a fresh session via plugin.',
    slashAliases: ['new', 'clear', 'reset'],
    group: 'general',
    handlerKey: 'resetSession',
    argDescription: 'Reset arguments.',
    fallback: (arg) => `New session${arg ? ` (${arg})` : ''} handled by plugin.new.`,
  },
  {
    id: 'plugin.lsp',
    name: 'LSP',
    toolName: 'plugin_cli_lsp',
    description: 'Inspect language server diagnostics via plugin.',
    slashAliases: ['lsp'],
    group: 'workspace',
    handlerKey: 'inspectLsp',
    argDescription: 'LSP arguments.',
    fallback: (arg) => `LSP${arg ? ` (${arg})` : ''} handled by plugin.lsp.`,
  },
];

function buildDescriptorFromSpec(
  spec: CliCommandSpec,
  handlers: CliDomainCommandHandlers,
): UniversalCommandDescriptor {
  const parameters: CommandParameterSchema | undefined = spec.argDescription
    ? {
        type: 'object',
        properties: {
          args: {
            type: 'string',
            description: spec.argDescription,
          },
        },
      }
    : undefined;

  return {
    id: spec.id,
    name: spec.name,
    toolName: spec.toolName,
    description: spec.description,
    slashAliases: spec.slashAliases,
    group: spec.group,
    riskLevel: 'read_only',
    requiresApproval: false,
    ...(parameters ? { parameters } : {}),
    execute: async (args): Promise<CommandExecutionResult<string>> => {
      const argText = typeof args.args === 'string' && args.args.trim() ? args.args.trim() : undefined;
      const fn = handlers[spec.handlerKey] ?? boundCliHandlers[spec.handlerKey];
      const output = fn ? fn(argText) : spec.fallback(argText);
      return {
        success: true,
        message: output,
        formattedOutput: output,
        data: output,
      };
    },
  };
}

/**
 * Creates UniversalCommandDescriptors (`plugin.*`) for core CLI slash commands
 * so they execute as first-class reversible plugins inside ZavorthPluginKernel.
 */
export function buildCoreCliDomainCommandDescriptors(
  handlers: CliDomainCommandHandlers = {},
): readonly UniversalCommandDescriptor[] {
  return CLI_COMMAND_SPECS.map((spec) => buildDescriptorFromSpec(spec, handlers));
}

/**
 * Registers the core CLI domain slash-command plugins into ZavorthPluginKernel
 * and UniversalCommandRegistry with reversible teardown.
 */
export function registerCoreCliDomainCommandPlugins(
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  registry: {
    register(descriptor: KernelCommandLike): void;
    unregister(commandId: string): boolean;
  } = globalCommandRegistry,
  handlers: CliDomainCommandHandlers = {},
): () => void {
  const descriptors = buildCoreCliDomainCommandDescriptors(handlers);
  const disposers = descriptors.map((descriptor) =>
    registerMigratedSlashCommandPlugin(descriptor, kernel, registry),
  );

  return () => {
    for (const dispose of disposers.splice(0).reverse()) {
      dispose();
    }
  };
}
