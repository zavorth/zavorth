/**
 * Zavorth Doctor CLI Command
 *
 * Presentation command handler for `zavorth doctor` and `zavorth setup doctor`.
 * Delegates to ProviderDoctorService for clean, structured diagnostics.
 * Presents a modern, refined terminal UX showing active user providers.
 */

import { ProviderDoctorService } from '../../../domain/providers/application/services/ProviderDoctorService.js';
import type { ProviderDoctorReport } from '../../../domain/providers/domain/models/ProviderDoctorModels.js';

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

function deduplicateConfiguredProviders(report: ProviderDoctorReport): typeof report.providers {
  const configured = report.providers.filter((p) => p.configured);
  const seenKeys = new Map<string, typeof report.providers[number]>();

  for (const p of configured) {
    const key = p.activeSecretKey || p.name;
    if (!seenKeys.has(key)) {
      seenKeys.set(key, p);
    }
  }

  return Array.from(seenKeys.values());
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
  Evaluates runtime posture, provider availability, and multimodal readiness.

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

  const activeProviders = deduplicateConfiguredProviders(report);
  const lines: string[] = [];

  if (report.ready) {
    const count = activeProviders.length;
    const providerWord = count === 1 ? 'provider' : 'providers';
    lines.push(`Status: Ready • ${count} ${providerWord} connected`);
    lines.push('');
    lines.push('Active Providers:');
    for (const p of activeProviders) {
      const mode = p.supportsVision ? 'Multimodal' : 'Text-only';
      lines.push(`✓ ${p.name.padEnd(18)} ${p.modelHint.padEnd(16)} (${mode})`);
    }

    lines.push('');
    lines.push('Capabilities:');
    if (report.contentNegotiation.active) {
      lines.push('✓ Vision & multimodal processing active');
    } else {
      lines.push('• Text-only processing active');
    }

    lines.push('');
    lines.push('Quick Commands:');
    lines.push('• zavorth desktop             Open desktop interface');
    lines.push('• zavorth setup               Manage provider credentials');
  } else {
    lines.push('Status: Setup Required • No active providers');
    lines.push('');
    lines.push('No AI provider credentials detected in your environment.');
    lines.push('');
    lines.push('Quick Commands:');
    lines.push('• zavorth setup interactive   Create API key template');
    lines.push('• zavorth setup status        View recommended providers');
  }

  if (options.verbose) {
    lines.push('');
    lines.push('Diagnostic Details:');
    lines.push(`• Total providers in catalog: ${report.totalProvidersCount}`);
    lines.push(`• Timestamp: ${report.timestamp}`);
    lines.push(`• Content negotiation ready: ${report.contentNegotiation.active ? 'YES' : 'NO'}`);
  }

  process.stdout.write(renderModernCard('Zavorth Doctor', lines));
  return report.ready ? 0 : 1;
}
