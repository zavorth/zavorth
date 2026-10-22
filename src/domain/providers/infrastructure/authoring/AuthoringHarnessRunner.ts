/**
 * Provider authoring harness worker.
 *
 * The contract harness executes the authored plugin. Running that plugin in
 * the main process gives freshly written, not yet reviewed code the same
 * authority as the runtime itself, so the harness runs in a separate process
 * (the same pattern the self-modification validation uses for the TypeScript
 * compiler): the worker loads the plugin, exercises it, and writes the report
 * to a file. The parent only reads the report.
 *
 * The worker is spawned as a process, never imported: importing it would put
 * the plugin back into the parent process.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  UniversalProviderContractHarness,
  type UniversalContractHarnessReport,
} from '../harness/UniversalProviderContractHarness.js';

type HarnessJob = {
  pluginPath: string;
  providerId: string;
  modelId?: string;
  baseUrl?: string;
  timeoutMs: number;
  reportPath: string;
  /** Where the worker writes the manifest declared by the loaded plugin. */
  manifestPath: string;
};

function buildFailureReport(providerId: string, message: string): UniversalContractHarnessReport {
  return {
    contractVersion: 'zavorth-provider-contract-harness/1',
    providerId,
    modelId: null,
    timestamp: new Date().toISOString(),
    allPassed: false,
    passedCount: 0,
    failedCount: 1,
    checks: [
      {
        id: 'harness_worker',
        name: 'Contract Harness Worker',
        passed: false,
        durationMs: 0,
        error: message,
      },
    ],
    summary: `Provider contract harness worker failed: ${message}`,
  };
}

async function runJob(jobPath: string): Promise<void> {
  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8')) as HarnessJob;
  try {
    const requireModule = createRequire(path.join(process.cwd(), 'package.json'));
    const moduleNamespace = requireModule(job.pluginPath) as {
      providerPlugin?: { create?: (target: unknown) => unknown; manifest?: unknown };
    };
    const create = moduleNamespace.providerPlugin?.create;
    if (typeof create !== 'function') {
      throw new Error('authored module must export providerPlugin with a create() factory');
    }
    const provider = create({});
    // The manifest the plugin declares is part of the outcome: the parent
    // writes it into the published artifact, and the plugin is the only
    // source that knows the provider's real base path and model.
    fs.writeFileSync(job.manifestPath, JSON.stringify(moduleNamespace.providerPlugin?.manifest ?? {}), 'utf8');

    const harness = new UniversalProviderContractHarness();
    const report = await harness.execute({
      providerId: job.providerId,
      provider: provider as never,
      modelId: job.modelId,
      baseUrl: job.baseUrl,
      requireStreaming: true,
      timeoutMs: job.timeoutMs,
    });
    fs.writeFileSync(job.reportPath, JSON.stringify(report), 'utf8');
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const providerId = job?.providerId || 'unknown';
    fs.writeFileSync(job.reportPath, JSON.stringify(buildFailureReport(providerId, message)), 'utf8');
  }
}

const jobPath = process.argv[2];
if (jobPath) {
  void runJob(jobPath);
}
