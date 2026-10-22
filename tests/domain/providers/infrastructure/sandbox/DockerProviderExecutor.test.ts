/**
 * The container executor.
 *
 * The container runs the plugin with the platform's own policy; the executor
 * adds the plugin host, the credential (through an environment file, never
 * through the command line) and the network the endpoint needs.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  DockerProviderExecutor,
  PROVIDER_SANDBOX_RUNTIME_MOUNT,
} from '../../../../../src/domain/providers/infrastructure/sandbox/DockerProviderExecutor.js';

function makeExecutor(): DockerProviderExecutor {
  return new DockerProviderExecutor({ runtimeRoot: path.resolve('src') });
}

function buildInvocation(
  executor: DockerProviderExecutor,
  input: { baseUrl: string; env?: Record<string, string> },
): { command: string; args: string[] } {
  const envFile = path.join(os.tmpdir(), 'zavorth-test-provider.env');
  fs.writeFileSync(envFile, Object.entries(input.env ?? {}).map(([k, v]) => `${k}=${v}`).join('\n'), 'utf8');
  return executor.buildInvocation(
    {
      pluginPath: path.join('C:', 'plugins', 'my-api', 'index.cjs'),
      pluginDir: path.join('C:', 'plugins', 'my-api'),
      baseUrl: input.baseUrl,
      env: input.env ?? {},
    },
    path.resolve('src'),
    'domain/providers/infrastructure/sandbox/ProviderPluginHostRunner.js',
    envFile,
  );
}

describe('docker provider executor', () => {
  it('mounts the plugin host and the runtime read-only', () => {
    const invocation = buildInvocation(makeExecutor(), { baseUrl: 'https://api.example.com' });

    expect(invocation.args).toContain('-v');
    expect(invocation.args.some((arg) => arg.includes(`${PROVIDER_SANDBOX_RUNTIME_MOUNT}:ro`))).toBe(true);
    expect(invocation.args.join(' ')).toContain('ProviderPluginHostRunner.js');
  });

  it('keeps the platform hardening: read-only filesystem, no capabilities, limits', () => {
    const invocation = buildInvocation(makeExecutor(), { baseUrl: 'https://api.example.com' });
    const args = invocation.args;

    expect(args).toContain('--read-only');
    expect(args).toContain('--cap-drop');
    expect(args).toContain('--security-opt');
    expect(args).toContain('--memory');
    expect(args).toContain('--pids-limit');
  });

  it('never puts the credential in the command line', () => {
    const invocation = buildInvocation(makeExecutor(), {
      baseUrl: 'https://api.example.com',
      env: { MY_API_KEY: 'super-secret-value' },
    });

    expect(invocation.args.join(' ')).not.toContain('super-secret-value');
    expect(invocation.args).toContain('--env-file');
  });

  it('uses the host network for a local endpoint and the bridge for a remote one', () => {
    const local = buildInvocation(makeExecutor(), { baseUrl: 'http://127.0.0.1:11434' });
    const remote = buildInvocation(makeExecutor(), { baseUrl: 'https://api.example.com' });

    expect(local.args[local.args.indexOf('--network') + 1]).toBe('host');
    expect(remote.args[remote.args.indexOf('--network') + 1]).toBe('bridge');
  });

  it('is not available without the compiled plugin host', async () => {
    const executor = new DockerProviderExecutor({ runtimeRoot: null });

    expect(await executor.isAvailable()).toBe(false);
  });
});
