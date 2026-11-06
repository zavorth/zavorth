/**
 * Zavorth Desktop CLI Command Handler
 *
 * Implements canonical `zavorth desktop` execution.
 */

import { LaunchDesktopUseCase } from '../../../domain/desktop/application/LaunchDesktopUseCase.js';
import { ElectronDesktopLauncherAdapter } from '../../../domain/desktop/infrastructure/ElectronDesktopLauncherAdapter.js';

export interface ZavorthDesktopCommandOptions {
  readonly dev?: boolean;
  readonly wait?: boolean;
}

export function parseDesktopCommandArgs(rawArgs: readonly string[]): {
  readonly isHelp: boolean;
  readonly options: ZavorthDesktopCommandOptions;
} {
  const isHelp = rawArgs.includes('--help') || rawArgs.includes('-h');
  const dev = rawArgs.includes('--dev');
  const wait = rawArgs.includes('--wait');

  return {
    isHelp,
    options: { dev, wait },
  };
}

export function printDesktopHelp(): number {
  process.stdout.write(`
Usage: zavorth desktop [options]

Description:
  Launches the native Zavorth Desktop application shell.
  Automatically resolves installed binaries or local workspace dev setups.

Options:
  --dev       Force launching local development workspace (apps/zavorth-desktop)
  --wait      Wait for the desktop process to exit before returning to shell
  -h, --help  Display this help message
\n`);
  return 0;
}

export async function runZavorthDesktopCommand(
  rawArgs: readonly string[] = [],
  customUseCase?: LaunchDesktopUseCase,
): Promise<number> {
  const { isHelp, options } = parseDesktopCommandArgs(rawArgs);

  if (isHelp) {
    return printDesktopHelp();
  }

  const useCase = customUseCase || new LaunchDesktopUseCase(new ElectronDesktopLauncherAdapter());

  process.stdout.write('Resolving Zavorth Desktop surface...\n');
  const result = await useCase.execute(options);

  if (result.success) {
    process.stdout.write(`[OK] ${result.message}\n`);
    if (result.processId) {
      process.stdout.write(`PID: ${result.processId}\n`);
    }
    return 0;
  }

  process.stderr.write(`[Error] ${result.message}\n`);
  return 1;
}
