/**
 * Zavorth Doctor CLI Command
 *
 * Presentation command handler for `zavorth doctor` and `zavorth setup doctor`.
 * Delegates to ProviderDoctorService for clean, structured diagnostics.
 */

import { ProviderDoctorService } from '../../../domain/providers/application/services/ProviderDoctorService.js';

export interface DoctorCommandOptions {
  readonly json?: boolean;
  readonly verbose?: boolean;
}

export function parseDoctorArgs(args: readonly string[]): {
  readonly isHelp: boolean;
  readonly options: DoctorCommandOptions;
} {
  const isHelp = args.includes('--help') || args.includes('-h');
  const json = args.includes('--json');
  const verbose = args.includes('--verbose') || args.includes('-v');

  return {
    isHelp,
    options: { json, verbose },
  };
}

export async function runZavorthDoctorCommand(
  args: readonly string[] = [],
  service: ProviderDoctorService = new ProviderDoctorService(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const { isHelp, options } = parseDoctorArgs(args);

  if (isHelp) {
    process.stdout.write(`
Usage: zavorth doctor [options]

Description:
  Evaluates runtime posture, provider availability, and multimodal content negotiation readiness.

Options:
  --json     Output raw diagnostic report in JSON format
  --verbose  Show detailed diagnostic information for all providers
  -h, --help Display this help message
`);
    return 0;
  }

  const report = service.auditUniversalProviders(env);

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return report.ready ? 0 : 1;
  }

  const lines: string[] = [
    '==============================================================',
    '                   Zavorth Runtime Doctor                     ',
    '==============================================================',
    `Timestamp: ${report.timestamp}`,
    `Overall Ready: ${report.ready ? '[YES]' : '[NO]'}`,
    `Configured Providers: ${report.configuredCount} of ${report.totalProvidersCount}`,
    '',
    'Content Negotiation & Multimodal Posture:',
    `  Multimodal Active: ${report.contentNegotiation.active ? 'YES' : 'NO'}`,
    `  Multimodal Providers: ${report.contentNegotiation.multimodalReadyProviders.length ? report.contentNegotiation.multimodalReadyProviders.join(', ') : 'None (Text-only conversion active)'}`,
    `  Text-Only Providers: ${report.contentNegotiation.textOnlyProviders.length ? report.contentNegotiation.textOnlyProviders.join(', ') : 'None'}`,
    '',
    'Providers Summary:',
  ];

  const providersToShow = options.verbose
    ? report.providers
    : report.providers.filter((p) => p.configured);

  if (providersToShow.length === 0) {
    lines.push('  No configured providers found. Run `zavorth setup` to configure.');
  } else {
    for (const p of providersToShow) {
      const statusIcon = p.configured ? '[OK]' : '[ ]';
      const visionIcon = p.supportsVision ? '(vision)' : '(text)';
      lines.push(`  ${statusIcon} ${p.name.padEnd(16)} [${p.category}] ${visionIcon} model: ${p.modelHint}`);
    }
  }

  if (report.recommendations.length > 0) {
    lines.push('');
    lines.push('Recommendations:');
    for (const rec of report.recommendations) {
      lines.push(`  - ${rec}`);
    }
  }

  if (report.nextActions.length > 0) {
    lines.push('');
    lines.push('Suggested Next Action:');
    for (const act of report.nextActions) {
      lines.push(`  > ${act}`);
    }
  }

  lines.push('==============================================================\n');
  process.stdout.write(lines.join('\n'));

  return report.ready ? 0 : 1;
}
