import type { ZavorthPaletteEntry, ZavorthPaletteCategory } from './ZavorthPaletteEntry.js';
import { fuzzySearchPalette } from './ZavorthPaletteFuzzyMatcher.js';
import { buildTerminalShellCommandRegistry } from '../ZavorthCliTerminalShell.js';
import { CHANNEL_IDS } from '../../../domain/channels/catalog/ChannelIdentifiers.js';

type EntryRegistrar = {
  register: (entry: ZavorthPaletteEntry) => void;
};

let globalCatalog: ZavorthPaletteCategory[] = [];
let globalEntries: ZavorthPaletteEntry[] = [];

function rebuildFlat(): void {
  globalEntries = globalCatalog.flatMap((cat) => cat.entries);
}

export function createPaletteCategory(name: string): EntryRegistrar {
  const category: ZavorthPaletteCategory = { name, entries: [] };
  globalCatalog.push(category);
  const registrar: EntryRegistrar = {
    register: (entry: ZavorthPaletteEntry) => {
      category.entries.push(entry);
      globalEntries.push(entry);
    },
  };
  return registrar;
}

let terminalCommandsSynced = false;

export function resetPaletteCatalog(): void {
  globalCatalog = [];
  globalEntries = [];
  terminalCommandsSynced = false;
  buildDefaultPalette();
}

export function buildDefaultPalette(): void {
  globalCatalog = [];
  globalEntries = [];

  const conversations = createPaletteCategory('Conversations');
  conversations.register({
    id: 'chat-new', command: '/new', title: 'New conversation',
    category: 'Conversations', keywords: ['chat', 'start', 'fresh'],
    suggested: true,
    invoke: () => { process.stdout.write('/new\n'); },
  });
  conversations.register({
    id: 'chat-continue', command: '/continue', title: 'Continue last run',
    category: 'Conversations', keywords: ['resume', 'last'],
    invoke: () => { process.stdout.write('/continue\n'); },
  });
  conversations.register({
    id: 'chat-steer', command: '/steer', title: 'Send live steering directive',
    description: 'Send a guidance instruction to the active run in real-time',
    category: 'Conversations', keywords: ['guide', 'redirect', 'nudge'],
    invoke: () => { process.stdout.write('/steer '); },
  });

  const run = createPaletteCategory('Run & Task');
  run.register({
    id: 'run', command: 'run', title: 'Run a task or request',
    description: 'Execute a natural-language task via the agent runtime',
    category: 'Run & Task', keywords: ['task', 'execute', 'do'],
    suggested: true,
    invoke: () => { process.stdout.write('run '); },
  });
  run.register({
    id: 'task', command: 'task', title: 'Create a managed task',
    description: 'Create an autonomous managed task with approval lifecycle',
    category: 'Run & Task', keywords: ['managed', 'auto', 'approval'],
    invoke: () => { process.stdout.write('task '); },
  });
  run.register({
    id: 'loop', command: 'loop', title: 'Start an autonomous loop',
    description: 'Run a closed-loop autonomous session with optional --auto or --grill',
    category: 'Run & Task', keywords: ['auto', 'grill', 'autonomous'],
    invoke: () => { process.stdout.write('loop '); },
  });

  const setup = createPaletteCategory('Setup & Config');
  setup.register({
    id: 'setup', command: 'setup', title: 'Zavorth Setup Wizard',
    description: 'Interactive first-run setup: profile, providers, workspace',
    category: 'Setup & Config', keywords: ['init', 'install', 'configure', 'first-run'],
    suggested: true,
    invoke: () => { process.stdout.write('setup\n'); },
  });
  setup.register({
    id: 'doctor', command: 'doctor', title: 'Run system diagnostics',
    description: 'Check provider, sandbox, workspace and gateway readiness',
    category: 'Setup & Config', keywords: ['diagnostics', 'check', 'health', 'status'],
    invoke: () => { process.stdout.write('doctor --simple\n'); },
  });
  setup.register({
    id: 'config', command: 'config', title: 'Managed configuration',
    description: 'View or modify Zavorth settings via guided interface',
    category: 'Setup & Config', keywords: ['settings', 'preferences', 'configure'],
    invoke: () => { process.stdout.write('config\n'); },
  });
  setup.register({
    id: 'theme', command: 'theme', title: 'Change theme',
    description: 'Switch between visual themes for the CLI',
    category: 'Setup & Config', keywords: ['appearance', 'colors', 'dark', 'light'],
    invoke: () => { process.stdout.write('theme\n'); },
  });
  setup.register({
    id: 'palette', command: 'palette', title: 'Command palette',
    description: 'Search and run any command (Ctrl+K)',
    category: 'Setup & Config', keywords: ['search', 'find', 'command'],
    invoke: () => { process.stdout.write('palette\n'); },
  });

  const workspace = createPaletteCategory('Workspace');
  workspace.register({
    id: 'workspace-status', command: 'workspace status', title: 'Workspace status',
    description: 'Show current workspace state, files and health',
    category: 'Workspace', keywords: ['project', 'repo', 'status'],
    invoke: () => { process.stdout.write('workspace status\n'); },
  });
  workspace.register({
    id: 'workspace-init', command: 'workspace init', title: 'Initialize workspace',
    description: 'Set up zavorth workspace in current directory',
    category: 'Workspace', keywords: ['init', 'project', 'repo'],
    invoke: () => { process.stdout.write('workspace init\n'); },
  });
  workspace.register({
    id: 'workspace-doctor', command: 'workspace doctor', title: 'Workspace diagnostics',
    description: 'Check workspace configuration and readiness',
    category: 'Workspace', keywords: ['diagnostics', 'check'],
    invoke: () => { process.stdout.write('workspace doctor\n'); },
  });

  const providers = createPaletteCategory('Providers & Models');
  providers.register({
    id: 'providers', command: 'providers', title: 'List providers',
    description: 'View all configured model providers',
    category: 'Providers & Models', keywords: ['models', 'llm', 'ai'],
    invoke: () => { process.stdout.write('providers\n'); },
  });
  providers.register({
    id: 'providers-test', command: 'providers test', title: 'Test a provider',
    description: 'Run a live probe against a specific provider',
    category: 'Providers & Models', keywords: ['probe', 'check', 'connectivity'],
    invoke: () => { process.stdout.write('providers test '); },
  });

  const sessions = createPaletteCategory('Sessions');
  sessions.register({
    id: 'sessions', command: 'sessions', title: 'List sessions',
    description: 'Show all active and recent sessions',
    category: 'Sessions', keywords: ['history', 'list', 'active'],
    invoke: () => { process.stdout.write('sessions\n'); },
  });
  sessions.register({
    id: 'sessions-send', command: 'sessions send', title: 'Send to session',
    description: 'Send a message to an existing session',
    category: 'Sessions', keywords: ['message', 'post'],
    invoke: () => { process.stdout.write('sessions send '); },
  });
  sessions.register({
    id: 'sessions-spawn', command: 'sessions spawn', title: 'Spawn new session',
    description: 'Create a new parallel session',
    category: 'Sessions', keywords: ['new', 'spawn', 'parallel'],
    invoke: () => { process.stdout.write('sessions spawn\n'); },
  });

  const skills = createPaletteCategory('Skills & Agents');
  skills.register({
    id: 'skills', command: 'skills', title: 'List and manage skills',
    description: 'Browse, import, search installed skills',
    category: 'Skills & Agents', keywords: ['abilities', 'plugins'],
    invoke: () => { process.stdout.write('skills\n'); },
  });
  skills.register({
    id: 'agents', command: 'agents', title: 'Manage subagents',
    description: 'Spawn, list, cancel subagents',
    category: 'Skills & Agents', keywords: ['subagents', 'spawn', 'workers'],
    invoke: () => { process.stdout.write('agents\n'); },
  });

  const channels = createPaletteCategory('Channels');
  channels.register({
    id: 'channels', command: 'channels', title: 'Channel mesh status',
    description: 'Show status of all communication channels',
    category: 'Channels', keywords: [CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'whatsapp', 'web'],
    invoke: () => { process.stdout.write('channels\n'); },
  });

  const system = createPaletteCategory('System');
  system.register({
    id: 'context', command: 'context', title: 'Show context snapshot',
    description: 'Display current runtime context',
    category: 'System', keywords: ['snapshot', 'state'],
    invoke: () => { process.stdout.write('context\n'); },
  });
  system.register({
    id: 'help', command: 'help', title: 'Show help',
    description: 'Display CLI help and command reference',
    category: 'System', keywords: ['guide', 'manual'],
    suggested: true,
    invoke: () => { process.stdout.write('help\n'); },
  });
  system.register({
    id: 'quit', command: 'quit', title: 'Exit Zavorth CLI',
    description: 'Quit the CLI session',
    category: 'System', keywords: ['exit', 'close', 'bye'],
    suggested: true,
    invoke: () => { process.stdout.write('quit\n'); },
  });
  system.register({
    id: 'pager', command: 'pager', title: 'Open pager',
    description: 'Open a paginated view of buffered output',
    category: 'System', keywords: ['buffer', 'scroll', 'paginate'],
    invoke: () => { process.stdout.write('pager\n'); },
  });
  system.register({
    id: 'memory', command: 'memory', title: 'Memory plane status',
    description: 'View memory subsystem health and metrics',
    category: 'System', keywords: ['memory', 'recall', 'plane'],
    invoke: () => { process.stdout.write('memory\n'); },
  });
  system.register({
    id: 'nodes', command: 'nodes', title: 'Node mesh status',
    description: 'View all connected nodes and capabilities',
    category: 'System', keywords: ['mesh', 'network', 'peers'],
    invoke: () => { process.stdout.write('nodes\n'); },
  });
  system.register({
    id: 'gateway', command: 'gateway', title: 'Gateway status',
    description: 'Show AI gateway, routes, and cache status',
    category: 'System', keywords: ['ai', 'proxy', 'router', 'cache'],
    invoke: () => { process.stdout.write('gateway\n'); },
  });
  system.register({
    id: 'power', command: 'power', title: 'System power status',
    description: 'Show power management and throttle status',
    category: 'System', keywords: ['battery', 'throttle', 'performance'],
    invoke: () => { process.stdout.write('power\n'); },
  });

  const ops = createPaletteCategory('Operations');
  ops.register({
    id: 'ops', command: 'ops', title: 'Operations dashboard',
    description: 'View health, actions, access, quality',
    category: 'Operations', keywords: ['health', 'dashboard', 'monitor'],
    invoke: () => { process.stdout.write('ops\n'); },
  });
  ops.register({
    id: 'heal', command: 'heal', title: 'Self-healing',
    description: 'Preview or apply self-healing operations',
    category: 'Operations', keywords: ['repair', 'fix', 'recover'],
    invoke: () => { process.stdout.write('heal --preview\n'); },
  });
  ops.register({
    id: 'selfmod', command: 'selfmod', title: 'Self-modification',
    description: 'Preview, apply or roll back self-modification changes',
    category: 'Operations', keywords: ['selfmod', 'preview', 'apply', 'rollback'],
    invoke: () => { process.stdout.write('selfmod history\n'); },
  });
  ops.register({
    id: 'brief', command: 'brief', title: 'Operations brief',
    description: 'Read daily operations brief summary',
    category: 'Operations', keywords: ['summary', 'daily', 'report'],
    invoke: () => { process.stdout.write('brief\n'); },
  });

  const release = createPaletteCategory('Release');
  release.register({
    id: 'release-status', command: 'release status', title: 'Release status',
    category: 'Release', keywords: ['version', 'updates'],
    invoke: () => { process.stdout.write('release status\n'); },
  });
  release.register({
    id: 'update', command: 'update', title: 'Update Zavorth',
    description: 'Check for and install CLI updates',
    category: 'Release', keywords: ['upgrade', 'version'],
    invoke: () => { process.stdout.write('update\n'); },
  });

  const certify = createPaletteCategory('Trust & Certification');
  certify.register({
    id: 'certify', command: 'certify', title: 'Certification commands',
    description: 'Manage trust certificates',
    category: 'Trust & Certification', keywords: ['trust', 'cert', 'sign'],
    invoke: () => { process.stdout.write('certify\n'); },
  });

  rebuildFlat();
}

export function registerPaletteEntry(entry: ZavorthPaletteEntry): void {
  const existing = globalEntries.find((e) => e.id === entry.id);
  if (existing) {
    Object.assign(existing, entry);
    const cat = globalCatalog.find((c) => c.name === entry.category);
    if (cat) {
      const catIdx = cat.entries.findIndex((e) => e.id === entry.id);
      if (catIdx >= 0) cat.entries[catIdx] = entry;
    }
    return;
  }
  globalEntries.push(entry);
  let cat = globalCatalog.find((c) => c.name === entry.category);
  if (!cat) {
    cat = { name: entry.category, entries: [] };
    globalCatalog.push(cat);
  }
  cat.entries.push(entry);
}

export function syncTerminalCommandsIntoPalette(): void {
  if (terminalCommandsSynced) return;
  terminalCommandsSynced = true;
  try {
    const registry = buildTerminalShellCommandRegistry();
    for (const cmd of registry.commands) {
      registerPaletteEntry({
        id: cmd.id,
        command: cmd.command,
        title: cmd.title,
        description: `Terminal shell command (risk: ${cmd.risk})`,
        category: 'Terminal Shell',
        keywords: [cmd.title.toLowerCase(), ...cmd.aliases.map((a) => a.replace(/^\//, ''))],
        invoke: () => { process.stdout.write(`${cmd.command}\n`); },
      });
    }
  } catch {
    terminalCommandsSynced = false;
  }
}

export function getPaletteEntries(): ZavorthPaletteEntry[] {
  if (globalEntries.length === 0) {
    buildDefaultPalette();
  }
  if (!terminalCommandsSynced) {
    syncTerminalCommandsIntoPalette();
  }
  return globalEntries;
}

export function searchPalette(query: string, limit?: number): ReturnType<typeof fuzzySearchPalette> {
  return fuzzySearchPalette(getPaletteEntries(), query, limit);
}

buildDefaultPalette();