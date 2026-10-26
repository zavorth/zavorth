#!/usr/bin/env node

import { ZavorthExtensionPluginSdkService } from '../src/domain/ecosystem/application/ZavorthExtensionPluginSdkService.js';
import type { ZavorthExtensionPluginSdkInput } from '../src/contracts/external/ZavorthExtensionPluginSdkContract.ts.js';

type Args = Record<string, string | boolean>;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const service = new ZavorthExtensionPluginSdkService();
  const snapshot = service.execute({
    action: readString(args, 'action') as ZavorthExtensionPluginSdkInput['action'],
    manifestPath: readString(args, 'manifest') || readString(args, 'manifest-path'),
    manifestJson: readString(args, 'manifest-json'),
    pluginId: readString(args, 'plugin') || readString(args, 'plugin-id'),
    lifecycleAction: (readString(args, 'lifecycle') || readString(args, 'lifecycle-action')) as ZavorthExtensionPluginSdkInput['lifecycleAction'],
    approvalId: readString(args, 'approval-id') || readString(args, 'approval'),
    dev: Boolean(args.dev),
    workspace: readString(args, 'workspace'),
    sourceSurface: readString(args, 'surface') || 'cli',
    actorId: readString(args, 'actor') || 'operator',
  });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
    return;
  }

  process.stdout.write(`${service.formatSnapshotText(snapshot)}\n`);
}

function parseArgs(argv: string[]): Args {
  const result: Args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] || '';
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) {
      result[key] = true;
      continue;
    }
    result[key] = next;
    index += 1;
  }
  if (argv.includes('--json')) result.json = true;
  if (argv.includes('--dev')) result.dev = true;
  return result;
}

function readString(args: Args, key: string): string | null {
  const value = args[key];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

main().catch((error) => {
  console.error('[zavorth-extension-plugin-sdk] failed');
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
