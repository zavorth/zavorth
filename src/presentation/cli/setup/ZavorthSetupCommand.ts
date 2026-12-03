/**
 * Zavorth Setup CLI Command
 *
 * Presentation command handler for `zavorth setup` and `zavorth onboard`.
 * Integrates OnboardingApplicationService, ProviderMeshDiscoveryService,
 * InteractiveSetupService, and ProviderDoctorService.
 * Presents a modern, refined terminal UX across interactive and headless modes.
 */

import * as readline from 'node:readline/promises';
import { stdin as processStdin, stdout as processStdout } from 'node:process';
import { InteractiveSetupService } from '../../../domain/providers/application/services/InteractiveSetupService.js';
import { runZavorthDoctorCommand } from '../doctor/ZavorthDoctorCommand.js';
import { OnboardingApplicationService } from '../../../domain/onboarding/application/services/OnboardingApplicationService.js';
import { ExperienceProfileValue } from '../../../domain/onboarding/domain/value-objects/ExperienceProfileValue.js';
import type { OnboardingProfileId } from '../../../domain/onboarding/contracts/OnboardingContracts.js';
import { envString } from '@zavorth/config/runtimeEnv';

function renderModernCard(title: string, lines: string[]): string {
  let contentWidth = 58;
  for (const line of lines) {
    if (line.length > contentWidth) {
      contentWidth = line.length;
    }
  }

  const dashesNeeded = Math.max(0, contentWidth - title.length + 1);
  const top = `╭─ ${title} ${'─'.repeat(dashesNeeded)}╮`;
  const bottom = `╰${'─'.repeat(contentWidth + 4)}╯`;
  const body = lines.map((l) => `│  ${l.padEnd(contentWidth)}  │`);

  return [top, ...body, bottom].join('\n') + '\n';
}

function formatDisplayPath(filePath: string): string {
  const home = envString('HOME') || envString('USERPROFILE') || '';
  if (home && filePath.startsWith(home)) {
    return '~' + filePath.slice(home.length).replace(/\\/g, '/');
  }
  return filePath.replace(/\\/g, '/');
}

async function runSetupWizard(
  args: readonly string[],
  onboardingService: OnboardingApplicationService,
): Promise<number> {
  const isJson = args.includes('--json');
  const isQuick = args.includes('--quick') || args.includes('-q') || args.includes('-y') || args.includes('--yes');

  let requestedProfile: string | null = null;
  const profileFlagIdx = args.findIndex((a) => a === '--profile');
  if (profileFlagIdx !== -1 && args[profileFlagIdx + 1]) {
    requestedProfile = args[profileFlagIdx + 1];
  } else {
    const inline = args.find((a) => a.startsWith('--profile='));
    if (inline) {
      requestedProfile = inline.split('=')[1];
    }
  }

  let requestedProvider: string | null = null;
  const providerFlagIdx = args.findIndex((a) => a === '--provider');
  if (providerFlagIdx !== -1 && args[providerFlagIdx + 1]) {
    requestedProvider = args[providerFlagIdx + 1];
  } else {
    const inline = args.find((a) => a.startsWith('--provider='));
    if (inline) {
      requestedProvider = inline.split('=')[1];
    }
  }

  const isInteractive = Boolean(processStdout.isTTY && processStdin.isTTY && !isQuick);

  let selectedProfileId: OnboardingProfileId = 'developer';
  if (requestedProfile) {
    try {
      selectedProfileId = ExperienceProfileValue.create(requestedProfile).Id;
    } catch {
      selectedProfileId = 'developer';
    }
  }

  if (isInteractive && !requestedProfile) {
    const rl = readline.createInterface({ input: processStdin, output: processStdout });
    try {
      process.stdout.write(`
╭─ Zavorth Experience Profile Selection ──────────────────────────────╮
│                                                                      │
│  [1] Personal   - Autonomous routine tasks, reminders & messaging     │
│  [2] Creator    - Balanced content, research, notes & draft polish   │
│  [3] Developer  - Advanced repos, code review, diffs & subagents     │
│  [4] Business   - Governed approvals, audit trails, policy & receipts │
│  [5] Power      - Governed full-depth orchestration & device control │
│                                                                      │
╰──────────────────────────────────────────────────────────────────────╯
`);
      const answer = await rl.question('Select profile [1-5, default: 3 (Developer)]: ');
      const trimmed = answer.trim();
      if (trimmed === '1' || trimmed.toLowerCase() === 'personal') {
        selectedProfileId = 'personal';
      } else if (trimmed === '2' || trimmed.toLowerCase() === 'creator') {
        selectedProfileId = 'creator';
      } else if (trimmed === '3' || trimmed.toLowerCase() === 'developer' || trimmed === '') {
        selectedProfileId = 'developer';
      } else if (trimmed === '4' || trimmed.toLowerCase() === 'business') {
        selectedProfileId = 'business';
      } else if (trimmed === '5' || trimmed.toLowerCase() === 'power') {
        selectedProfileId = 'power';
      }
    } finally {
      rl.close();
    }
  }

  onboardingService.selectProfile({ userId: 'local-user', profileId: selectedProfileId });

  const discovery = await onboardingService.discoverProviders();

  if (requestedProvider) {
    onboardingService.linkProvider({
      userId: 'local-user',
      provider: {
        providerId: requestedProvider,
        configuredAt: new Date().toISOString(),
        source: 'user_selected',
      },
    });
  } else if (discovery.recommended) {
    await onboardingService.autoLinkBestProvider('local-user');
  }

  const snapshot = onboardingService.complete({
    userId: 'local-user',
    profileId: selectedProfileId,
    surface: 'cli',
  });

  if (isJson) {
    process.stdout.write(JSON.stringify({ success: true, snapshot, discovery }, null, 2) + '\n');
    return 0;
  }

  const linked = snapshot.linkedProvider;
  const providerLabel = linked
    ? `${linked.providerId} (${linked.modelId || 'default'}) [${linked.source}]`
    : 'None configured yet';

  const lines = [
    `Profile:        ${snapshot.profileId || 'developer'}`,
    `Daily Mode:     ${snapshot.posture?.dailyMode ?? 'unknown'}`,
    `Autonomy:       ${snapshot.posture?.autonomy ?? 'unknown'}`,
    `Linked AI:      ${providerLabel}`,
    `Surface:        CLI`,
    '',
    `Status:         ${snapshot.completed ? 'Ready' : 'Pending'}`,
    '',
    'Next steps:',
    '• zavorth chat       Start conversational session',
    '• zavorth doctor     Run connectivity health checks',
    '• zavorth desktop    Open the desktop application',
  ];

  process.stdout.write(renderModernCard('Zavorth Day-Zero Setup Complete', lines));
  return 0;
}

export async function runZavorthSetupCommand(
  args: readonly string[] = [],
  service: InteractiveSetupService = new InteractiveSetupService(),
  onboardingService: OnboardingApplicationService = new OnboardingApplicationService({ projectRoot: process.cwd() }),
): Promise<number> {
  const isHelp = args.includes('--help') || args.includes('-h');
  const posArgs = args.filter((a) => !a.startsWith('-')).map((a) => a.toLowerCase());
  const subCommand = posArgs[0] || (args.includes('--quick') || args.includes('-y') ? 'wizard' : 'status');

  if (isHelp || subCommand === 'help') {
    process.stdout.write(`
Usage: zavorth setup [subcommand] [options]

Description:
  Guides and manages experience profile, provider credentials and environment configuration.

Subcommands:
  wizard        Run interactive onboarding wizard (profiles + zero-config providers)
  status        Show current setup status and posture (default)
  doctor        Run full provider and multimodal health checks
  interactive   Generate setup template and show configuration paths
  apply         Show how to load user-local environment secrets
  token         Inspect management token status
  reset         Reset onboarding lifecycle state to default

Options:
  --profile <id> Set experience profile (personal, creator, developer, business, power)
  --provider <id> Connect specific provider
  --quick, -y   Quick zero-config automated setup
  --json        Output result as JSON
  -h, --help    Display this help message
`);
    return 0;
  }

  if (subCommand === 'wizard' || subCommand === 'onboard' || args.includes('--wizard') || args.includes('--quick')) {
    return runSetupWizard(args, onboardingService);
  }

  if (subCommand === 'reset') {
    onboardingService.reset('local-user');
    process.stdout.write(
      renderModernCard('Zavorth Setup Reset', ['Onboarding lifecycle state has been reset to initial clean state.']),
    );
    return 0;
  }

  if (subCommand === 'doctor') {
    return runZavorthDoctorCommand(args.filter((a) => a !== 'doctor'));
  }

  if (subCommand === 'token') {
    const tokenStatus = service.checkTokenStatus();
    const lines: string[] = [
      `Status:      ${tokenStatus.configured ? 'Configured' : 'Not configured'}`,
      `Local Token: ${tokenStatus.hasLocalToken ? 'Present' : 'Not found'}`,
    ];
    if (tokenStatus.tokenPrefix) {
      lines.push(`Prefix:      ${tokenStatus.tokenPrefix}`);
    }
    if (tokenStatus.localPath) {
      lines.push(`Config File: ${formatDisplayPath(tokenStatus.localPath)}`);
    }

    process.stdout.write(renderModernCard('Zavorth Management Token', lines));
    return 0;
  }

  if (subCommand === 'apply') {
    const plan = service.createSetupPlan();
    const envInfo = typeof service.describeLocalEnv === 'function' ? service.describeLocalEnv() : null;
    const displayPath = formatDisplayPath(envInfo?.path ?? plan.targetEnvPath);
    const lines: string[] = [`Secrets File: ${displayPath}`, ''];

    if (envInfo) {
      if (envInfo.exists) {
        lines.push('Keys (names only, values are never printed):');
        if (envInfo.keyNames.length > 0) {
          for (const key of envInfo.keyNames) {
            lines.push(`  ${key}`);
          }
        } else {
          lines.push('  (no keys yet)');
        }
        lines.push('', 'Load into your shell:', `  set -a; . "${displayPath}"; set +a`);
      } else {
        lines.push(
          'No user-local env file yet.',
          '',
          'Create keys with TTY guided setup:',
          '  zavorth setup interactive',
          '',
          'Or copy data/setup.env.example and set keys in your shell profile.',
        );
      }
    } else {
      lines.push(
        'Instructions:',
        `1. Populate API keys in ${displayPath}`,
        '2. Zavorth loads your secrets automatically on launch',
      );
    }

    process.stdout.write(renderModernCard('Zavorth Setup Apply', lines));
    return envInfo ? (envInfo.exists && envInfo.keyNames.length > 0 ? 0 : 1) : 0;
  }

  if (subCommand === 'interactive') {
    const { templatePath, keyCount } = service.generateTemplateFile();
    const displayPath = formatDisplayPath(templatePath);
    const lines: string[] = [
      `Template created: ${displayPath}`,
      `Recommended provider keys included: ${keyCount}`,
      '',
      'Next Steps:',
      `1. Open ${displayPath} and paste your API key(s)`,
      '2. Run `zavorth doctor` to verify connectivity',
    ];

    process.stdout.write(renderModernCard('Zavorth Interactive Setup', lines));
    return 0;
  }

  // Default: status
  const plan = service.createSetupPlan();
  const displayConfig = formatDisplayPath(plan.targetEnvPath);
  const snapshot = onboardingService.getSnapshot('local-user');
  const profileLabel = snapshot.profileId
    ? `${snapshot.profileId} (${snapshot.posture?.dailyMode ?? 'unknown'} / ${snapshot.posture?.autonomy ?? 'unknown'})`
    : 'Not configured (run zavorth setup wizard)';

  const lines: string[] = [
    `Profile:       ${profileLabel}`,
    `Onboarding:    ${snapshot.completed ? 'Completed' : 'Pending'}`,
    `Configuration: ${displayConfig}`,
    '',
    'Recommended Providers:',
  ];

  for (const p of plan.recommendedProviders) {
    lines.push(`• ${p.label.padEnd(16)} (export ${p.envKey}="...")`);
  }

  lines.push('');
  lines.push('Quick Commands:');
  lines.push('• zavorth setup wizard        Run interactive multi-surface onboarding');
  lines.push('• zavorth setup interactive   Create local template file');
  lines.push('• zavorth doctor              Verify provider connectivity');
  lines.push('• zavorth desktop             Open desktop interface');

  process.stdout.write(renderModernCard('Zavorth Setup Status', lines));
  return 0;
}
