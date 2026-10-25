#!/usr/bin/env node

import { SystemSupervisorSmokeService } from '../src/domain/governance/infrastructure/health/SystemSupervisorSmokeService.js';

const DEFAULT_TIMEOUT_MS = 180_000;

function readTimeoutMs(argv: string[]): number {
  const inline = argv.find((arg) => arg.startsWith('--timeout='));
  if (inline === undefined) return DEFAULT_TIMEOUT_MS;
  const raw = inline.slice('--timeout='.length).trim();
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid --timeout '${raw}': expected a positive number of milliseconds.`);
  }
  return parsed;
}

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `system supervisor smoke exceeded ${timeoutMs}ms. The browser, tunnel, WSL and Docker probes need a provisioned host; raise the bound with --timeout=<ms> when running on one.`,
        ),
      );
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const service = new SystemSupervisorSmokeService();
  const report = await runWithTimeout(service.run(), readTimeoutMs(argv));

  if (asJson) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.status === 'failed' ? 1 : 0;
    return;
  }

  console.log('[system-overlord] smoke');
  console.log(`[system-overlord] summary: ${report.summary}`);
  console.log(`[system-overlord] status: ${report.status}`);
  if (report.probeUrl) {
    console.log(`[system-overlord] probe local: ${report.probeUrl}`);
  }
  for (const item of report.items) {
    console.log(
      `[system-overlord] ${item.capability}: ${item.status} | ${item.summary}`,
    );
    if (item.detail) {
      console.log(`- detalhe: ${item.detail}`);
    }
    if (item.operatorNextStep) {
      console.log(`- next passo: ${item.operatorNextStep}`);
    }
  }

  if (report.status === 'failed') {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('[system-overlord] smoke failed.');
  console.error(error instanceof Error ? error.message : String(error));
  // Hard exit: an aborted probe (Docker Desktop resume, tunnel) keeps timers
  // alive, so setting exitCode alone would leave the process hanging.
  process.exit(1);
});
