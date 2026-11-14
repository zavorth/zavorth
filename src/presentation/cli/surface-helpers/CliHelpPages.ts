/**
 * CLI help pages.
 *
 * Owns the guided help catalogue: topic aliases, the guided help page
 * definitions, the public command help pages and the renderers that turn a
 * help topic into the visual CLI screen.
 */

// Required daily commands:
// zavorth setup, zavorth start, zavorth open, zavorth ready, zavorth status
// zavorth chat, zavorth doctor, zavorth providers, zavorth channels
// zavorth skills, zavorth review, zavorth trust
// /zavorthControl
// Open ZavorthControl.
import { LazyCommandRegistry } from '../registry/LazyCommandRegistry.js';
import { padCliVisualText, paintCliTone } from '../ZavorthCliVisualTheme.js';
import { renderCliScreen, type CliVisualPanel } from '../ZavorthCliVisualSystem.js';
import {
  ZAVORTH_CLI_BRAND_NAME,
} from '../ZavorthCliMascot.js';

import {
  formatZavorthCertificationHelp,
} from '../ZavorthCliCertificationCommands.js';

import type { CliHelpPage, CliHelpSnapshot, CliHelpTopic } from './CliSurfaceHelperTypes.js';
import { envString } from '@zavorth/config/runtimeEnv';
import { CHANNEL_IDS } from '../../../domain/channels/catalog/ChannelIdentifiers.js';

const CLI_HELP_TOPIC_ALIASES: Record<string, CliHelpTopic> = {
  // English-only help topic aliases (no multi-language synonym packs).
  onboard: 'onboard',
  setup: 'onboard',
  init: 'onboard',
  home: 'home',
  'start-here': 'home',
  hud: 'hud',
  cockpit: 'hud',
  tui: 'hud',
  hatch: 'hatch',
  quickstart: 'quickstart',
  configure: 'quickstart',
  constitution: 'constitution',
  projectconstitution: 'constitution',
  disk: 'disk',
  diskgate: 'disk',
  'disk-gate': 'disk',
  mutationgate: 'disk',
  'mutation-gate': 'disk',
  branch: 'branch',
  commit: 'commit',
  pr: 'pr',
  pullrequest: 'pr',
  'pull-request': 'pr',
  review: 'review',
  codereview: 'review',
  'code-review': 'review',
  acp: 'acp',
  acpx: 'acp',
  'acp-channel': 'acp',
  'acp-adapter': 'acp',
  start: 'start',
  demo: 'demo',
  connectors: 'connectors',
  connector: 'connectors',
  channels: 'connectors',
  channel: 'connectors',
  go: 'go',
  zavorthControl: 'zavorthControl',
  control: 'zavorthControl',
  commandcenter: 'zavorthControl',
  chat: 'chat',
  run: 'run',
  task: 'run',
  continue: 'continue',
  status: 'status',
  doctor: 'doctor',
  templates: 'templates',
  template: 'templates',
  missions: 'missions',
  mission: 'missions',
  receipts: 'receipts',
  receipt: 'receipts',
  advanced: 'advanced',
  capabilities: 'advanced',
  capability: 'advanced',
  supervisor: 'advanced',
  graph: 'advanced',
  ops: 'ops',
  operations: 'ops',
  heal: 'ops',
  selfheal: 'ops',
  release: 'ops',
  releases: 'ops',
  presence: 'ops',
  sessions: 'sessions',
  tasks: 'sessions',
  artifacts: 'sessions',
  workflows: 'sessions',
  workflowqueue: 'sessions',
  history: 'sessions',
  nodes: 'nodes',
  node: 'nodes',
  devices: 'nodes',
  companions: 'nodes',
  reference: 'reference',
  all: 'reference',
  full: 'reference',
};

const CLI_GUIDED_HELP_PAGES: Partial<Record<CliHelpTopic, CliHelpPage>> = {
  home: {
    topic: 'home',
    title: 'zavorth',
    summary: 'Opens the premium terminal home: status, provider, channels, approvals, safety and next step.',
    sections: [
      {
        title: 'Use when',
        entries: [
          { summary: 'You just opened the terminal and want to know what to do next.' },
          { summary: 'You want the same local truth without starting tools or mutations.' },
        ],
      },
      {
        title: 'Commands',
        entries: [
          { command: 'zavorth', summary: 'Open the premium home.' },
          { command: 'zavorth home', summary: 'Open the same panel explicitly.' },
          { command: 'zavorth home --json', summary: 'Export the stable snapshot for automation.' },
        ],
      },
      {
        title: 'After that',
        entries: [
          { command: 'zavorth hatch', summary: 'Prepare the first agent session.' },
          { command: 'zavorth quickstart', summary: 'Configure provider/channels in preview-first mode.' },
          { command: 'zavorth approve', summary: 'Review pending approvals before continuing.' },
        ],
      },
    ],
    notesTitle: 'Safety',
    notes: [
      'Home reads local state and redacts secrets. It does not run tools or write files.',
    ],
  },
  hud: {
    topic: 'hud',
    title: 'zavorth hud',
    summary: 'Displays the active terminal HUD overview.',
    sections: [
      {
        title: 'Commands',
        entries: [{ command: 'zavorth hud', summary: 'Render HUD.' }],
      },
    ],
    notes: [],
  },
  hatch: {
    topic: 'hatch',
    title: 'zavorth hatch',
    summary: 'Prepare the first agent session without host mutations.',
    sections: [
      {
        title: 'Commands',
        entries: [{ command: 'zavorth hatch --start', summary: 'Start session' }],
      },
    ],
    notesTitle: 'Safety',
    notes: ['Hatch does not apply host mutations'],
  },
  quickstart: {
    topic: 'quickstart',
    title: 'zavorth quickstart',
    summary: 'Configure provider/channels in preview-first mode.',
    sections: [
      {
        title: 'Commands',
        entries: [
          { command: 'zavorth providers add --provider openai --model gpt-4.1', summary: 'Add provider' },
          { command: 'zavorth channels telegram --allowed-users <id> --apply', summary: 'Configure channel' },
        ],
      },
    ],
    notesTitle: 'Notes',
    notes: ['preview-first'],
  },
  onboard: {
    topic: 'onboard',
    title: 'zavorth first light',
    summary: 'First Light prepares workspace, provider, model, channels, Mnemos and trust in one guided flow.',
    sections: [
      {
        title: 'First run',
        entries: [
          { summary: 'Asks your operator name, agent name, preferred tone and primary workspace.' },
          { summary: 'Lets you choose provider/model and enter keys through secret fields.' },
          { summary: 'Configures Telegram, Mnemos/vault and approval posture without starting persistent runtime.' },
        ],
      },
      {
        title: 'Setup modes',
        entries: [
          { command: 'zavorth setup', summary: 'Guided First Light setup with QuickStart defaults.' },
          { command: 'zavorth setup provider', summary: 'Start at provider, model and credential setup.' },
          { command: 'zavorth setup channels', summary: 'Start at communication surfaces and channel credentials.' },
          { command: 'zavorth setup tools', summary: 'Start at web/search, skills and automation templates.' },
          { command: 'zavorth setup agent', summary: 'Start at memory, trust, runtime and first hatch controls.' },
        ],
      },
      {
        title: 'Preview',
        entries: [
          { command: 'zavorth setup --dry-run', summary: 'Shows the plan without writing files.' },
          { command: 'zavorth onboarding --dry-run', summary: 'Friendly alias for the same setup preview.' },
          { command: 'zavorth onboard --dry-run', summary: 'Short alias for users who prefer the old command.' },
          { command: 'zavorth setup --json --dry-run', summary: 'Prints a redacted snapshot for safe automation.' },
        ],
      },
      {
        title: 'After setup',
        entries: [
          { command: 'zavorth ready', summary: 'Checks whether setup is ready for daily use.' },
          { command: 'zavorth start', summary: 'Starts or resumes the local runtime.' },
          { command: 'zavorth open', summary: 'Opens the visual zavorthControl.' },
          { command: 'zavorth chat', summary: 'Chats in the terminal when you do not want the panel.' },
        ],
      },
    ],
    notesTitle: 'Safety',
    notes: [
      'Setup is idempotent: running it again reviews the environment instead of doing anything dangerous.',
    ],
  },
};

export function resolveCliHelpTopic(target?: string | null): CliHelpTopic {
  const normalized = String(target || '').trim().toLowerCase();
  if (!normalized) {
    return 'root';
  }

  const firstToken = normalized.split(/\s+/u)[0] || '';
  return CLI_HELP_TOPIC_ALIASES[firstToken] || 'root';
}

function applyZavorthPublicBranding(output: string): string {
  if (envString('ZAVORTH_PUBLIC_CLI') !== '1') {
    return output;
  }

  return output
    .replace(/\bZavorth\b/gu, 'Zavorth')
    .replace(/\bzavorth\b/gu, 'zavorth');
}

export function buildCliHelpSnapshot(target?: string | null): CliHelpSnapshot {
  const topic = resolveCliHelpTopic(target);
  if (topic !== 'root') {
    if (CLI_GUIDED_HELP_PAGES[topic]) {
      const guided = CLI_GUIDED_HELP_PAGES[topic]!;
      return {
        surface: 'zavorth-cli',
        ...guided,
        notes: guided.notes || [],
      };
    }

    const reg = LazyCommandRegistry.getInstance();
    const descriptor = reg.findDescriptor(topic);
    if (descriptor) {
      return {
        surface: 'zavorth-cli',
        topic,
        title: `zavorth ${descriptor.id}`,
        summary: descriptor.summary,
        sections: [
          {
            title: 'Commands',
            entries: [
              { command: `zavorth ${descriptor.id}`, summary: descriptor.summary },
            ],
          },
        ],
        notesTitle: 'Options',
        notes: (descriptor.flags || []).map((f) => `--${f.name}: ${f.description}`),
      };
    }

    return {
      surface: 'zavorth-cli',
      topic,
      title: `zavorth ${topic}`,
      summary: `Help topic for ${topic}`,
      sections: [],
      notes: [],
    };
  }

  return {
    surface: 'zavorth-cli',
    topic: 'root',
    title: ZAVORTH_CLI_BRAND_NAME,
    summary: 'Four intents: ask · connect · learn · ready. Platform via help advanced.',
    sections: [
      {
        title: 'Four intents',
        entries: [
          { command: 'zavorth ask "…"', summary: 'Talk.' },
          { command: 'zavorth connect …', summary: 'Providers & channels.' },
          { command: 'zavorth learn', summary: 'What was learned / undo.' },
          { command: 'zavorth ready', summary: 'Health / readiness.' },
        ],
      },
      {
        title: 'Start & care',
        entries: [
          { command: 'zavorth setup', summary: 'First-time setup.' },
          { command: 'zavorth start', summary: 'Start runtime.' },
          { command: 'zavorth open', summary: 'Dashboard.' },
          { command: 'zavorth anyone', summary: 'Human product status.' },
          { command: 'zavorth doctor', summary: 'Simple doctor by default.' },
          { command: 'zavorth approve', summary: 'Pending approvals.' },
        ],
      },
      {
        title: 'More',
        entries: [
          { command: 'zavorth help advanced', summary: 'Operator / platform door.' },
          { command: 'zavorth ops …', summary: 'Ops umbrella.' },
          { command: 'zavorth help reference', summary: 'Full reference.' },
        ],
      },
    ],
    notesTitle: 'Next',
    notes: [
      'First time... zavorth setup',
      'Daily... zavorth ask "…" or talk in Telegram',
      'Need mesh/ops... zavorth help advanced',
    ],
  };
}

function formatCliHelpEntry(entry: { command?: string; summary: string }): string {
  if (entry.command && entry.summary) {
    const command = paintCliTone(entry.command, 'brand');
    return `${padCliVisualText(command, 32)} ${entry.summary}`;
  }
  if (entry.command) {
    return entry.command;
  }
  return entry.summary;
}

export function formatCliHelp(target?: string | null): string {
  const publicCommandHelp = formatPublicCommandHelp(target);
  if (publicCommandHelp) {
    return applyZavorthPublicBranding(publicCommandHelp);
  }
  const snapshot = buildCliHelpSnapshot(target);
  if (snapshot.topic === 'root') {
    return applyZavorthPublicBranding(formatPublicRootHelp());
  }
  const panels: CliVisualPanel[] = snapshot.sections.map((section) => ({
    title: section.title,
    lines: section.entries.map((entry) => formatCliHelpEntry(entry)),
    tone: 'info',
  }));

  if (snapshot.notes.length > 0) {
    panels.push({
      title: snapshot.notesTitle || 'Quick tips',
      lines: snapshot.notes.map((note) => `- ${note}`),
      tone: 'muted',
    });
  }

  return applyZavorthPublicBranding(renderCliScreen({
    eyebrow: `Help ${snapshot.topic}`,
    eyebrowTone: 'info',
    title: snapshot.title,
    summary: snapshot.summary,
    panels,
    mode: 'compact',
    showWordmark: false,
  }));
}

function formatPublicCommandHelp(target?: string | null): string | null {
  const topic = String(target || '').trim().toLowerCase().split(/\s+/u)[0] || '';
  const localGuidedPages = new Set(['home', 'hatch', 'quickstart', 'setup', 'onboard', 'onboarding']);
  if (!localGuidedPages.has(topic)) {
    const certificationHelp = formatZavorthCertificationHelp(topic);
    if (certificationHelp) {
      return certificationHelp;
    }
  }
  const pages: Record<string, {
    title: string;
    usage: string;
    description: string;
    options?: string[];
    commands: Array<[string, string]>;
    examples: Array<[string, string]>;
    docs?: string;
  }> = {
    channels: {
      title: 'Zavorth channels',
      usage: 'zavorth channels [options] [command]',
      description: 'Manage connected chat channels and accounts.',
      options: ['--json           Output JSON when supported'],
      commands: [
        ['add', 'Add or update a channel account.'],
        ['status', 'Show channel readiness and proof state.'],
        ['list', 'List configured and available channels.'],
        [CHANNEL_IDS.telegram, 'Configure Telegram ChatOps.'],
        [CHANNEL_IDS.discord, 'Configure Discord.'],
        ['slack', 'Configure Slack.'],
        ['email', 'Configure email delivery.'],
      ],
      examples: [
        ['zavorth channels add', 'Open guided channel setup.'],
        ['zavorth channels telegram', 'Configure Telegram token and allowlist.'],
        ['zavorth channels list', 'Show the channel catalog.'],
      ],
      docs: 'zavorth help connectors',
    },
    connector: {
      title: 'Zavorth channels',
      usage: 'zavorth channels [options] [command]',
      description: 'Manage connected chat channels and accounts.',
      commands: [],
      examples: [],
      docs: 'zavorth help connectors',
    },
    connectors: {
      title: 'Zavorth channels',
      usage: 'zavorth channels [options] [command]',
      description: 'Manage connected chat channels and accounts.',
      options: ['--json           Output JSON when supported'],
      commands: [
        ['doctor', 'Show missing configuration for public connectors.'],
        ['status', 'Show channel readiness.'],
        ['add', 'Open guided setup.'],
        ['list', 'List supported connectors.'],
      ],
      examples: [
        ['zavorth connectors doctor', 'Diagnose all public connectors.'],
        ['zavorth connectors setup telegram --apply', 'Configure Telegram safely.'],
        ['zavorth connectors setup discord --apply', 'Configure Discord safely.'],
        ['zavorth channels telegram', 'Configure Telegram safely.'],
      ],
      docs: 'zavorth help reference',
    },
    demo: {
      title: 'Zavorth demo',
      usage: 'zavorth demo [scenario]',
      description: 'Run interactive product demo scenarios.',
      options: ['--json           Output JSON when supported'],
      commands: [
        ['(none)', 'Run the default product demo.'],
        ['browser', 'Run the browser scenario demo.'],
        ['doctor', 'Run the doctor scenario demo.'],
      ],
      examples: [
        ['zavorth demo', 'Run the interactive demo.'],
        ['zavorth demo browser', 'Preview browser automation scenario.'],
        ['zavorth demo doctor', 'Preview diagnostic scenario.'],
        ['zavorth go', 'Launch the interactive entry flow.'],
      ],
      docs: 'zavorth help reference',
    },
    status: {
      title: 'Zavorth status',
      usage: 'zavorth status [options]',
      description: 'Show runtime, provider, channel and approval readiness.',
      options: ['--json           Output JSON when supported', '--strict         Exit non-zero when readiness is not clean'],
      commands: [],
      examples: [
        ['zavorth status', 'Show a short readiness report.'],
        ['zavorth ready --json', 'Print the same readiness projection as JSON.'],
      ],
      docs: 'zavorth doctor',
    },
    ready: {
      title: 'Zavorth status',
      usage: 'zavorth status [options]',
      description: 'Show runtime, provider, channel and approval readiness.',
      options: ['--json           Output JSON when supported', '--strict         Exit non-zero when readiness is not clean'],
      commands: [],
      examples: [
        ['zavorth status', 'Show a short readiness report.'],
        ['zavorth ready --json', 'Print the same readiness projection as JSON.'],
      ],
      docs: 'zavorth doctor',
    },
    doctor: {
      title: 'Zavorth doctor',
      usage: 'zavorth doctor [options] [scope]',
      description: 'Diagnose setup. Simple path by default; specialized scopes and --advanced for operators.',
      options: [
        '--json           Output JSON when supported',
        '--simple         Force the simple product doctor (default for bare doctor)',
        '--advanced       Operator / productization diagnostics',
        '--fix            Apply safe repairs when available',
        '--strict         Exit non-zero on warnings',
      ],
      commands: [
        ['(none)', 'Simple readiness doctor (default).'],
        ['provider', 'Diagnose provider/model configuration.'],
        ['channels', 'Diagnose channel setup.'],
        ['security', 'Run operational security checks.'],
        ['runtime', 'Check runtime resource budget (advanced).'],
        ['activation|retention|sidecars', 'Operator scopes (use only if you need them).'],
      ],
      examples: [
        ['zavorth doctor', 'Simple diagnostic path (default).'],
        ['zavorth ready', 'Same everyday health question.'],
        ['zavorth doctor provider', 'Focus model/provider issues.'],
        ['zavorth doctor --advanced', 'Operator productization diagnostics.'],
        ['zavorth doctor --json', 'Machine-readable diagnostic output.'],
      ],
      docs: 'zavorth ready',
    },
    advanced: {
      title: 'Zavorth advanced',
      usage: 'zavorth help advanced',
      description: 'Operator / platform door. Day-to-day: zavorth help (ask · connect · learn · ready).',
      commands: [
        ['zavorth help', 'Back to the four intents.'],
        ['zavorth connect …', 'Providers + channels (human connect verb).'],
        ['zavorth learn', 'Anyone learning hub.'],
        ['zavorth reach|power|product|proof', 'Short fabric names (not *-fabric).'],
        ['zavorth ops …', 'Umbrella that re-dispatches into launcher.'],
        ['sessions', 'Sessions, history, resumable workflows.'],
        ['nodes', 'Companion devices and node mesh.'],
        ['memory', 'Memory plane and retention.'],
        ['gateway', 'Gateway projections.'],
        ['workspace', 'Workspace manifests and processes.'],
        ['swarm|plugins|sandbox|…', 'Live namespaces (see help reference).'],
      ],
      examples: [
        ['zavorth help', 'Anyone path only.'],
        ['zavorth connect telegram', 'Configure Telegram.'],
        ['zavorth ops gateway status', 'Ops umbrella → gateway.'],
        ['zavorth help reference', 'Full engineering reference.'],
      ],
      docs: 'zavorth help reference',
    },
    ops: {
      title: 'Zavorth ops',
      usage: 'zavorth ops [command]',
      description: 'Runtime, gateway and maintenance operations.',
      commands: [
        ['start', 'Start or resume local runtime.'],
        ['gateway', 'Inspect gateway state.'],
        ['logs', 'Inspect runtime logs when available.'],
        ['release', 'Inspect release/update status.'],
        ['heal', 'Preview self-healing actions.'],
        ['selfmod', 'Preview/apply/rollback self-modification changes.'],
      ],
      examples: [
        ['zavorth ops start', 'Start the local runtime path.'],
        ['zavorth ops gateway status', 'Show gateway status.'],
        ['zavorth ops heal --preview', 'Preview repair actions.'],
      ],
      docs: 'zavorth doctor',
    },
  };
  const page = pages[topic];
  if (!page) return null;
  return formatPublicHelpPage(page);
}

function formatPublicHelpPage(page: {
  title: string;
  usage: string;
  description: string;
  options?: string[];
  commands: Array<[string, string]>;
  examples: Array<[string, string]>;
  docs?: string;
}): string {
  const panels: CliVisualPanel[] = [
    {
      title: page.title,
      tone: 'brand',
      lines: [page.description],
    },
    {
      title: 'Usage',
      tone: 'muted',
      lines: [page.usage],
    },
    {
      title: 'Options',
      tone: 'info',
      lines: ['-h, --help       Display help for command', ...(page.options || [])],
    },
    ...(page.commands.length
      ? [{
          title: 'Commands',
          tone: 'brand' as const,
          lines: page.commands.map(([command, description]) => formatCliHelpEntry({ command, summary: description })),
        }]
      : []),
    {
      title: 'Examples',
      tone: 'success',
      lines: page.examples.flatMap(([command, description]) => [command, `  ${description}`]),
    },
    {
      title: 'Docs',
      tone: 'muted',
      lines: [page.docs || 'zavorth help reference'],
    },
  ];

  return renderCliScreen({
    eyebrow: 'Zavorth CLI',
    title: page.title,
    summary: page.description,
    panels,
    mode: 'compact',
    showWordmark: false,
  });
}

function formatPublicRootHelp(): string {
  const panels: CliVisualPanel[] = [
    {
      title: 'Usage',
      tone: 'muted',
      lines: [
        'Usage: zavorth [options] [command]',
        'Commands:',
        'Speak naturally first. Commands below cover the everyday path only.',
      ],
    },
    {
      title: 'Four intents (remember these)',
      tone: 'brand',
      lines: [
        formatCliHelpEntry({ command: 'zavorth ask "…"', summary: 'Talk / ask (also: chat, run→ask).' }),
        formatCliHelpEntry({ command: 'zavorth connect …', summary: 'Attach providers & channels (telegram, whatsapp…).' }),
        formatCliHelpEntry({ command: 'zavorth learn', summary: 'What was learned / undo (same as anyone digest).' }),
        formatCliHelpEntry({ command: 'zavorth ready', summary: 'Is it healthy... (also: status, health).' }),
      ],
    },
    {
      title: 'Start here',
      tone: 'info',
      lines: [
        formatCliHelpEntry({ command: 'zavorth setup', summary: 'First-time setup.' }),
        formatCliHelpEntry({ command: 'zavorth start', summary: 'Start or resume the local runtime.' }),
        formatCliHelpEntry({ command: 'zavorth demo', summary: 'Run guided product demo scenarios.' }),
        formatCliHelpEntry({ command: 'zavorth open', summary: 'Open the visual dashboard.' }),
        formatCliHelpEntry({ command: 'zavorth anyone', summary: 'Human product status (powers, reach, learning).' }),
        formatCliHelpEntry({ command: 'zavorth doctor', summary: 'Diagnose setup (simple by default; --advanced for ops).' }),
        formatCliHelpEntry({ command: 'zavorth connectors doctor', summary: 'Diagnose connector configuration.' }),
        formatCliHelpEntry({ command: 'zavorth approve', summary: 'Review pending sensitive actions.' }),
      ],
    },
    {
      title: 'Learning & reach (short names)',
      tone: 'info',
      lines: [
        formatCliHelpEntry({ command: 'zavorth anyone digest', summary: 'Same as: zavorth learn.' }),
        formatCliHelpEntry({ command: 'zavorth anyone learn-on|learn-off', summary: 'Toggle autonomous learning.' }),
        formatCliHelpEntry({ command: 'zavorth anyone undo <id>', summary: 'Forget a learned item.' }),
        formatCliHelpEntry({ command: 'zavorth reach|where', summary: 'Where can you reach me...' }),
        formatCliHelpEntry({ command: 'zavorth power|product|proof', summary: 'Short product fabric names only.' }),
      ],
    },
    {
      title: 'More (only if you need it)',
      tone: 'muted',
      lines: [
        formatCliHelpEntry({ command: 'zavorth help advanced', summary: 'Operator / platform / ops door.' }),
        formatCliHelpEntry({ command: 'zavorth ops …', summary: 'Re-enter launcher under ops umbrella.' }),
        formatCliHelpEntry({ command: 'zavorth help reference', summary: 'Full engineering reference.' }),
      ],
    },
  ];

  return renderCliScreen({
    eyebrow: 'Zavorth CLI',
    title: 'ZAVORTH',
    summary: 'Four intents: ask · connect · learn · ready. Everything else is advanced.',
    panels,
    mode: 'hero',
    showWordmark: false,
  });
}
