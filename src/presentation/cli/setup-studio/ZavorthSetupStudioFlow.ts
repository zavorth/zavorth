import type { ZavorthSetupStudioSnapshot } from './ZavorthSetupStudioSchema.js';
import {
  buildZavorthSetupStudioSnapshot,
  type BuildZavorthSetupStudioSnapshotInput,
} from './ZavorthSetupStudioState.js';
import { setupStudioCopy } from './ZavorthSetupStudioCopy.js';
import { envString } from '@zavorth/config/runtimeEnv';

export function buildZavorthSetupStudioDryRunScreen(
  input: BuildZavorthSetupStudioSnapshotInput,
): string {
  return renderZavorthSetupStudioSnapshot(
    buildZavorthSetupStudioSnapshot({ ...input, dryRun: true }),
  );
}

export function renderZavorthSetupStudioSnapshot(snapshot: ZavorthSetupStudioSnapshot): string {
  const detected = setupStudioCopy('setupStudio.snapshot.detected');
  const notFound = setupStudioCopy('setupStudio.snapshot.notFound');
  const notConfigured = setupStudioCopy('setupStudio.snapshot.notConfigured');
  const none = setupStudioCopy('setupStudio.snapshot.none');
  const existingConfig = [
    setupStudioCopy('setupStudio.snapshot.profile', {
      state: snapshot.existingConfig.profileExists ? detected : notFound,
    }),
    setupStudioCopy('setupStudio.snapshot.env', {
      file: '.env',
      state: snapshot.existingConfig.envExists ? detected : notFound,
    }),
    setupStudioCopy('setupStudio.snapshot.provider', {
      value: snapshot.existingConfig.configuredProvider || notConfigured,
    }),
    setupStudioCopy('setupStudio.snapshot.model', {
      value: snapshot.existingConfig.configuredModel || notConfigured,
    }),
    setupStudioCopy('setupStudio.snapshot.channels', {
      value: snapshot.existingConfig.configuredChannels.join(', ') || none,
    }),
  ];
  const selectedChannels = [
    snapshot.plan.channels.telegram !== 'skip' ? `Telegram: ${snapshot.plan.channels.telegram}` : null,
    snapshot.plan.channels.discord !== 'skip' ? `Discord: ${snapshot.plan.channels.discord}` : null,
    snapshot.plan.channels.slack !== 'skip' ? `Slack: ${snapshot.plan.channels.slack}` : null,
    snapshot.plan.channels.email !== 'skip' ? `Email: ${snapshot.plan.channels.email}` : null,
  ].filter(Boolean) as string[];
  const channelSummary = selectedChannels.length > 0
    ? selectedChannels
    : [setupStudioCopy('setupStudio.snapshot.noRemoteChannel')];
  const readinessLines = [
    setupStudioCopy('setupStudio.snapshot.tools', {
      available: snapshot.skills.eligible,
      missing: snapshot.skills.missingRequirements,
    }),
    setupStudioCopy('setupStudio.snapshot.unsupportedHere', {
      count: snapshot.skills.unsupportedOnThisOs,
    }),
    setupStudioCopy('setupStudio.snapshot.blockedByPolicy', {
      count: snapshot.skills.blockedByPolicy,
    }),
  ];
  const capabilityActionLines = [
    setupStudioCopy('setupStudio.snapshot.capabilityAvailable', {
      count: snapshot.capabilityActions.exposed,
    }),
    setupStudioCopy('setupStudio.snapshot.capabilityReceipts', {
      count: snapshot.capabilityActions.receipts,
    }),
    setupStudioCopy('setupStudio.snapshot.capabilityActivation'),
    setupStudioCopy('setupStudio.snapshot.capabilityStatus', {
      command: snapshot.capabilityActions.statusCommand,
    }),
    ...snapshot.capabilityActions.items.slice(0, 3).map((entry) => `- ${entry.title}: ${entry.nextAction}`),
  ];
  const modelCheckLines = snapshot.plan.provider.id === 'deferred'
    ? [
      setupStudioCopy('setupStudio.snapshot.modelNotSelected'),
      setupStudioCopy('setupStudio.snapshot.modelNeedsProvider'),
      setupStudioCopy('setupStudio.snapshot.modelNext'),
    ]
    : [
      setupStudioCopy('setupStudio.snapshot.modelSelected', {
        provider: snapshot.plan.provider.id,
        model: snapshot.plan.provider.modelId,
      }),
      snapshot.plan.provider.secretEnvKey
        ? setupStudioCopy('setupStudio.snapshot.credentialSecret')
        : setupStudioCopy('setupStudio.snapshot.noApiKey'),
      setupStudioCopy('setupStudio.snapshot.liveValidation'),
    ];
  const surfacesLines = [
    setupStudioCopy('setupStudio.snapshot.localSurfaces'),
    setupStudioCopy('setupStudio.snapshot.remoteSurfaces'),
    setupStudioCopy('setupStudio.snapshot.unknownSenders'),
    '',
    ...channelSummary,
  ];
  const gatewayLines = [
    setupStudioCopy('setupStudio.snapshot.runtime', {
      runtime: snapshot.gateway.recommendedRuntime,
    }),
    setupStudioCopy('setupStudio.snapshot.gateway', {
      state: snapshot.gateway.installed ? detected : notFound,
    }),
    setupStudioCopy('setupStudio.snapshot.control', {
      url: snapshot.controlUi.url,
    }),
    snapshot.gateway.installed
      ? setupStudioCopy('setupStudio.snapshot.noAutoRestart')
      : setupStudioCopy('setupStudio.snapshot.startLater'),
  ];
  const providerLine = snapshot.plan.provider.id === 'deferred'
    ? setupStudioCopy('setupStudio.snapshot.providerDeferred')
    : setupStudioCopy('setupStudio.snapshot.providerSelected', {
      provider: snapshot.plan.provider.id,
      model: snapshot.plan.provider.modelId,
    });
  const envLine = snapshot.plan.envUpdates.length === 0
    ? setupStudioCopy('setupStudio.snapshot.envUpdatesNone')
    : setupStudioCopy('setupStudio.snapshot.envUpdates', {
      count: snapshot.plan.envUpdates.length,
    });
  const automationLine = snapshot.plan.hooks.enabled
    ? setupStudioCopy('setupStudio.snapshot.automationEnabled', {
      count: snapshot.plan.hooks.templates.length,
    })
    : setupStudioCopy('setupStudio.snapshot.automationSkip');
  const homeMode = snapshot.home.isolated
    ? setupStudioCopy('setupStudio.snapshot.isolatedMode')
    : setupStudioCopy('setupStudio.snapshot.compatMode');
  const sections = [
    onboardingSection(
      setupStudioCopy('setupStudio.sections.securityWarning'),
      setupSecurityNoticeLines({ compact: true }),
    ),
    onboardingSection(setupStudioCopy('setupStudio.sections.workspace'), [
      snapshot.safety.dryRun
        ? setupStudioCopy('setupStudio.snapshot.previewOnly')
        : setupStudioCopy('setupStudio.snapshot.guidedSetup'),
      setupStudioCopy('setupStudio.snapshot.path', { path: snapshot.projectRoot }),
      setupStudioCopy('setupStudio.snapshot.home', { path: snapshot.home.root }),
      setupStudioCopy('setupStudio.snapshot.homeMode', {
        source: snapshot.home.source,
        mode: homeMode,
      }),
      setupStudioCopy('setupStudio.snapshot.skillGovernance', {
        mode: snapshot.plan.skillGovernance.mode,
      }),
      setupStudioCopy('setupStudio.snapshot.mode', { mode: snapshot.mode }),
      setupStudioCopy('setupStudio.snapshot.config', { handling: snapshot.configHandling }),
      setupStudioCopy('setupStudio.snapshot.section', { section: snapshot.setupSection }),
      ...existingConfig,
    ]),
    onboardingSection(setupStudioCopy('setupStudio.sections.plan'), [
      providerLine,
      setupStudioCopy('setupStudio.snapshot.skillGovernanceSummary', {
        mode: snapshot.plan.skillGovernance.mode,
        summary: snapshot.plan.skillGovernance.summary,
      }),
      setupStudioCopy('setupStudio.snapshot.webSearch', {
        provider: snapshot.plan.webSearch.provider,
      }),
      setupStudioCopy('setupStudio.snapshot.mnemos', {
        mode: snapshot.plan.memory.mode,
        scope: snapshot.plan.memory.vaultScope,
      }),
      automationLine,
      envLine,
    ]),
    onboardingSection(setupStudioCopy('setupStudio.sections.modelCheck'), modelCheckLines),
    onboardingSection(setupStudioCopy('setupStudio.sections.surfaces'), surfacesLines),
    onboardingSection(setupStudioCopy('setupStudio.sections.readiness'), readinessLines),
    onboardingSection(
      setupStudioCopy('setupStudio.sections.capabilityActions'),
      capabilityActionLines,
    ),
    onboardingSection(setupStudioCopy('setupStudio.sections.gatewayRuntime'), gatewayLines),
    onboardingSection(setupStudioCopy('setupStudio.sections.home'), [
      setupStudioCopy('setupStudio.snapshot.active', { path: snapshot.home.root }),
      setupStudioCopy('setupStudio.snapshot.source', { source: snapshot.home.source }),
      setupStudioCopy('setupStudio.snapshot.isolated', {
        value: snapshot.home.isolated
          ? setupStudioCopy('setupStudio.snapshot.yes')
          : setupStudioCopy('setupStudio.snapshot.no'),
      }),
      setupStudioCopy('setupStudio.snapshot.status', {
        command: snapshot.home.statusCommand,
      }),
      setupStudioCopy('setupStudio.snapshot.switch', {
        command: snapshot.home.switchCommand,
      }),
      setupStudioCopy('setupStudio.snapshot.migrate', {
        command: snapshot.home.migratePreviewCommand,
      }),
    ]),
    onboardingSection(setupStudioCopy('setupStudio.sections.skillGovernance'), [
      setupStudioCopy('setupStudio.snapshot.governanceMode', {
        mode: snapshot.plan.skillGovernance.mode,
      }),
      snapshot.plan.skillGovernance.summary,
      setupStudioCopy('setupStudio.snapshot.governanceSwitchLater'),
    ]),
    onboardingSection(setupStudioCopy('setupStudio.sections.whatHappensNext'), [
      setupStudioCopy('setupStudio.snapshot.noAutoStart'),
      setupStudioCopy('setupStudio.snapshot.sensitiveWork'),
      '',
      ...snapshot.hatch.commands.slice(0, 2).map((command) => `- ${command}`),
      '',
      ...snapshot.nextActions.slice(0, 3)
        .map((action) => `> ${action.label}\n  ${action.command}${action.detail ? `\n  ${action.detail}` : ''}`)
        .flatMap((line) => line.split('\n')),
    ]),
  ];
  if (snapshot.existingConfig.warnings.length > 0) {
    sections.push(onboardingSection(
      setupStudioCopy('setupStudio.sections.attention'),
      snapshot.existingConfig.warnings,
    ));
  }
  return [
    '',
    renderZavorthOnboardingPrelude(),
    '',
    renderZavorthOnboardingWordmark(),
    renderZavorthOnboardingBrandLine(),
    '',
    '',
    `o  ${orange(setupStudioCopy('setupStudio.firstLight'))}`,
    '|',
    ...sections.flat(),
  ].join('\n');
}

export function renderZavorthSetupStudioFinalReview(snapshot: ZavorthSetupStudioSnapshot): string {
  const updates = snapshot.plan.envUpdates.length;
  const provider = snapshot.plan.provider.id === 'deferred'
    ? setupStudioCopy('setupStudio.applied.providerDeferred')
    : `${snapshot.plan.provider.id}/${snapshot.plan.provider.modelId}`;
  const channels = [
    snapshot.plan.channels.telegram !== 'skip' ? 'Telegram' : null,
    snapshot.plan.channels.discord !== 'skip' ? 'Discord' : null,
    snapshot.plan.channels.slack !== 'skip' ? 'Slack' : null,
    snapshot.plan.channels.email !== 'skip' ? 'Email' : null,
  ].filter(Boolean).join(', ') || setupStudioCopy('setupStudio.snapshot.none');
  const homeMode = snapshot.home.isolated
    ? setupStudioCopy('setupStudio.snapshot.isolatedMode')
    : setupStudioCopy('setupStudio.snapshot.compatMode');
  const lines = [
    setupStudioCopy('setupStudio.review.provider', { provider }),
    setupStudioCopy('setupStudio.review.webSearch', {
      provider: snapshot.plan.webSearch.provider,
    }),
    setupStudioCopy('setupStudio.review.channels', { channels }),
    setupStudioCopy('setupStudio.review.mnemos', {
      mode: snapshot.plan.memory.mode,
      scope: snapshot.plan.memory.vaultScope,
    }),
    setupStudioCopy('setupStudio.review.home', {
      path: snapshot.home.root,
      source: snapshot.home.source,
      mode: homeMode,
    }),
    snapshot.plan.hooks.enabled
      ? setupStudioCopy('setupStudio.review.automationEnabled', {
        count: snapshot.plan.hooks.templates.length,
      })
      : setupStudioCopy('setupStudio.review.automationSkip'),
    updates === 0
      ? setupStudioCopy('setupStudio.review.envUpdatesNone')
      : setupStudioCopy('setupStudio.review.envUpdates', { count: updates }),
    '',
    setupStudioCopy('setupStudio.review.noRuntimeStarted'),
    setupStudioCopy('setupStudio.review.sensitiveActions'),
  ];
  return compactSection(setupStudioCopy('setupStudio.review.title'), lines);
}

export function renderZavorthSetupAppliedSummary(snapshot: ZavorthSetupStudioSnapshot, _result: {
  written: boolean;
  keys: string[];
  envFile: string;
  backupFile?: string | null;
  removedKeys?: string[];
}): string {
  const provider = snapshot.plan.provider.id === 'deferred'
    ? setupStudioCopy('setupStudio.applied.providerDeferred')
    : `${snapshot.plan.provider.id} / ${snapshot.plan.provider.modelId}`;
  const none = setupStudioCopy('setupStudio.snapshot.none');
  const channels = [
    snapshot.plan.channels.telegram !== 'skip' ? 'Telegram' : null,
    snapshot.plan.channels.discord !== 'skip' ? 'Discord' : null,
    snapshot.plan.channels.slack !== 'skip' ? 'Slack' : null,
    snapshot.plan.channels.email !== 'skip' ? 'Email' : null,
  ].filter(Boolean).join(', ') || none;

  const providerStatus = snapshot.plan.provider.id !== 'deferred'
    ? `\u001b[32m\u2713\u001b[0m ${provider}`
    : `\u001b[33m\u25cb\u001b[0m ${provider}`;
  const channelStatus = channels !== none
    ? `\u001b[32m\u2713\u001b[0m ${channels}`
    : `\u001b[33m\u25cb\u001b[0m ${setupStudioCopy('setupStudio.applied.channelsNone')}`;

  const lines = [
    '',
    `  ${orange(setupStudioCopy('setupStudio.applied.configuration'))}`,
    `    ${setupStudioCopy('setupStudio.applied.provider', { provider: providerStatus })}`,
    channels !== none
      ? `    ${setupStudioCopy('setupStudio.applied.channels', { channels: channelStatus })}`
      : null,
    `    ${setupStudioCopy('setupStudio.applied.governance', { mode: snapshot.plan.skillGovernance.mode })}`,
    `    ${setupStudioCopy('setupStudio.applied.memory', { mode: snapshot.plan.memory.mode })}`,
    '',
    `  ${orange(setupStudioCopy('setupStudio.applied.nextSteps'))}`,
    `    ${warm('zavorth chat')}          ${setupStudioCopy('setupStudio.applied.nextChat')}`,
    snapshot.plan.provider.id === 'deferred'
      ? `    ${warm('zavorth providers')}     ${setupStudioCopy('setupStudio.applied.nextProviders')}`
      : null,
    channels === none
      ? `    ${warm('zavorth channels')}      ${setupStudioCopy('setupStudio.applied.nextChannels')}`
      : null,
    `    ${warm('zavorth doctor')}        ${setupStudioCopy('setupStudio.applied.nextDoctor')}`,
    '',
  ].filter((line): line is string => Boolean(line));
  return compactSection(setupStudioCopy('setupStudio.applied.title'), lines);
}

export function renderZavorthOnboardingWordmark(): string {
  return ZAVORTH_ONBOARDING_WORDMARK
    .map((line) => `  ${paintBannerLine(line)}`)
    .join('\n');
}

export function renderZavorthOnboardingBrandLine(): string {
  const title = 'ZAVORTH';
  const bannerWidth = Math.max(...ZAVORTH_ONBOARDING_WORDMARK.map((line) => visibleLength(line)));
  const pad = Math.max(0, bannerWidth - visibleLength(title));
  return `${' '.repeat(2 + Math.floor(pad / 2))}${orange(title)}`;
}

export function renderZavorthOnboardingPrelude(): string {
  return `${orange('Zavorth')} ${soft('1.1.0')} ${muted('(local)')}`;
}

export function renderZavorthSetupSecurityNotice(): string {
  return setupSecurityNoticeLines().flatMap((line) => wrapLine(line, 78)).map((line) => {
    if (line.startsWith('zavorth ')) return orange(line);
    return line;
  }).join('\n');
}

function setupSecurityNoticeLines(options: { compact?: boolean } = {}): string[] {
  if (options.compact) {
    return [
      setupStudioCopy('setupStudio.security.compactRoutes'),
      setupStudioCopy('setupStudio.security.compactSandbox'),
      setupStudioCopy('setupStudio.security.compactNoSecrets'),
    ];
  }
  return [
    setupStudioCopy('setupStudio.security.localFirst'),
    setupStudioCopy('setupStudio.security.approval'),
    setupStudioCopy('setupStudio.security.pairing'),
    '',
    setupStudioCopy('setupStudio.security.keepSecrets'),
    setupStudioCopy('setupStudio.security.audit'),
  ];
}

function onboardingSection(title: string, lines: string[]): string[] {
  const cleanLines = lines.length ? lines : [''];
  const width = Math.min(82, Math.max(
    50,
    title.length + 8,
    ...cleanLines.map((line) => Math.min(visibleLength(line) + 4, 82)),
  ));
  const top = `o  ${orange(title)} ${'-'.repeat(Math.max(1, width - title.length - 5))}+`;
  const body = cleanLines.flatMap((line) => wrapLine(line, width - 4))
    .map((line) => `|  ${line.padEnd(width - 4)} |`);
  return [
    top,
    ...body,
    `+${'-'.repeat(width - 1)}+`,
    '|',
  ];
}

function compactSection(title: string, lines: string[]): string {
  const cleanLines = lines.length ? lines : [''];
  const width = Math.min(72, Math.max(
    44,
    title.length + 8,
    ...cleanLines.map((line) => Math.min(visibleLength(line) + 4, 72)),
  ));
  const top = `o  ${orange(title)} ${'-'.repeat(Math.max(1, width - title.length - 5))}+`;
  const body = cleanLines.flatMap((line) => wrapLine(line, width - 4))
    .map((line) => `|  ${line.padEnd(width - 4)} |`);
  return [
    top,
    ...body,
    `+${'-'.repeat(width - 1)}+`,
  ].join('\n');
}

function wrapLine(value: string, width: number): string[] {
  if (!value) return [''];
  if (visibleLength(value) <= width) return [value];
  const out: string[] = [];
  let current = '';
  for (const word of value.split(/\s+/u)) {
    const next = current ? `${current} ${word}` : word;
    if (visibleLength(next) > width && current) {
      out.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out;
}

function visibleLength(value: string): number {
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/\x1b\[[0-9;]*m/gu, '').length;
}

function orange(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) return value;
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) return value;
  // Product brand green `#00e88f` (orange brand retired)
  return `\u001b[38;2;0;232;143m${value}\u001b[0m`;
}

function warm(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) return value;
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) return value;
  return `\u001b[38;2;255;151;109m${value}\u001b[0m`;
}

function soft(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) return value;
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) return value;
  return `\u001b[38;2;255;214;179m${value}\u001b[0m`;
}

function muted(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) return value;
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) return value;
  return `\u001b[38;2;150;142;137m${value}\u001b[0m`;
}

function paintBannerLine(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) return value;
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) return value;
  return Array.from(value).map((char) => {
    if (char === '█') return `\u001b[38;2;0;232;143m${char}\u001b[0m`;
    if ('╗╔╝╚║═'.includes(char)) return `\u001b[38;2;200;90;18m${char}\u001b[0m`;
    return char;
  }).join('');
}

const ZAVORTH_ONBOARDING_WORDMARK = [
  '███████╗ █████╗ ██╗   ██╗ ██████╗ ██████╗ ████████╗██╗  ██╗',
  '╚══███╔╝██╔══██╗██║   ██║██╔═══██╗██╔══██╗╚══██╔══╝██║  ██║',
  '  ███╔╝ ███████║██║   ██║██║   ██║██████╔╝   ██║   ███████║',
  ' ███╔╝  ██╔══██║╚██╗ ██╔╝██║   ██║██╔══██╗   ██║   ██╔══██║',
  '███████╗██║  ██║ ╚████╔╝ ╚██████╔╝██║  ██║   ██║   ██║  ██║',
  '╚══════╝╚═╝  ╚═╝  ╚═══╝   ╚═════╝ ╚═╝  ╚═╝   ╚═╝   ╚═╝  ╚═╝',
];
