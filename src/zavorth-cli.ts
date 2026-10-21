#!/usr/bin/env node
import { readFileSync } from 'fs';
import { loadObservabilityYaml, resolveDebugEnabled } from './config/observabilityGate.js';
import {
  args,
  logCliError,
  printBuiltinHelp,
  printCliPanel,
  simpleCommandPlan,
  runSimpleCommandPlan,
} from './cli/ZavorthCliCommandRuntime.js';
import { runPromotedScript } from './cli/ZavorthCliSystemCommands.js';
import { runZavorthCliLauncherCoreCommands } from './cli/launcher/ZavorthCliLauncherCoreCommands.js';
import { runZavorthCliLauncherProductCommands } from './cli/launcher/ZavorthCliLauncherProductCommands.js';
import { runZavorthCliLauncherCapabilityCommands } from './cli/launcher/ZavorthCliLauncherCapabilityCommands.js';
import { runZavorthCliLauncherOpsCommands } from './cli/launcher/ZavorthCliLauncherOpsCommands.js';
import { initCliLocale } from './i18n/cli.js';
import { primeCliTranslations } from './domain/execution/infrastructure/commands/CliTranslationPrime.js';

/**
 * Product chrome locale (ZAVORTH_LANG → LANG ladder). Only catalog lookups
 * for CLI UI copy go through the i18n service; agent-authored replies are
 * never routed or translated here.
 */
initCliLocale();
// Dynamic AI translation for the active locale's CLI copy: curated locales
// keep repository-owned text; the rest are translated once on demand and
// registered, degrading to the English base on any failure.
void primeCliTranslations().catch(() => undefined);

/**
 * CLI entry facade.
 *
 * Keeps the process contract pinned by contract tests: the ops-go daily
 * entry handlers (go/open/start) and the governed database key rotation
 * block stay in this file, while the remaining builtin command families are
 * dispatched in order through the focused launcher slices under
 * src/cli/launcher/ (core, product, capability, ops). Unhandled commands fall
 * through to the smart-command runtime and finally the premium CLI.
 */
async function runBuiltinLauncher(rawArgs: string[]): Promise<number | null> {
  try {
    const { ExternalProviderConfigLoader } = await import('./domain/providers/catalog/ExternalProviderConfigLoader.js');
    const { ProviderCredentialResolver } = await import('./domain/providers/application/services/ProviderCredentialResolver.js');
    const loadResult = await new ExternalProviderConfigLoader({
      storeSecret: (providerId: string, apiKey: string) => ProviderCredentialResolver.storeSecret(providerId, apiKey),
    }).load(process.cwd());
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

  const coreExitCode = await runZavorthCliLauncherCoreCommands(command, restArgs, runBuiltinLauncher);
  if (coreExitCode !== null) {
    return coreExitCode;
  }

  // Daily open surface: go/open/start route to the live ops-go entry
  // (kept inline for the CLI happy-path contract tests).
  if (command === 'go') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('go');
    }
    return runPromotedScript('ops-go', restArgs);
  }

  if (command === 'open' || command === 'control') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('control');
    }
    return runPromotedScript('ops-go', restArgs);
  }

  if (command === 'start') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('go');
    }
    return runPromotedScript('ops-go', restArgs);
  }

  const productExitCode = await runZavorthCliLauncherProductCommands(command, restArgs);
  if (productExitCode !== null) {
    return productExitCode;
  }

  const capabilityExitCode = await runZavorthCliLauncherCapabilityCommands(command, restArgs);
  if (capabilityExitCode !== null) {
    return capabilityExitCode;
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
        await logCliError(`Key file not found at: ${newKeyPath}`, 'Key Rotation Error');
        return 1;
      }
      try {
        newKey = readFileSync(newKeyPath, 'utf8').trim();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        await logCliError(`Failed to read key file: ${message}`, 'Key Rotation Error');
        return 1;
      }
    } else {
      const crypto = await import('node:crypto');
      newKey = crypto.randomBytes(32).toString('base64');
    }

    try {
      const { Database } = await import('./storage/Database.js');
      const db = await Database.getInstance();
      db.rotateKey(newKey);

      const lines = [
        'Database encryption key rotated successfully!',
        newKeyPath
          ? `Read new key from file: ${newKeyPath}`
          : 'Generated new random 32-byte key.',
        'Configured dbEncryptionKeyFile updated/written to persist key.',
      ];
      await printCliPanel('Database Key Rotation', lines, 'success');
      return 0;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      await logCliError(`Rekeying failed: ${message}`, 'Key Rotation Error');
      return 1;
    }
  }

  return await runZavorthCliLauncherOpsCommands(command, restArgs);
}

void runSimpleCommandPlan(simpleCommandPlan)
  .then((simpleExitCode) => simpleExitCode !== null ? simpleExitCode : runBuiltinLauncher(args))
  .then(async (handledExitCode) => {
    if (handledExitCode !== null) {
      return handledExitCode;
    }
    const { runZavorthCli } = await import('./cli/ZavorthCli.js');
    return runZavorthCli(args);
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
        const { ZavorthSelfHealingUxService } = await import('./services/ZavorthSelfHealingUxService.js');
        const { formatZavorthSelfHealingProjection } = await import('./cli/ZavorthCliSelfHealingRenderer.js');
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
        isDebug && error instanceof Error && error.stack ? `Debug:\n${error.stack}`
          : null,
      ].filter(Boolean).join('\n'));
    }
    process.exit(1);
  });
