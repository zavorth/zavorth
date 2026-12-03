export type DiscordCommandExposure = 'none' | 'minimal' | 'operator';
import { tService } from '../../../../i18n/services.js';
import { listChannelLocalCommandDeclarations } from '../commands/ChannelLocalCommandRegistry.js';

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

const SHARED_SURFACE_COMMAND_CONTRACT: SharedSurfaceCommandContractEntry[] = [
  {
    commandType: '/help',
    surfaceCommand: '/help',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'help',
    discordSlashVisibility: 'public',
    description: tService('contract.help_description'),
  },
  {
    commandType: '/commands',
    surfaceCommand: '/commands',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'commands',
    discordSlashVisibility: 'public',
    description: tService('contract.commands_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.commands_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/selfmod',
    surfaceCommand: '/selfmod',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'selfmod',
    discordSlashVisibility: 'operator',
    description: 'Self-modification plane: preview, goal preview and rollback of Zavorth changes.',
  },
  {
    commandType: '/provider-author',
    surfaceCommand: '/provider-author',
    handler: 'dispatcher',
    fallbackVisible: true,
    discordSlashName: 'provider-author',
    discordSlashVisibility: 'operator',
    description: 'Author, verify and submit a provider plugin for operator approval.',
  },
  {
    commandType: '/status',
    surfaceCommand: '/status',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'status',
    discordSlashVisibility: 'operator',
    description: tService('contract.status_description'),
  },
  {
    commandType: '/changes',
    surfaceCommand: '/changes',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'changes',
    discordSlashVisibility: 'operator',
    description: tService('contract.changes_description'),
  },
  {
    commandType: '/selfupdate',
    surfaceCommand: '/reload',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'reload',
    discordSlashVisibility: 'operator',
    description: tService('contract.selfupdate_description'),
    options: [
      {
        type: 'boolean',
        name: 'force',
        description: tService('contract.selfupdate_force_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/autorepair',
    surfaceCommand: '/autorepair',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'autorepair',
    discordSlashVisibility: 'operator',
    description: tService('contract.autorepair_description'),
    options: [
      {
        type: 'string',
        name: 'mode',
        description: tService('contract.autorepair_mode_description'),
        required: false,
        choices: [
          { name: tService('contract.choice_run'), value: 'run' },
          { name: 'status', value: 'status' },
        ],
      },
    ],
  },
  {
    commandType: '/task',
    surfaceCommand: '/task',
    handler: 'dispatcher',
    fallbackVisible: true,
    discordSlashName: 'task',
    discordSlashVisibility: 'public',
    description: tService('contract.task_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.task_input_description'),
        required: true,
      },
      {
        type: 'attachment',
        name: 'attachment',
        description: tService('contract.task_attachment_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/auto',
    surfaceCommand: '/auto',
    handler: 'dispatcher',
    fallbackVisible: true,
    discordSlashName: 'auto',
    discordSlashVisibility: 'public',
    description: tService('contract.auto_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.auto_input_description'),
        required: true,
      },
      {
        type: 'attachment',
        name: 'attachment',
        description: tService('contract.auto_attachment_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/plan',
    surfaceCommand: '/plan',
    handler: 'dispatcher',
    fallbackVisible: true,
    discordSlashName: 'plan',
    discordSlashVisibility: 'public',
    description: tService('contract.plan_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.plan_input_description'),
        required: true,
      },
      {
        type: 'attachment',
        name: 'attachment',
        description: tService('contract.plan_attachment_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/workflow',
    surfaceCommand: '/workflow',
    handler: 'dispatcher',
    fallbackVisible: false,
    discordSlashName: 'workflow',
    discordSlashVisibility: 'operator',
    description: tService('contract.workflow_description'),
    options: [
      {
        type: 'string',
        name: 'mode',
        description: tService('contract.workflow_mode_description'),
        required: true,
        choices: [
          { name: 'review', value: 'review' },
          { name: 'ship', value: 'ship' },
          { name: 'research', value: 'research' },
          { name: 'sdd', value: 'sdd' },
          { name: 'resume', value: 'resume' },
        ],
      },
      {
        type: 'string',
        name: 'input',
        description: tService('contract.workflow_input_description'),
        required: true,
      },
    ],
  },
  {
    commandType: '/dryrun',
    surfaceCommand: '/dryrun',
    handler: 'dispatcher',
    fallbackVisible: true,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/models',
    surfaceCommand: '/models',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'models',
    discordSlashVisibility: 'operator',
    description: tService('contract.models_description'),
  },
  {
    commandType: '/codexremote',
    surfaceCommand: '/codexremote',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.codexremote_description'),
  },
  {
    commandType: '/agmobile',
    surfaceCommand: '/agmobile',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.agmobile_description'),
  },
  {
    commandType: '/AIGateway',
    surfaceCommand: '/AIGateway',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.aigateway_description'),
  },
  {
    commandType: '/learning',
    surfaceCommand: '/learning',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description:
      'Learning plane candidates: list, approve 1, reject 1, promote 1, forget 1. Not skill drafts - use /learn.',
  },
  {
    commandType: '/memory',
    surfaceCommand: '/memory',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.memory_description'),
  },
  {
    commandType: '/teams',
    surfaceCommand: '/teams',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/tenants',
    surfaceCommand: '/tenants',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/gateway',
    surfaceCommand: '/gateway',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/tools',
    surfaceCommand: '/tools',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/knowledge',
    surfaceCommand: '/knowledge',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'knowledge',
    discordSlashVisibility: 'operator',
    description:
      'Learned knowledge hub: status, pack, recall (chat), facts (wiki), about you, workflows, consolidate preview.',
    options: [
      {
        type: 'string',
        name: 'action',
        description: 'status | pack <q> | recall <q> | facts <q> | about | workflows | consolidate',
        required: false,
      },
    ],
  },
  {
    commandType: '/learn',
    surfaceCommand: '/learn',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'learn',
    discordSlashVisibility: 'operator',
    description:
      'Skill drafts (experience loop): list, show 1, run 1, promote 1, forget 1. Not candidates - use /learning.',
    options: [
      {
        type: 'string',
        name: 'action',
        description: 'status | list | show 1 | run 1 | promote 1 [--dry-run] | promote-preview 1 | forget 1',
        required: false,
      },
    ],
  },
  {
    commandType: '/learn-skill',
    surfaceCommand: '/learn-skill',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'learn-skill',
    discordSlashVisibility: 'operator',
    description: tService('contract.learnskill_description'),
    options: [
      {
        type: 'string',
        name: 'source',
        description: tService('contract.learnskill_source_description'),
        required: true,
      },
    ],
  },
  {
    commandType: '/model',
    surfaceCommand: '/model',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'model',
    discordSlashVisibility: 'operator',
    description: tService('contract.model_description'),
    options: [
      {
        type: 'string',
        name: 'name',
        description: tService('contract.model_name_description'),
        required: false,
      },
      {
        type: 'string',
        name: 'provider',
        description: tService('contract.model_provider_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/strong',
    surfaceCommand: '/strong',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'strong',
    discordSlashVisibility: 'operator',
    description: tService('contract.strong_description'),
    options: [
      {
        type: 'string',
        name: 'mode',
        description: tService('contract.strong_mode_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/export',
    surfaceCommand: '/export',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'export',
    discordSlashVisibility: 'operator',
    description: tService('contract.export_description'),
    options: [
      {
        type: 'string',
        name: 'format',
        description: 'markdown | html | prompt',
        required: false,
      },
    ],
  },
  {
    commandType: '/consensus',
    surfaceCommand: '/consensus',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashName: 'consensus',
    discordSlashVisibility: 'operator',
    description:
      'Multi-model consensus using only your models (preview/status free; run opts into cost). Same as: zavorth consensus',
    options: [
      {
        type: 'string',
        name: 'input',
        description: 'preview | status | run <question> | save-profile --reviewer p:m ...',
        required: false,
      },
    ],
  },
  {
    commandType: '/skills',
    surfaceCommand: '/skills',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'skills',
    discordSlashVisibility: 'operator',
    description: tService('contract.skills_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.skills_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/agents',
    surfaceCommand: '/agents',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'agents',
    discordSlashVisibility: 'operator',
    description: tService('contract.agents_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.agents_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/vision',
    surfaceCommand: '/vision',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'vision',
    discordSlashVisibility: 'operator',
    description: tService('contract.vision_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.vision_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/computer',
    surfaceCommand: '/computer',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'computer',
    discordSlashVisibility: 'operator',
    description: tService('contract.computer_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.computer_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/device',
    surfaceCommand: '/device',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'device',
    discordSlashVisibility: 'operator',
    description: tService('contract.device_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.device_input_description'),
        required: false,
      },
    ],
  },
  {
    commandType: '/invoke',
    surfaceCommand: '/invoke',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashName: 'invoke',
    discordSlashVisibility: 'operator',
    description: tService('contract.invoke_description'),
    options: [
      {
        type: 'string',
        name: 'input',
        description: tService('contract.invoke_input_description'),
        required: true,
      },
    ],
  },
  {
    commandType: '/hooks',
    surfaceCommand: '/hooks',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/runtime',
    surfaceCommand: '/runtime',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/trust',
    surfaceCommand: '/trust',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.trust_description'),
  },
  {
    commandType: '/access',
    surfaceCommand: '/access',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.access_description'),
  },
  {
    commandType: '/bootstrap',
    surfaceCommand: '/bootstrap',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.bootstrap_description'),
  },
  {
    commandType: '/transports',
    surfaceCommand: '/transports',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/channels',
    surfaceCommand: '/channels',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/plugins',
    surfaceCommand: '/plugins',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/platform',
    surfaceCommand: '/platform',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/hub',
    surfaceCommand: '/hub',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.hub_description'),
  },
  {
    commandType: '/evals',
    surfaceCommand: '/evals',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.evals_description'),
  },
  {
    commandType: '/qa',
    surfaceCommand: '/qa',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.qa_description'),
  },
  {
    commandType: '/governance',
    surfaceCommand: '/governance',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.governance_description'),
  },
  {
    commandType: '/replayloop',
    surfaceCommand: '/replayloop',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.replayloop_description'),
  },
  {
    commandType: '/ecosystem',
    surfaceCommand: '/ecosystem',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.ecosystem_description'),
  },
  {
    commandType: '/fleet',
    surfaceCommand: '/fleet',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.fleet_description'),
  },
  {
    commandType: '/stability',
    surfaceCommand: '/stability',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.stability_description'),
  },
  {
    commandType: '/rolloutqa',
    surfaceCommand: '/rolloutqa',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.rolloutqa_description'),
  },
  {
    commandType: '/setupagent',
    surfaceCommand: '/setupagent',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.setupagent_description'),
  },
  {
    commandType: '/automations',
    surfaceCommand: '/automations',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.automations_description'),
  },
  {
    commandType: '/schedule',
    surfaceCommand: '/schedule',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.schedule_description'),
  },
  {
    commandType: '/schedules',
    surfaceCommand: '/schedules',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.schedules_description'),
  },
  {
    commandType: '/unschedule',
    surfaceCommand: '/unschedule',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.unschedule_description'),
  },
  {
    commandType: '/report',
    surfaceCommand: '/report',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.report_description'),
  },
  {
    commandType: '/watchmode',
    surfaceCommand: '/watchmode',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
    description: tService('contract.watchmode_description'),
  },
  {
    commandType: '/memoryplane',
    surfaceCommand: '/memoryplane',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/sessions',
    surfaceCommand: '/sessions',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/sessionhistory',
    surfaceCommand: '/sessionhistory',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/sessionsend',
    surfaceCommand: '/sessionsend',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/sessionspawn',
    surfaceCommand: '/sessionspawn',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/nodes',
    surfaceCommand: '/nodes',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/nodepair',
    surfaceCommand: '/nodepair',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/nodeinvoke',
    surfaceCommand: '/nodeinvoke',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/capabilities',
    surfaceCommand: '/capabilities',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/enable',
    surfaceCommand: '/enable',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/disable',
    surfaceCommand: '/disable',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/mode',
    surfaceCommand: '/mode',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/workspace',
    surfaceCommand: '/workspace',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/integrations',
    surfaceCommand: '/integrations',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/connect',
    surfaceCommand: '/connect',
    handler: 'shared-service',
    fallbackVisible: false,
    discordSlashVisibility: 'none',
  },
  {
    commandType: '/project',
    surfaceCommand: '/project',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashVisibility: 'none',
    description: 'Assign, list, or bind active session to a project workspace [list|<name>|personal|info]',
  },
  {
    commandType: '/advisor',
    surfaceCommand: '/advisor',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashVisibility: 'none',
    description: 'Escalate critical query to flagship advisor reasoning model [query]',
  },
  {
    commandType: '/outputstyle',
    surfaceCommand: '/outputstyle',
    handler: 'shared-service',
    fallbackVisible: true,
    discordSlashVisibility: 'none',
    description: 'Configure agent persona and response style [concise|senior|code_only|formal|explanatory|default]',
  },
];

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
 * Channel-scoped commands derived from each channel's own declaration in the
 * central channel-local command registry (plugin -> center direction). They
 * execute on their owning channel only, but stay visible to the whole agent
 * (command catalogs, CLI help, tool discovery) through this contract.
 *
 * Commands that already exist in the shared contract keep their shared entry:
 * the shared implementation serves every surface, and the owning channel uses
 * its native handler through dispatch precedence (channel router runs first).
 * There is never more than one registration per command type.
 *
 * The build is lazy: plugins register their declarations during the channel
 * scan, which happens after this module loads but before any consumer asks
 * for the contract.
 */
let channelLocalCommandContractCache: SharedSurfaceCommandContractEntry[] | null = null;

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
  for (const declaration of listChannelLocalCommandDeclarations()) {
    const surfaces = [declaration.surface];
    for (const binding of (declaration.privateBindings || [])) {
      if (sharedTypes.has(binding.command)) {
        continue;
      }
      entries.set(binding.command, scoped(binding.command, binding.description, surfaces));
    }
    for (const command of (declaration.bareCommands || [])) {
      if (!sharedTypes.has(command)) {
        entries.set(command, scoped(command, declaration.bareCommandDescription, surfaces));
      }
    }
    for (const binding of (declaration.groupAdminBindings || [])) {
      if (!sharedTypes.has(binding.command)) {
        entries.set(binding.command, scoped(binding.command, binding.description, surfaces));
      }
    }
  }
  return Array.from(entries.values());
}

export function getSharedSurfaceCommandContract(): SharedSurfaceCommandContractEntry[] {
  const channelLocal = (channelLocalCommandContractCache ??= buildChannelLocalContractEntries());
  return [...SHARED_SURFACE_COMMAND_CONTRACT, ...channelLocal].map((entry) => ({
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
    (entry) => entry.handler === 'shared-service' && entry.commandType === normalized,
  );
}

export function isSharedSurfaceDispatcherCommandType(commandType: string): boolean {
  const normalized = normalizeCommandType(commandType);
  return SHARED_SURFACE_COMMAND_CONTRACT.some(
    (entry) => entry.handler === 'dispatcher' && entry.commandType === normalized,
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

export function resetSharedSurfaceCommandContractCache(): void {
  channelLocalCommandContractCache = null;
}
