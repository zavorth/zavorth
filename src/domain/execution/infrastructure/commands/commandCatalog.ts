/**
 * Unified Command Architecture —” Phase B Canonical Catalog.
 *
 * The 15 canonical command roots, designed from the user's perspective:
 * what does a person actually WANT to do with an agent runtime?
 * Reference: hermes-agent (TUI-first, minimal surface) and opencode
 * (the product IS the interface, commands are contextual).
 *
 * Each root is a thin dispatcher: it collects arguments, invokes the
 * domain service, and returns a pure CommandResult. The SurfaceAdapter
 * is the only thing that renders. Legacy commands resolve to canonical
 * roots via the alias map —” zero breakage.
 */

import type { UnifiedCommandDescriptor } from './UnifiedCommandRegistry.js';
import type { CommandResult } from './CommandResult.js';
import type { UnifiedCommandContext } from './UnifiedCommandRegistry.js';
import { cliCopy } from './CommandCopy.js';

// a”€a”€ Thin dispatchers: each handler delegates to the domain service and
//    returns pure data. No formatting, no strings, no terminal codes. a”€a”€

async function dispatchChat(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Chat',
    blocks: [
      { kind: 'status', state: 'standby', message: cliCopy('cli.panel.chatStatus', 'The interactive chat session is launched by the agent runtime.') },
      { kind: 'hint', message: 'Run `zavorth chat` to start the terminal chat surface.' },
    ],
    locale: ctx.locale,
    data: { mode: 'chat', args: ctx.args },
  };
}

type QrTerminalModule = {
  generate?: (text: string, opts: { small: boolean }, cb: (qr: string) => void) => void;
};

/** Render the pairing payload as terminal QR art; null when unavailable. */
async function renderPairingQrArt(raw: string): Promise<string | null> {
  try {
    // ESM import of the CJS package: the function lives either as a named
    // export (jest interop) or on the default export (Node ESM in dist).
    const mod = (await import('qrcode-terminal')) as unknown as QrTerminalModule & {
      default?: QrTerminalModule;
    };
    const generate = mod.generate ?? mod.default?.generate;
    if (typeof generate !== 'function') {
      return null;
    }
    // qrcode-terminal reads `this.error` internally: generate must keep the
    // module object as receiver or it throws.
    const receiver = mod.generate ? mod : (mod.default as QrTerminalModule);
    return await new Promise<string | null>((resolve) => {
      generate.call(receiver, raw, { small: true }, (qr: string) => resolve(qr));
    });
  } catch {
    return null;
  }
}

function isPairingSubcommand(sub: string): boolean {
  return sub === 'pair' || sub === 'qr' || sub === 'pairing';
}

async function dispatchChannels(ctx: UnifiedCommandContext): Promise<CommandResult> {
  const channel = ctx.args[0] ?? '';
  const sub = ctx.args[1] ?? '';
  if (channel && isPairingSubcommand(sub)) {
    const raw = `zavorth://pair/${channel}`;
    const qrAscii = await renderPairingQrArt(raw);
    return {
      ok: true,
      title: `Pair ${channel}`,
      blocks: [
        { kind: 'status', state: 'connecting', message: `Waiting for ${channel} to scan the code.` },
        {
          kind: 'qr',
          raw,
          qrAscii: qrAscii ?? undefined,
          instructions: [
            `Open ${channel} on your phone.`,
            'Tap Linked devices, then Link a device.',
            'Scan this code to connect.',
          ],
        },
      ],
      locale: ctx.locale,
      data: { channel, mode: 'pair', args: ctx.args },
    };
  }
  return {
    ok: true,
    title: channel ? `Channel: ${channel}` : 'Channels',
    blocks: [
      { kind: 'status', state: 'standby', message: 'Live channel inventory is served by the native `zavorth channels` path.' },
      { kind: 'hint', message: 'Run `zavorth channels <name> pair` to pair a channel.' },
    ],
    locale: ctx.locale,
    data: { channel, args: ctx.args },
  };
}

async function dispatchMemory(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Memory',
    blocks: [
      { kind: 'hint', message: cliCopy('cli.panel.memoryHint', 'Memory search and inspection are handled by the mnemos service.') },
    ],
    locale: ctx.locale,
    data: { mode: 'memory', args: ctx.args },
  };
}

async function dispatchInstall(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Install',
    blocks: [
      { kind: 'hint', message: 'Run `zavorth install plugins` or `zavorth install skills` to manage add-ons.' },
    ],
    locale: ctx.locale,
    data: { mode: 'install', args: ctx.args },
  };
}

async function dispatchDaemon(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Daemon',
    blocks: [
      { kind: 'status', state: 'standby', message: 'Daemon lifecycle is served by the native `zavorth daemon` path.' },
      { kind: 'hint', message: 'Run `zavorth daemon start` to launch the 24/7 runtime.' },
    ],
    locale: ctx.locale,
    data: { mode: 'daemon', args: ctx.args },
  };
}

async function dispatchDoctor(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Diagnostics',
    blocks: [
      { kind: 'status', state: 'standby', message: 'Full system diagnostics are served by the native `zavorth doctor` path.' },
      { kind: 'hint', message: 'Run `zavorth doctor` for health, network and database checks.' },
    ],
    locale: ctx.locale,
    data: { mode: 'doctor', args: ctx.args },
  };
}

async function dispatchTasks(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Tasks',
    blocks: [
      { kind: 'hint', message: cliCopy('cli.panel.tasksHint', 'Task boards, workflows, goals, and cron are managed here.') },
    ],
    locale: ctx.locale,
    data: { mode: 'tasks', args: ctx.args },
  };
}

async function dispatchConfig(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Config',
    blocks: [
      { kind: 'hint', message: 'Run `zavorth config setup` for the guided wizard.' },
    ],
    locale: ctx.locale,
    data: { mode: 'config', args: ctx.args },
  };
}

async function dispatchSecurity(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Security',
    blocks: [
      { kind: 'status', state: 'standby', message: cliCopy('cli.panel.securityStatus', 'Secret vault and sandbox status are served by the native security paths.') },
      { kind: 'hint', message: 'Run `zavorth secrets` or `zavorth sandbox` for live status.' },
    ],
    locale: ctx.locale,
    data: { mode: 'security', args: ctx.args },
  };
}

async function dispatchNetwork(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Network',
    blocks: [
      { kind: 'hint', message: cliCopy('cli.panel.networkHint', 'Mesh nodes, satellites, and DNS are inspected here.') },
    ],
    locale: ctx.locale,
    data: { mode: 'network', args: ctx.args },
  };
}

async function dispatchDocs(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Docs',
    blocks: [{ kind: 'hint', message: cliCopy('cli.panel.docsHint', 'Documentation generation is handled by the docs service.') }],
    locale: ctx.locale,
    data: { mode: 'docs', args: ctx.args },
  };
}

async function dispatchBackup(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Backup',
    blocks: [{ kind: 'hint', message: 'Run `zavorth backup create` to snapshot the system.' }],
    locale: ctx.locale,
    data: { mode: 'backup', args: ctx.args },
  };
}

/** Subcommands shown in the one-line usage hint before truncating. */
const MAX_SUBCOMMAND_HINTS = 2;

/** Compact usage label: `channels <name> [pair|status|…]`. */
function rootUsageLabel(root: UnifiedCommandDescriptor): string {
  const subs = root.subcommands ?? [];
  const subHint = subs.length > 0
    ? `[${subs.slice(0, MAX_SUBCOMMAND_HINTS).map((sub) => sub.id).join('|')}${subs.length > MAX_SUBCOMMAND_HINTS ? '|…' : ''}]`
    : '';
  return [root.name, root.argsHint, subHint].filter(Boolean).join(' ');
}

async function dispatchHelp(ctx: UnifiedCommandContext): Promise<CommandResult> {
  const groups = new Map<string, UnifiedCommandDescriptor[]>();
  for (const root of CANONICAL_ROOTS) {
    const bucket = groups.get(root.group) ?? [];
    bucket.push(root);
    groups.set(root.group, bucket);
  }
  const labelWidth = Math.max(...Array.from(groups.keys()).map((group) => group.length));
  // Panel borders plus the two-space indent the adapter adds to text lines.
  const contentWidth = Math.max(40, Math.min(ctx.surface.width, 80) - 4);
  const lines: string[] = [];
  for (const [group, roots] of groups) {
    const label = cliCopy(`cli.help.group.${group}`, group.charAt(0).toUpperCase() + group.slice(1))
      .padEnd(labelWidth);
    const prefix = `${label}  `;
    const continuation = ' '.repeat(prefix.length);
    const usage = roots.map(rootUsageLabel);
    // Greedy wrap: a long domain continues on the next line, aligned under
    // its label, so no root is ever truncated out of the panel.
    let current = prefix;
    let shown = 0;
    for (const item of usage) {
      const separator = shown === 0 ? '' : ' · ';
      if (shown > 0 && current.length + separator.length + item.length > contentWidth) {
        lines.push(current);
        current = `${continuation}${item}`;
        shown = 1;
        continue;
      }
      current += separator + item;
      shown += 1;
    }
    lines.push(current);
  }
  return {
    ok: true,
    title: 'Zavorth commands',
    blocks: [
      { kind: 'text', lines },
      { kind: 'hint', message: 'Run `zavorth <command>`, or press / inside the chat.' },
    ],
    locale: ctx.locale,
    data: { mode: 'help', args: ctx.args },
  };
}

async function dispatchVersion(ctx: UnifiedCommandContext): Promise<CommandResult> {
  return {
    ok: true,
    title: 'Zavorth',
    blocks: [
      { kind: 'status', state: 'standby', message: 'The product version is reported by the native `zavorth --version` path.' },
      { kind: 'hint', message: 'Run `zavorth doctor` for full system diagnostics.' },
    ],
    locale: ctx.locale,
    data: { mode: 'version' },
  };
}

// a”€a”€ The 15 canonical roots a”€a”€

export const CANONICAL_ROOTS: readonly UnifiedCommandDescriptor[] = [
  {
    id: 'home', name: 'home', descriptionKey: 'command.home.description', group: 'core',
    handle: dispatchVersion,
  },
  {
    id: 'chat', name: 'chat', descriptionKey: 'command.chat.description', group: 'core',
    argsHint: '[prompt]',
    handle: dispatchChat,
  },
  {
    id: 'channels', name: 'channels', descriptionKey: 'command.channels.description', group: 'channels',
    argsHint: '<name>',
    subcommands: [
      { id: 'pair', descriptionKey: 'command.channels.pair', argsHint: '<name>' },
      { id: 'status', descriptionKey: 'command.channels.status' },
      { id: 'doctor', descriptionKey: 'command.channels.doctor' },
      { id: 'message', descriptionKey: 'command.channels.message', argsHint: '<text>' },
      { id: 'webhooks', descriptionKey: 'command.channels.webhooks' },
      { id: 'gateway', descriptionKey: 'command.channels.gateway' },
    ],
    handle: dispatchChannels,
  },
  {
    id: 'memory', name: 'memory', descriptionKey: 'command.memory.description', group: 'runtime',
    argsHint: '<query>',
    subcommands: [{ id: 'search', descriptionKey: 'command.memory.search', argsHint: '<query>' }],
    handle: dispatchMemory,
  },
  {
    id: 'install', name: 'install', descriptionKey: 'command.install.description', group: 'plugins',
    subcommands: [
      { id: 'plugins', descriptionKey: 'command.install.plugins' },
      { id: 'skills', descriptionKey: 'command.install.skills' },
      { id: 'packages', descriptionKey: 'command.install.packages' },
      { id: 'browse', descriptionKey: 'command.install.browse' },
    ],
    handle: dispatchInstall,
  },
  {
    id: 'daemon', name: 'daemon', descriptionKey: 'command.daemon.description', group: 'system',
    subcommands: [
      { id: 'start', descriptionKey: 'command.daemon.start' },
      { id: 'stop', descriptionKey: 'command.daemon.stop' },
      { id: 'status', descriptionKey: 'command.daemon.status' },
      { id: 'deploy', descriptionKey: 'command.daemon.deploy' },
    ],
    handle: dispatchDaemon,
  },
  {
    id: 'doctor', name: 'doctor', descriptionKey: 'command.doctor.description', group: 'system',
    subcommands: [
      { id: 'explain', descriptionKey: 'command.doctor.explain', argsHint: '<check>' },
      { id: 'dns', descriptionKey: 'command.doctor.dns' },
      { id: 'proxy', descriptionKey: 'command.doctor.proxy' },
    ],
    handle: dispatchDoctor,
  },
  {
    id: 'tasks', name: 'tasks', descriptionKey: 'command.tasks.description', group: 'operations',
    subcommands: [
      { id: 'board', descriptionKey: 'command.tasks.board' },
      { id: 'workflows', descriptionKey: 'command.tasks.workflows' },
      { id: 'goals', descriptionKey: 'command.tasks.goals' },
      { id: 'cron', descriptionKey: 'command.tasks.cron' },
      { id: 'swarm', descriptionKey: 'command.tasks.swarm' },
    ],
    handle: dispatchTasks,
  },
  {
    id: 'config', name: 'config', descriptionKey: 'command.config.description', group: 'config',
    subcommands: [
      { id: 'setup', descriptionKey: 'command.config.setup' },
      { id: 'locale', descriptionKey: 'command.config.locale' },
      { id: 'skin', descriptionKey: 'command.config.skin' },
      { id: 'rules', descriptionKey: 'command.config.rules' },
    ],
    handle: dispatchConfig,
  },
  {
    id: 'security', name: 'security', descriptionKey: 'command.security.description', group: 'security',
    subcommands: [
      { id: 'secrets', descriptionKey: 'command.security.secrets' },
      { id: 'sandbox', descriptionKey: 'command.security.sandbox' },
      { id: 'pairing', descriptionKey: 'command.security.pairing' },
      { id: 'qr', descriptionKey: 'command.security.qr' },
    ],
    handle: dispatchSecurity,
  },
  {
    id: 'network', name: 'network', descriptionKey: 'command.network.description', group: 'system',
    subcommands: [
      { id: 'nodes', descriptionKey: 'command.network.nodes' },
      { id: 'satellite', descriptionKey: 'command.network.satellite' },
    ],
    handle: dispatchNetwork,
  },
  {
    id: 'docs', name: 'docs', descriptionKey: 'command.docs.description', group: 'core',
    handle: dispatchDocs,
  },
  {
    id: 'backup', name: 'backup', descriptionKey: 'command.backup.description', group: 'system',
    subcommands: [{ id: 'reset', descriptionKey: 'command.backup.reset' }],
    handle: dispatchBackup,
  },
  {
    id: 'help', name: 'help', descriptionKey: 'command.help.description', group: 'core',
    argsHint: '[command]',
    handle: dispatchHelp,
  },
  {
    id: 'version', name: 'version', descriptionKey: 'command.version.description', group: 'core',
    handle: dispatchVersion,
  },
];

// a”€a”€ Alias map: legacy command a†’ canonical root id a”€a”€

export const COMMAND_ALIASES: Readonly<Record<string, string>> = {
  // Conversational
  ask: 'chat', infer: 'chat', learn: 'chat',
  // Channels
  connect: 'channels', webhooks: 'channels', gateway: 'channels',
  message: 'channels', pairing: 'channels', qr: 'channels',
  // Memory
  mnemos: 'memory',
  // Install
  plugins: 'install', skills: 'install', package: 'install',
  atlas: 'install',
  // Daemon
  deploy: 'daemon', host: 'daemon',
  // Doctor (diagnostics)
  status: 'doctor', health: 'doctor', system: 'doctor',
  dns: 'doctor', proxy: 'doctor', xai: 'doctor',
  // Tasks
  board: 'tasks', workflows: 'tasks', goals: 'tasks',
  cron: 'tasks', commitments: 'tasks', swarm: 'tasks',
  // Config
  setup: 'config', locale: 'config', skin: 'config',
  'exec-policy': 'config', onboard: 'config', quickstart: 'config',
  // Security
  secrets: 'security', sandbox: 'security',
  // Network
  nodes: 'network', satellite: 'network', node: 'network',
  // Backup
  reset: 'backup', uninstall: 'backup',
};

/** Resolve a legacy command name to its canonical root (case-insensitive). */
export function resolveCanonical(id: string): string {
  return COMMAND_ALIASES[id.toLowerCase()] ?? id.toLowerCase();
}

/** Register all 15 canonical roots into the UCR. */
export function registerCanonicalCommands(
  register: (descriptor: UnifiedCommandDescriptor) => void,
): void {
  for (const root of CANONICAL_ROOTS) {
    register(root);
  }
}

/** Build the autocomplete list: 15 roots + subcommands + legacy aliases. */
export function buildAutocompleteList(): Array<{ id: string; descriptionKey: string; isAlias: boolean }> {
  const items: Array<{ id: string; descriptionKey: string; isAlias: boolean }> = [];
  for (const root of CANONICAL_ROOTS) {
    items.push({ id: root.name, descriptionKey: root.descriptionKey, isAlias: false });
    for (const sub of root.subcommands ?? []) {
      items.push({ id: `${root.name} ${sub.id}`, descriptionKey: sub.descriptionKey, isAlias: false });
    }
  }
  for (const [alias, canonicalId] of Object.entries(COMMAND_ALIASES)) {
    items.push({ id: alias, descriptionKey: `aliasa†’${canonicalId}`, isAlias: true });
  }
  return items;
}
