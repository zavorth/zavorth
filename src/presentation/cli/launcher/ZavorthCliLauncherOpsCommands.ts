#!/usr/bin/env node
/**
 * CLI builtin launcher — ops command slice.
 *
 * The operational tail of the builtin launcher: offline gateway, the doctor
 * family (convergence, product hardening, premium, runtime resource,
 * operational security), continuous security monitoring, security presets,
 * runtime budget, minimal kernel, AI-first default, the minimal runtime
 * namespace, echo/serve/ui spawn forwards, the second live-namespace check and
 * the unknown-command suggestion machinery (prefix + Levenshtein near-match).
 * Returns null when no command matches so the launcher chain can end.
 */

import path from 'path';
import {
  isZavorthLiveNamespaceCommand,
  runZavorthLiveNamespaceCommand,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliLiveNamespaces.ts';
import {
  logCliError,
  npmInherited,
  printCliPanel,
  projectRoot,
  PUBLIC_COMMANDS,
  readDurationMsFlag,
  readNumberFlag,
  readStringFlag,
  runningFromDist,
  spawnInherited,
  entryDir,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliCommandRuntime.ts';
import {
  runZavorthConvergenceDoctor,
  runZavorthProductHardeningDoctor,
  runProductizationProtectedRuntime,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliExperienceCommands.ts';
import { runZavorthMinimalRuntimeNamespace } from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliMinimalRuntimeNamespace.ts';
import {
  runPremiumDoctor,
  runRuntimeResourceDoctor,
  runOperationalSecurityDoctor,
  runContinuousSecurityMonitor,
  runSecurityOperationalPreset,
  runMinimalKernel,
  runAiFirstOwnerControlledDefault,
  runZavorthEchoWakeCommand,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliSystemCommands.ts';

export async function runZavorthCliLauncherOpsCommands(
  command: string,
  restArgs: string[],
): Promise<number | null> {
  if (command === 'offline-gateway') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      const { ChannelGatewayFactory } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/gateways/ChannelGatewayFactory.ts');
      const supportedHint = ChannelGatewayFactory.listSupportedChannelIds().join(', ');
      return printCliPanel('Zavorth offline-gateway', [
        'Usage: zavorth offline-gateway [options]',
        '',
        'Runs an offline channel gateway dialogue session with local adapters.',
        'Any registered channel is accepted; future channels are discovered automatically.',
        '',
        'Options:',
        '  -h, --help           Display help for command',
        `  --channel=<channel>  Channel to run. Known: ${supportedHint}. Default: slack`,
        '  --userId=<userId>    Sender user ID. Default: local-user',
        '  --chatId=<chatId>    Conversation/channel ID. Default: local-chat',
        '  --isGroup            Run a group message (defaults to false)',
        '',
        'Examples:',
        '  zavorth offline-gateway --channel=telegram',
        '  zavorth offline-gateway --channel=slack',
        '  zavorth offline-gateway --channel=whatsapp --userId=operator',
      ], 'info');
    }
    const { runZavorthLocalGatewayCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthLocalGatewayCommand.ts');
    return runZavorthLocalGatewayCommand(restArgs);
  }

  if (command === 'doctor' && ['convergence', 'native-convergence'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
    return runZavorthConvergenceDoctor(restArgs.slice(1));
  }

  if (command === 'doctor' && ['product-hardening', 'hardening', 'maturity', 'product-maturity'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
    return runZavorthProductHardeningDoctor(restArgs.slice(1));
  }

  if (command === 'doctor') {
    const firstDoctorArg = String(restArgs.find((arg) => !arg.startsWith('--')) || '').trim().toLowerCase();
    const specializedDoctorTopics = new Set([
      'runtime',
      'security',
      'capabilities',
      'capability-registry',
      'profiles',
      'runtime-profiles',
      'contracts',
      'runtime-contracts',
      'activation',
      'capability-activation',
      'activation-ledger',
      'activation-receipts',
      'receipts',
      'activation-replay',
      'activation-rollback',
      'replay',
      'retention',
      'runtime-retention',
      'mode',
      'runtime-mode',
      'mode-governor',
      'sidecars',
      'sidecar-manager',
    ]);
    if (!firstDoctorArg || firstDoctorArg === 'premium') {
      return runPremiumDoctor(firstDoctorArg === 'premium' ? restArgs.slice(1) : restArgs);
    }
    if (!specializedDoctorTopics.has(firstDoctorArg) && !restArgs.includes('--simple') && !restArgs.includes('--advanced')) {
      return runPremiumDoctor(restArgs);
    }
  }

  if (
    command === 'doctor'
    && (restArgs.includes('--simple') || restArgs.includes('--advanced'))
  ) {
    return runProductizationProtectedRuntime('all', restArgs);
  }

  if (command === 'doctor' && String(restArgs[0] || '').trim().toLowerCase() === 'runtime') {
    return runRuntimeResourceDoctor(restArgs.slice(1), restArgs.includes('--budget') || restArgs.includes('--strict'));
  }

  if (
    command === 'doctor'
    && ['security'].includes(String(restArgs[0] || '').trim().toLowerCase())
  ) {
    return runOperationalSecurityDoctor(restArgs.slice(1));
  }

  if (
    command === 'security'
    && ['continuous', 'monitor', 'baseline'].includes(String(restArgs[0] || '').trim().toLowerCase())
  ) {
    return runContinuousSecurityMonitor(restArgs);
  }

  if (
    command === 'security'
    && ['preset', 'presets'].includes(String(restArgs[0] || '').trim().toLowerCase())
  ) {
    return runSecurityOperationalPreset(restArgs.slice(1));
  }

  if (
    command === 'security'
    && ['doctor', 'status', 'check'].includes(String(restArgs[0] || 'doctor').trim().toLowerCase())
  ) {
    return runOperationalSecurityDoctor(restArgs.slice(1));
  }

  if (command === 'budget' && String(restArgs[0] || '').trim().toLowerCase() === 'runtime') {
    return runRuntimeResourceDoctor(restArgs.slice(1), true);
  }

  if (
    (command === 'core' || command === 'start')
    && ['minimal', 'kernel'].includes(String(restArgs[0] || '').trim().toLowerCase())
  ) {
    return runMinimalKernel(restArgs.slice(1));
  }

  if (command === 'ai-first' || command === 'aifirst') {
    return runAiFirstOwnerControlledDefault(restArgs);
  }

  const minimalRuntimeExitCode = await runZavorthMinimalRuntimeNamespace({
    command,
    restArgs,
    projectRoot,
    logCliError,
    printCliPanel,
    readDurationMsFlag,
    readNumberFlag,
    readStringFlag,
  });
  if (minimalRuntimeExitCode !== null) {
    return minimalRuntimeExitCode;
  }

  if (command === 'echo' || command === 'voice' || command === 'voz') {
    if (String(restArgs[0] || '').trim().toLowerCase() === 'wake') {
      return runZavorthEchoWakeCommand(restArgs.slice(1));
    }
    return npmInherited(['start'], path.join(projectRoot, 'agent'));
  }

  if (command === 'serve' || command === 'server' || command === 'api') {
    if (runningFromDist) {
      return spawnInherited(process.execPath, [path.join(entryDir, 'gateways', 'index.js')], projectRoot);
    }
    return npmInherited(['exec', 'tsx', '--', 'src/gateways/index.ts'], projectRoot);
  }

  if (command === 'ui') {
    return spawnInherited(process.execPath, [path.join(projectRoot, 'scripts', 'start-echo-stack.mjs')], projectRoot);
  }

  // Physical/transactional connector suite: routes `zavorth connect …` to
  // the real command handlers (WhatsApp QR pairing included) before the
  // live namespace machinery can shadow it with a read-only surface.
  if (command === 'connect') {
    const { handleZavorthConnectCliCommand } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/commands/ZavorthConnectCliCommand.ts');
    let out = '';
    const writer = {
      line: (t: string) => { out += `${t}\n`; },
      error: (e: string) => { out += `${e}\n`; },
    };
  // User-facing connect commands run clean: infrastructure logs
  // (SQLite, provider config, adapter registry) stay in the debug file.
  process.env.ZAVORTH_QUIET = '1';
    const result = await handleZavorthConnectCliCommand({
      args: restArgs,
      flags: {
        command: 'connect',
        repl: false,
        json: restArgs.includes('--json'),
        live: false,
        userId: 'cli',
        platform: 'web',
        chatId: 'cli',
        sessionId: 'cli',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer,
    });
    process.stdout.write(out);
    return result.ok ? 0 : 1;
  }

  if (isZavorthLiveNamespaceCommand(command)) {
    const result = await runZavorthLiveNamespaceCommand({
      projectRoot,
      command,
      args: restArgs,
    });
    process.stdout.write(result.output);
    return result.exitCode;
  }

  const suggestion = resolveCommandSuggestion(command);
  if (suggestion) {
    return printCommandSuggestion(command, suggestion);
  }

  return null;
}

function resolveCommandSuggestion(command: string): string[] | null {
  const normalized = String(command || '').trim().toLowerCase();
  if (normalized.length < 2 || normalized.includes(' ') || normalized.startsWith('-')) {
    return null;
  }
  if (PUBLIC_COMMANDS.includes(normalized)) {
    return null;
  }
  const prefixMatches = PUBLIC_COMMANDS
    .filter((item) => item.startsWith(normalized))
    .slice(0, 5);
  if (prefixMatches.length > 0) {
    return prefixMatches;
  }
  const nearMatches = PUBLIC_COMMANDS
    .map((item) => ({ item, distance: levenshtein(normalized, item) }))
    .filter((entry) => entry.distance <= 2)
    .sort((a, b) => a.distance - b.distance || a.item.localeCompare(b.item))
    .slice(0, 4)
    .map((entry) => entry.item);
  return nearMatches.length > 0 ? nearMatches : null;
}

async function printCommandSuggestion(command: string, suggestions: string[]): Promise<number> {
  const lines = [
    `Unknown command: ${command}`,
    '',
    'Did you mean...',
    ...suggestions.map((item) => `  zavorth ${item}`),
    '',
    `To send "${command}" as a message, use:`,
    `  zavorth ask "${command}"`,
  ].join('\n');
  if (process.stdout.isTTY && !process.argv.includes('--json')) {
    const { TerminalPanel } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/presentation/TerminalPanel.ts');
    process.stdout.write(`${TerminalPanel.render(lines, {
      title: 'Command hint',
      type: 'warning',
      padding: 1,
      width: Math.max(56, Math.min(84, Number(process.stdout.columns || 86) - 4)),
    })}\n`);
  } else {
    process.stdout.write(`${lines}\n`);
  }
  return 1;
}

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = temp;
    }
  }
  return previous[b.length] ?? Math.max(a.length, b.length);
}
