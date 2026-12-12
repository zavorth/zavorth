#!/usr/bin/env node
import { readFileSync } from 'fs';
import path from 'path';
import { loadObservabilityYaml, resolveDebugEnabled } from './shared/config/observabilityGate.js';
import { initCliLocale } from './i18n/cli.js';
import { formatCliHelp } from './presentation/cli/ZavorthCliSurfaceHelpers.js';
import { logger } from './logger.js';

/**
 * Product chrome locale (ZAVORTH_LANG → LANG ladder). Only catalog lookups
 * for CLI UI copy go through the i18n service; agent-authored replies are
 * never routed or translated here.
 */
initCliLocale();

const args: readonly string[] = process.argv.slice(2);

/**
 * CLI entry facade.
 *
 * The god-level launcher slices under `presentation/cli/` are optional
 * deployments: each is loaded on demand and a missing one degrades to the
 * honest "command unavailable" answer instead of killing the whole process at
 * import time. The `/org` governance surface ships with this entry, so it is
 * always reachable.
 */

type PromotedScriptRunner = (name: string, rest: readonly string[]) => Promise<number>;
type LauncherRunner = (
  command: string,
  rest: readonly string[],
  fallback?: (rawArgs: string[]) => Promise<number | null>,
) => Promise<number | null>;

async function loadPromotedScript(): Promise<PromotedScriptRunner | null> {
  try {
    const { runPromotedScript } = await import('./presentation/cli/ZavorthCliSystemCommands.js');
    return runPromotedScript as PromotedScriptRunner;
  } catch {
    return null;
  }
}

async function loadLauncher(
  load: () => Promise<unknown>,
): Promise<LauncherRunner | null> {
  try {
    const mod = (await load()) as Record<string, LauncherRunner | undefined>;
    const runner = mod[Object.keys(mod)[0] ?? ''];
    return runner ?? null;
  } catch {
    return null;
  }
}

function printBuiltinHelp(command: string): number {
  process.stdout.write(`Zavorth — ${command}\n\nRun "zavorth help" for the command catalog.\n`);
  return 0;
}

function printCliPanel(title: string, lines: readonly string[], tone: 'info' | 'success' | 'error' = 'info'): number {
  const width = Math.max(
    title.length,
    ...lines.map((line) => line.length),
    40,
  );
  const border = tone === 'success' ? '✓' : tone === 'error' ? '✗' : '•';
  process.stdout.write(`╭─ ${title} ${'─'.repeat(Math.max(0, width - title.length + 1))}╮\n`);
  for (const line of lines) {
    process.stdout.write(`│ ${line.padEnd(width)} │\n`);
  }
  process.stdout.write(`╰${'─'.repeat(width + 2)}╯\n`);
  process.stdout.write(`${border} ${title}\n`);
  return tone === 'error' ? 1 : 0;
}

function logCliError(message: string, title = 'Zavorth'): number {
  process.stderr.write(`${title}: ${message}\n`);
  return 1;
}

function unavailableCommand(command: string, subsystem: string): number {
  return logCliError(
    `"${command}" needs the ${subsystem} launcher, which is not present in this deployment.`,
    'Command unavailable',
  );
}

async function runBuiltinLauncher(rawArgs: string[]): Promise<number | null> {
  try {
    const { ExternalProviderConfigLoader } = await import('./domain/providers/catalog/ExternalProviderConfigLoader.js');
    const loadResult = new ExternalProviderConfigLoader().load(process.cwd());
    if (loadResult.errors.length > 0) {
      for (const message of loadResult.errors) {
        process.stderr.write(`[providers-config] ${message}\n`);
      }
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[providers-config] Failed to load config-driven providers: ${message}\n`);
  }

  const command = String(rawArgs[0] || '').trim().toLowerCase();
  const restArgs = rawArgs.slice(1);
  if (!command) {
    return null;
  }

  const coreLauncher = await loadLauncher(() => import('./presentation/cli/launcher/ZavorthCliLauncherCoreCommands.js'));
  if (coreLauncher) {
    const coreExitCode = await coreLauncher(command, restArgs, runBuiltinLauncher);
    if (coreExitCode !== null) {
      return coreExitCode;
    }
  }

  // Daily open surface: go/open/start route to the live ops-go entry
  // (kept inline for the CLI happy-path contract tests).
  if (command === 'go') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('go');
    }
    const promoted = await loadPromotedScript();
    return promoted ? promoted('ops-go', restArgs) : unavailableCommand('go', 'ops-go');
  }

  if (command === 'desktop') {
    const { runZavorthDesktopCommand } = await import('./presentation/cli/desktop/ZavorthDesktopCommand.js');
    return runZavorthDesktopCommand(restArgs);
  }

  if (command === 'self-update') {
    const { runZavorthSelfUpdateCommand } = await import('./presentation/cli/updater/ZavorthSelfUpdateCommand.js');
    return runZavorthSelfUpdateCommand(restArgs);
  }

  if (command === 'doctor') {
    const { runZavorthDoctorCommand } = await import('./presentation/cli/doctor/ZavorthDoctorCommand.js');
    return runZavorthDoctorCommand(restArgs);
  }

  if (command === 'org' || command === '/org') {
    const { runZavorthOrgCommand } = await import('./presentation/cli/org/ZavorthOrgCommand.js');
    return runZavorthOrgCommand(restArgs);
  }

  if (
    command === 'forge' ||
    command === 'palette' ||
    command === 'hud' ||
    command === 'diff' ||
    command === 'comms' ||
    command === 'search' ||
    command === 'worktree'
  ) {
    const { runWorkspaceCliCommand } = await import('./presentation/cli/workspace/WorkspaceCliCommand.js');
    return runWorkspaceCliCommand(command, restArgs);
  }

  if (command === 'setup' || command === 'onboard' || command === 'quickstart') {
    const { runZavorthSetupCommand } = await import('./presentation/cli/setup/ZavorthSetupCommand.js');
    return runZavorthSetupCommand(restArgs);
  }

  if (command === 'open' || command === 'control') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('control');
    }
    const promoted = await loadPromotedScript();
    return promoted ? promoted('ops-go', restArgs) : unavailableCommand('open', 'ops-go');
  }

  if (command === 'start') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('go');
    }
    const promoted = await loadPromotedScript();
    return promoted ? promoted('ops-go', restArgs) : unavailableCommand('start', 'ops-go');
  }

  const productLauncher = await loadLauncher(() => import('./presentation/cli/launcher/ZavorthCliLauncherProductCommands.js'));
  if (productLauncher) {
    const productExitCode = await productLauncher(command, restArgs);
    if (productExitCode !== null) {
      return productExitCode;
    }
  }

  const capabilityLauncher = await loadLauncher(() => import('./presentation/cli/launcher/ZavorthCliLauncherCapabilityCommands.js'));
  if (capabilityLauncher) {
    const capabilityExitCode = await capabilityLauncher(command, restArgs);
    if (capabilityExitCode !== null) {
      return capabilityExitCode;
    }
  }

  if (command === '/ops/rotate-db-key' || command === 'rotate-db-key') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Database Key Rotation', [
        'Usage: zavorth /ops/rotate-db-key [new_key_path]',
        '       zavorth ops rotate-db-key [new_key_path]',
        '',
        'Rotates the SQLCipher database master encryption key dynamically.',
        '',
        'Arguments:',
        '  new_key_path  (Optional) Path to a file containing the new key.',
        '                If not provided, a random 32-byte key is generated.',
      ], 'info');
    }
    const { existsSync } = await import('node:fs');
    const newKeyPath = restArgs[0] || null;
    let newKey: string;
    if (newKeyPath) {
      if (!existsSync(newKeyPath)) {
        return logCliError(`Key file not found at: ${newKeyPath}`, 'Key Rotation Error');
      }
      try {
        newKey = readFileSync(newKeyPath, 'utf8').trim();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return logCliError(`Failed to read key file: ${message}`, 'Key Rotation Error');
      }
    } else {
      const crypto = await import('node:crypto');
      newKey = crypto.randomBytes(32).toString('base64');
    }

    try {
      const { Database } = await import('./shared/infrastructure/storage/Database.js');
      const db = await Database.getInstance();
      db.rotateKey(newKey);

      const lines = [
        'Database encryption key rotated successfully!',
        newKeyPath
          ? `Read new key from file: ${newKeyPath}`
          : 'Generated new random 32-byte key.',
        'Configured dbEncryptionKeyFile updated/written to persist key.',
      ];
      printCliPanel('Database Key Rotation', lines, 'success');
      return 0;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return logCliError(`Rekeying failed: ${message}`, 'Key Rotation Error');
    }
  }

  const opsLauncher = await loadLauncher(() => import('./presentation/cli/launcher/ZavorthCliLauncherOpsCommands.js'));
  if (opsLauncher) {
    return opsLauncher(command, restArgs);
  }
  return null;
}

function readProductVersion(): string {
  const candidates = [
    path.join(__dirname, 'release-manifest.json'),
    path.join(__dirname, '..', 'release-manifest.json'),
    path.join(__dirname, '..', '..', 'package.json'),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as { version?: string };
      if (parsed.version) {
        return String(parsed.version);
      }
    } catch (error) { logger.debug('Try the next location.', error); }
  }
  return 'local';
}

/**
 * First contact must work before any provider, database, or logger module is
 * loaded. This keeps `zavorth --help` and `zavorth --version` usable in a
 * standalone install even when optional subsystems are absent.
 */
function printFirstContact(rawArgs: readonly string[]): number | null {
  const first = String(rawArgs[0] || '').trim().toLowerCase();
  if (rawArgs.length === 1 && (first === '--version' || first === '-v' || first === 'version')) {
    process.stdout.write(`Zavorth ${readProductVersion()}\n`);
    return 0;
  }
  if (
    rawArgs.length === 0 ||
    (rawArgs.length === 1 && (first === '--help' || first === '-h' || first === 'help'))
  ) {
    process.stdout.write(`${formatCliHelp()}\n`);
    return 0;
  }
  return null;
}

const firstContactExitCode = printFirstContact(args);

if (firstContactExitCode !== null) {
  process.exitCode = firstContactExitCode;
} else {
  void runBuiltinLauncher([...args])
  .then(async (handledExitCode) => {
    if (handledExitCode !== null) {
      return handledExitCode;
    }
    const { runZavorthCli } = await import('./presentation/cli/ZavorthCli.js');
    return runZavorthCli([...args]);
  })
  .then((exitCode) => {
    process.exit(exitCode);
  })
  .catch(async (error) => {
    const message = error instanceof Error ? error.message : String(error);
    const isTTY = process.stderr.isTTY && !process.argv.includes('--json');
    const isDebug = resolveDebugEnabled({ yamlDebug: loadObservabilityYaml().debug ?? null, env: process.env, argvDebug: process.argv.includes('--debug') || process.argv.includes('--verbose') }).enabled;

    if (isTTY) {
      try {
        const { ZavorthSelfHealingUxService } = await import('./application/services/ZavorthSelfHealingUxService.js');
        const { formatZavorthSelfHealingProjection } = await import('./presentation/cli/ZavorthCliSelfHealingRenderer.js');
        const projection = new ZavorthSelfHealingUxService().buildProjection({
          attempted: `Run ${args.join(' ') || 'zavorth'}`,
          commandName: args[0] || null,
          commandText: args.join(' '),
          error,
          debug: isDebug,
        });
        process.stderr.write(`${formatZavorthSelfHealingProjection(projection)}\n`);
        if (isDebug && error instanceof Error && error.stack) {
          process.stderr.write(`\nDebug Stack Trace:\n${error.stack}\n`);
        }
      } catch {
        console.error([
          'Zavorth could not finish this command.',
          `Cause: ${message}`,
          'Zavorth can inspect the failure and propose a narrow repair before applying anything.',
          isDebug && error instanceof Error && error.stack ? `Debug:\n${error.stack}` : null,
        ].filter(Boolean).join('\n'));
      }
    } else {
      console.error([
        'Zavorth could not finish this command.',
        `Cause: ${message}`,
        'Zavorth can inspect the failure and propose a narrow repair before applying anything.',
        isDebug && error instanceof Error && error.stack
          ? `Debug:\n${error.stack}`
          : null,
      ].filter(Boolean).join('\n'));
    }
    process.exit(1);
  });
}
