/**
 * Zavorth Command Registry — Single Source of Truth
 *
 * This is the ONLY place where commands are defined.
 * All surfaces (CLI, TUI, Desktop, Web, Channels, ACP, Legacy) consume this registry.
 * Zero hardcoded command lists anywhere else.
 */

export type Surface = 'cli' | 'tui' | 'desktop' | 'web' | 'channel' | 'acp';

export interface SubcommandMetadata {
  name: string;
  description: string;
  builder?: (yargs: any) => any; // optional, CLI only
  handlerToken: string; // e.g. "chat.oneshot" — resolved at composition root
}

export interface CommandMetadata {
  name: string;                    // "chat"
  description: string;             // "Interactive chat with agent"
  aliases: string[];               // ["c"] — useful shortcuts only
  slashAlias: string;              // "/chat" — for TUI
  category: string;                // "agent" | "task" | "memory" | "provider" | "channel" | "govern" | "config" | "plugin" | "session" | "system" | "help"
  subcommands: SubcommandMetadata[];
  domainServiceToken: string;      // "AgentRuntimeService" — resolved at composition root
  handlerToken: string;            // "chat.oneshot" — resolved at composition root
  isNative: boolean;               // true = implemented in Code CLI
  surfaces: Surface[];             // where this command is available
}

/** SINGLE SOURCE OF TRUTH — ADD COMMANDS HERE, WORKS EVERYWHERE */
export const COMMAND_REGISTRY: readonly CommandMetadata[] = [
  {
    name: 'chat',
    description: 'Interactive chat with agent (REPL) or one-shot',
    aliases: ['c'],
    slashAlias: '/chat',
    category: 'agent',
    isNative: true,
    domainServiceToken: 'AgentRuntimeService',
    handlerToken: 'chat.oneshot',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'oneshot', description: 'Single question, no REPL', builder: (y) => y.option('model', { type: 'string' }).positional('prompt', { type: 'string' }), handlerToken: 'chat.oneshot' },
    ],
  },
  {
    name: 'task',
    description: 'Task/kanban management',
    aliases: ['t'],
    slashAlias: '/task',
    category: 'task',
    isNative: true,
    domainServiceToken: 'TaskStore',
    handlerToken: 'task',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'list', description: 'List tasks', handlerToken: 'task.list' },
      { name: 'create', description: 'Create task', builder: (y: any) => y.positional('title', { type: 'string' }), handlerToken: 'task.create' },
      { name: 'done', description: 'Mark task done', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'task.done' },
      { name: 'cancel', description: 'Cancel task', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'task.cancel' },
      { name: 'retry', description: 'Retry task', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'task.retry' },
      { name: 'defer', description: 'Defer task', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'task.defer' },
    ],
  },
  {
    name: 'provider',
    description: 'Provider management',
    aliases: ['p'],
    slashAlias: '/provider',
    category: 'provider',
    isNative: true,
    domainServiceToken: 'ProviderPort',
    handlerToken: 'provider',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'list', description: 'List providers', handlerToken: 'provider.list' },
      { name: 'add', description: 'Add provider', builder: (y: any) => y.positional('name', { type: 'string' }).option('key', { type: 'string' }), handlerToken: 'provider.add' },
      { name: 'models', description: 'List models', handlerToken: 'provider.models' },
      { name: 'remove', description: 'Remove provider', builder: (y: any) => y.positional('name', { type: 'string' }), handlerToken: 'provider.remove' },
      { name: 'doctor', description: 'Check provider health', handlerToken: 'provider.doctor' },
    ],
  },
  {
    name: 'session',
    description: 'Session management',
    aliases: ['s'],
    slashAlias: '/session',
    category: 'session',
    isNative: true,
    domainServiceToken: 'SessionStore',
    handlerToken: 'session',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'list', description: 'List sessions', handlerToken: 'session.list' },
      { name: 'resume', description: 'Resume session', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'session.resume' },
      { name: 'fork', description: 'Fork session', builder: (y: any) => y.option('turn', { type: 'number' }), handlerToken: 'session.fork' },
      { name: 'close', description: 'Close session', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'session.close' },
      { name: 'timeline', description: 'Show session timeline', handlerToken: 'session.timeline' },
      { name: 'checkpoint', description: 'Manage checkpoints', handlerToken: 'session.checkpoint' },
    ],
  },
  {
    name: 'config',
    description: 'Configuration management',
    aliases: [],
    slashAlias: '/config',
    category: 'config',
    isNative: true,
    domainServiceToken: 'ConfigStore',
    handlerToken: 'config',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'get', description: 'Get config value', builder: (y: any) => y.positional('key', { type: 'string' }), handlerToken: 'config.get' },
      { name: 'set', description: 'Set config value', builder: (y: any) => y.positional('key', { type: 'string' }).positional('value', { type: 'string' }), handlerToken: 'config.set' },
      { name: 'locale', description: 'Manage locale', handlerToken: 'config.locale' },
      { name: 'completions', description: 'Manage completions', handlerToken: 'config.completions' },
      { name: 'skin', description: 'Manage skin/theme', handlerToken: 'config.skin' },
      { name: 'doctor', description: 'Run diagnostics', handlerToken: 'config.doctor' },
    ],
  },
  {
    name: 'doctor',
    description: 'System diagnostics',
    aliases: [],
    slashAlias: '/doctor',
    category: 'system',
    isNative: true,
    domainServiceToken: 'UnifiedDoctorService',
    handlerToken: 'doctor',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'fix', description: 'Auto-fix issues', builder: (y: any) => y.option('fix', { type: 'boolean' }), handlerToken: 'doctor.fix' },
      { name: 'json', description: 'JSON output', builder: (y: any) => y.option('json', { type: 'boolean' }), handlerToken: 'doctor.json' },
    ],
  },
  // Slash-only commands (no CLI entry)
  {
    name: 'model',
    description: 'Switch model',
    aliases: [],
    slashAlias: '/model',
    category: 'agent',
    isNative: false,
    domainServiceToken: 'ModelSelector',
    handlerToken: 'model',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
  {
    name: 'variant',
    description: 'Reasoning effort variant',
    aliases: [],
    slashAlias: '/variant',
    category: 'agent',
    isNative: false,
    domainServiceToken: 'VariantSelector',
    handlerToken: 'variant',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
  {
    name: 'thinking',
    description: 'Toggle reasoning stream',
    aliases: [],
    slashAlias: '/thinking',
    category: 'agent',
    isNative: false,
    domainServiceToken: 'ThinkingToggle',
    handlerToken: 'thinking',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
  {
    name: 'compact',
    description: 'Compact context',
    aliases: [],
    slashAlias: '/compact',
    category: 'agent',
    isNative: false,
    domainServiceToken: 'CompactionService',
    handlerToken: 'compact',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'run', description: 'Run compaction now', handlerToken: 'compact.run' },
    ],
  },
  {
    name: 'fork',
    description: 'Fork session',
    aliases: [],
    slashAlias: '/fork',
    category: 'session',
    isNative: false,
    domainServiceToken: 'SessionForkService',
    handlerToken: 'fork',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'turn', description: 'Fork from turn', builder: (y: any) => y.option('turn', { type: 'number' }), handlerToken: 'fork.turn' },
      { name: 'timeline', description: 'Show timeline', handlerToken: 'fork.timeline' },
    ],
  },
  {
    name: 'lsp',
    description: 'LSP status/check',
    aliases: [],
    slashAlias: '/lsp',
    category: 'system',
    isNative: false,
    domainServiceToken: 'LSPManager',
    handlerToken: 'lsp',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'check', description: 'Check file/workspace', builder: (y: any) => y.positional('file', { type: 'string' }).optional(), handlerToken: 'lsp.check' },
    ],
  },
  {
    name: 'notify',
    description: 'Notification chimes',
    aliases: [],
    slashAlias: '/notify',
    category: 'system',
    isNative: false,
    domainServiceToken: 'NotificationService',
    handlerToken: 'notify',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'on', description: 'Enable', handlerToken: 'notify.on' },
      { name: 'off', description: 'Disable', handlerToken: 'notify.off' },
      { name: 'test', description: 'Test chime', handlerToken: 'notify.test' },
    ],
  },
  {
    name: 'undo',
    description: 'Rollback checkpoint',
    aliases: [],
    slashAlias: '/undo',
    category: 'session',
    isNative: false,
    domainServiceToken: 'CheckpointService',
    handlerToken: 'undo',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
  {
    name: 'checkpoint',
    description: 'Manage checkpoints',
    aliases: [],
    slashAlias: '/checkpoint',
    category: 'session',
    isNative: false,
    domainServiceToken: 'CheckpointService',
    handlerToken: 'checkpoint',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [
      { name: 'list', description: 'List checkpoints', handlerToken: 'checkpoint.list' },
      { name: 'restore', description: 'Restore checkpoint', builder: (y: any) => y.positional('id', { type: 'string' }), handlerToken: 'checkpoint.restore' },
    ],
  },
  {
    name: 'help',
    description: 'Unified help palette',
    aliases: [],
    slashAlias: '/help',
    category: 'help',
    isNative: true,
    domainServiceToken: 'HelpService',
    handlerToken: 'help',
    surfaces: ['cli', 'tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
  {
    name: 'clear',
    description: 'Clear session / new conversation',
    aliases: [],
    slashAlias: '/clear',
    category: 'session',
    isNative: false,
    domainServiceToken: 'SessionStore',
    handlerToken: 'clear',
    surfaces: ['tui', 'desktop', 'web', 'channel', 'acp'],
    subcommands: [],
  },
] as const;

/** PURE HELPERS — ZERO SIDE EFFECTS, ZERO I/O, ZERO FRAMEWORK DEPS */
export function getCommand(name: string): CommandMetadata | undefined {
  const normalized = name.toLowerCase();
  return COMMAND_REGISTRY.find(
    (c) => c.name === normalized || c.aliases.includes(normalized) || c.slashAlias === `/${normalized}`
  );
}

export function getCommandsByCategory(category: string): readonly CommandMetadata[] {
  return COMMAND_REGISTRY.filter((c) => c.category === category);
}

export function getSlashCommands(): readonly string[] {
  return COMMAND_REGISTRY.filter((c) => c.slashAlias).map((c) => c.slashAlias);
}

export function getCLICommands(): readonly string[] {
  return COMMAND_REGISTRY.filter((c) => c.isNative).map((c) => c.name);
}

export function getCommandsForSurface(surface: Surface): readonly CommandMetadata[] {
  return COMMAND_REGISTRY.filter((c) => c.surfaces.includes(surface));
}

export function getAllCommands(): readonly CommandMetadata[] {
  return COMMAND_REGISTRY;
}