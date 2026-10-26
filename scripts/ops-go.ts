#!/usr/bin/env node
import {
  executeOfficialInstallFlow,
  parseOfficialInstallArgs,
} from './lib/runtime-official-install.js';
import {
  formatZavorthGoFailure,
  formatZavorthGoReport,
} from '../src/presentation/cli/ZavorthCliGoRenderer.ts.js';
import { FirstRunWorkspaceBootstrapProfileService } from '../src/domain/workspace/application/FirstRunWorkspaceBootstrapProfileService.js';

const cliArgs = parseOfficialInstallArgs(process.argv.slice(2));

async function main() {
  const args = cliArgs;

  const { report, launcher, appOpen } = await executeOfficialInstallFlow(args, {
    trustLocal: true,
    launcher: true,
    openBest: true,
  });
  const firstRun = new FirstRunWorkspaceBootstrapProfileService().buildWorkspaceIdentitySnapshot();

  if (args.json) {
    process.stdout.write(`${JSON.stringify({ report, launcher, appOpen, firstRun }, null, 2)}\n`);
    if (!args.dryRun && !report.local.ready) {
      process.exitCode = 1;
    }
    return;
  }

  console.log(formatZavorthGoReport(report, {
    launcher,
    appOpen,
    dryRun: args.dryRun,
    firstRun,
  }));

  if (!args.dryRun && !report.local.ready) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  if (cliArgs.json) {
    console.error('[zavorth-go] Failed to execute official Zavorth shortcut.');
    console.error(error instanceof Error ? error.message : String(error));
  } else {
    console.error(formatZavorthGoFailure(error));
  }
  process.exitCode = 1;
});
