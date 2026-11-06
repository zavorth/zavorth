/**
 * Zavorth Setup CLI Command
 *
 * Presentation command handler for `zavorth setup`.
 * Delegates to InteractiveSetupService and ProviderDoctorService.
 */

import { InteractiveSetupService } from '../../../domain/providers/application/services/InteractiveSetupService.js';
import { runZavorthDoctorCommand } from '../doctor/ZavorthDoctorCommand.js';

export async function runZavorthSetupCommand(
  args: readonly string[] = [],
  service: InteractiveSetupService = new InteractiveSetupService(),
): Promise<number> {
  const isHelp = args.includes('--help') || args.includes('-h');
  const posArgs = args.filter((a) => !a.startsWith('-')).map((a) => a.toLowerCase());
  const subCommand = posArgs[0] || 'status';

  if (isHelp || subCommand === 'help') {
    process.stdout.write(`
Usage: zavorth setup [subcommand] [options]

Description:
  Guides and manages provider onboarding and environment configuration.

Subcommands:
  status        Show current provider setup status and recommendations (default)
  doctor        Run full provider and content negotiation health checks
  interactive   Generate setup template and show configuration paths
  apply         Show how to load user-local environment secrets
  token         Inspect management token status

Options:
  -h, --help    Display this help message
`);
    return 0;
  }

  if (subCommand === 'doctor') {
    return runZavorthDoctorCommand(args.filter((a) => a !== 'doctor'));
  }

  if (subCommand === 'token') {
    const tokenStatus = service.checkTokenStatus();
    process.stdout.write(`
Management Token Status:
  Configured: ${tokenStatus.configured ? 'YES' : 'NO'}
  Local Path: ${tokenStatus.localPath || 'Not found'}
  Local Token Present: ${tokenStatus.hasLocalToken ? 'YES' : 'NO'}
${tokenStatus.tokenPrefix ? `  Prefix: ${tokenStatus.tokenPrefix}\n` : ''}
`);
    return 0;
  }

  if (subCommand === 'apply') {
    const plan = service.createSetupPlan();
    process.stdout.write(`
Setup Apply:
  Target Local Secrets: ${plan.targetEnvPath}
  State Directory: ${plan.stateDir}

To apply secrets:
  1. Edit or populate: ${plan.targetEnvPath}
  2. Start Zavorth, which automatically loads your local secrets on launch.
`);
    return 0;
  }

  if (subCommand === 'interactive') {
    const { templatePath, keyCount } = service.generateTemplateFile();
    process.stdout.write(`
Interactive Setup:
  Template created: ${templatePath}
  Recommended provider keys included: ${keyCount}

Next Steps:
  1. Open ${templatePath} and paste your API keys.
  2. Run \`zavorth doctor\` to verify connectivity.
`);
    return 0;
  }

  // Default: status
  const plan = service.createSetupPlan();
  const lines: string[] = [
    '==============================================================',
    '                   Zavorth Setup Status                       ',
    '==============================================================',
    `State Directory: ${plan.stateDir}`,
    `Local Env Path:  ${plan.targetEnvPath}`,
    '',
    'Recommended Providers to Configure:',
  ];

  for (const p of plan.recommendedProviders) {
    lines.push(`  - ${p.label.padEnd(14)} (${p.envKey}) -> default model: ${p.recommendedModel}`);
  }

  lines.push('');
  lines.push('Actions:');
  lines.push('  zavorth setup interactive   Create template with recommended keys');
  lines.push('  zavorth doctor              Run comprehensive provider health check');
  lines.push('==============================================================\n');

  process.stdout.write(lines.join('\n'));
  return 0;
}
