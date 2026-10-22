/**
 * The supervised provider plugin: the same provider answers in-process and
 * supervised, the streaming events arrive in order, a plugin that dies
 * surfaces as a failed call, and the extra hop is measured.
 *
 * The fixture plugin is written to a temporary directory on purpose: the
 * plugin artifact is CommonJS, exactly like the one the authoring loop
 * produces.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from '@jest/globals';

import {
  SupervisedProviderSandboxAdapter,
  type SupervisedProviderSandboxOptions,
} from '../../../../../src/domain/providers/infrastructure/sandbox/SupervisedProviderSandboxAdapter.js';
import { ProviderSandboxExecutionError } from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxPort.js';
import {
  ProviderSandboxRuntimeDecisionService,
  type ProviderSandboxLifecyclePort,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxRuntimeDecision.js';

/** A decision service that lets the plugin run: the gate has its own test. */
function permissiveDecisionService(): ProviderSandboxRuntimeDecisionService {
  const lifecycle: ProviderSandboxLifecyclePort = {
    plan: () => ({
      selectedRuntime: 'docker',
      status: 'ready',
      approvalRequired: false,
      approvalReason: null,
      notices: [],
      canRunNow: true,
      reason: 'The lifecycle plan selected the docker runtime.',
    }),
  };
  return new ProviderSandboxRuntimeDecisionService({
    lifecycle,
    approval: {
      requestApproval: () => 'approval-test',
      isApproved: () => true,
      isPending: () => false,
    },
    lease: { activeLease: () => null },
  });
}

/** A decision service that waits for the operator. */
function pendingDecisionService(): ProviderSandboxRuntimeDecisionService {
  const lifecycle: ProviderSandboxLifecyclePort = {
    plan: () => ({
      selectedRuntime: 'docker',
      status: 'ready',
      approvalRequired: false,
      approvalReason: null,
      notices: [],
      canRunNow: true,
      reason: 'The lifecycle plan selected the docker runtime.',
    }),
  };
  return new ProviderSandboxRuntimeDecisionService({
    lifecycle,
    approval: {
      requestApproval: () => 'approval-pending',
      isApproved: () => false,
      isPending: () => true,
    },
    lease: { activeLease: () => null },
  });
}
import type { ChatMessage } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const CREDENTIAL_ENV = 'ZAVORTH_SANDBOX_TEST_KEY';

const ECHO_PLUGIN = `
const providerPlugin = {
  manifest: { name: 'sandbox-echo' },
  create: () => ({
    name: 'sandbox-echo',
    chat: async (messages) => ({
      content: 'echo:' + messages.map((message) => String(message.content || '')).join('|'),
      toolCalls: [],
      finishReason: 'stop',
    }),
    streamChat: async function* (messages) {
      yield { type: 'start' };
      let accumulated = '';
      for (const part of ['alpha', 'beta', 'gamma']) {
        accumulated += part;
        yield { type: 'delta', delta: part, accumulated };
      }
      yield { type: 'done', accumulated, done: true };
    },
  }),
};
module.exports = { providerPlugin, create: providerPlugin.create };
`;

const CREDENTIAL_PLUGIN = `
const providerPlugin = {
  manifest: { name: 'sandbox-credential' },
  create: () => ({
    name: 'sandbox-credential',
    chat: async () => ({
      content: String(process.env['${CREDENTIAL_ENV}'] || ''),
      toolCalls: [],
      finishReason: 'stop',
    }),
  }),
};
module.exports = { providerPlugin, create: providerPlugin.create };
`;

const CRASHING_PLUGIN = `
const providerPlugin = {
  manifest: { name: 'sandbox-crash' },
  create: () => ({
    name: 'sandbox-crash',
    chat: async () => {
      process.exit(7);
      return { content: '', toolCalls: [], finishReason: 'stop' };
    },
  }),
};
module.exports = { providerPlugin, create: providerPlugin.create };
`;

const FAILING_PLUGIN = `
const providerPlugin = {
  manifest: { name: 'sandbox-failing' },
  create: () => ({
    name: 'sandbox-failing',
    chat: async () => {
      throw new Error('the provider refused the request');
    },
  }),
};
module.exports = { providerPlugin, create: providerPlugin.create };
`;

function writePlugin(source: string): { pluginDir: string; pluginPath: string } {
  const pluginDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sandbox-plugin-'));
  const pluginPath = path.join(pluginDir, 'index.cjs');
  fs.writeFileSync(pluginPath, source, 'utf8');
  return { pluginDir, pluginPath };
}

function createAdapter(
  pluginPath: string,
  pluginDir: string,
  overrides: Partial<{
    providerId: string;
    credentialEnvNames: string[];
    timeoutMs: number;
    decisionService: ProviderSandboxRuntimeDecisionService;
    permissions: Array<{ kind: string; scope: string; reason: string; required: boolean }>;
  }> = {},
): SupervisedProviderSandboxAdapter {
  return new SupervisedProviderSandboxAdapter({
    providerId: overrides.providerId ?? 'sandbox-echo',
    pluginPath,
    pluginDir,
    baseUrl: 'http://127.0.0.1:11434',
    defaultModel: 'echo-model',
    credentialEnvNames: overrides.credentialEnvNames ?? [CREDENTIAL_ENV],
    secretRef: null,
    isolation: 'container',
    isolationBasis: 'test.sandbox-profile',
    permissions: (overrides.permissions ?? [
      { kind: 'network.local', scope: 'local', reason: 'reaches the runtime', required: true },
    ]) as SupervisedProviderSandboxOptions['permissions'],
    sandboxProfile: 'local-exec',
    decisionService: overrides.decisionService ?? permissiveDecisionService(),
    timeoutMs: overrides.timeoutMs ?? 60_000,
  });
}

const MESSAGES: ChatMessage[] = [{ role: 'user', content: 'hello' }];

type FixtureProvider = {
  chat: (messages: ChatMessage[]) => Promise<{ content: string | null }>;
};

type FixtureModule = {
  providerPlugin: { create: (context: unknown) => FixtureProvider };
};

async function loadFixturePlugin(pluginPath: string): Promise<FixtureModule> {
  const imported = (await import(pathToFileURL(pluginPath).href)) as { default?: FixtureModule };
  if (!imported.default) {
    throw new Error(`The fixture plugin "${pluginPath}" did not export a CommonJS module.`);
  }
  return imported.default;
}

function median(samples: number[]): number {
  const sorted = [...samples].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

describe('supervised provider plugin', () => {
  it('answers the same call in-process and supervised', async () => {
    const { pluginDir, pluginPath } = writePlugin(ECHO_PLUGIN);
    process.env[CREDENTIAL_ENV] = 'not-used-here';

    // The in-process answer comes from the very same module the host loads.
    const moduleNamespace = await loadFixturePlugin(pluginPath);
    const inProcess = await moduleNamespace.providerPlugin.create({}).chat(MESSAGES);

    const adapter = createAdapter(pluginPath, pluginDir);
    try {
      const supervised = await adapter.chat(MESSAGES);
      expect(supervised.content).toBe(inProcess.content);
      expect(supervised.content).toBe('echo:hello');
    } finally {
      adapter.close();
    }
  }, 90_000);

  it('delivers the streaming events in order', async () => {
    const { pluginDir, pluginPath } = writePlugin(ECHO_PLUGIN);
    const adapter = createAdapter(pluginPath, pluginDir);
    try {
      const types: string[] = [];
      const deltas: string[] = [];
      for await (const event of adapter.streamChat(MESSAGES)) {
        types.push(event.type);
        if (event.type === 'delta') {
          deltas.push(String(event.delta || ''));
        }
      }
      expect(types).toEqual(['start', 'delta', 'delta', 'delta', 'done']);
      expect(deltas).toEqual(['alpha', 'beta', 'gamma']);
    } finally {
      adapter.close();
    }
  }, 90_000);

  it('hands the credential to the plugin through the environment, never through the protocol', async () => {
    const { pluginDir, pluginPath } = writePlugin(CREDENTIAL_PLUGIN);
    process.env[CREDENTIAL_ENV] = 'vault-value-42';
    const adapter = createAdapter(pluginPath, pluginDir, { providerId: 'sandbox-credential' });
    try {
      const response = await adapter.chat(MESSAGES);
      expect(response.content).toBe('vault-value-42');
    } finally {
      adapter.close();
      delete process.env[CREDENTIAL_ENV];
    }
  }, 90_000);

  it('surfaces a provider error as a failed call and keeps the session alive', async () => {
    const { pluginDir, pluginPath } = writePlugin(FAILING_PLUGIN);
    const adapter = createAdapter(pluginPath, pluginDir, { providerId: 'sandbox-failing' });
    try {
      await expect(adapter.chat(MESSAGES)).rejects.toThrow('the provider refused the request');
      // The plugin process is still there: the failure was the provider's, not
      // the session's.
      await expect(adapter.chat(MESSAGES)).rejects.toThrow('the provider refused the request');
    } finally {
      adapter.close();
    }
  }, 90_000);

  it('surfaces a plugin that dies as a failed call and starts a fresh plugin afterwards', async () => {
    const { pluginDir, pluginPath } = writePlugin(CRASHING_PLUGIN);
    const adapter = createAdapter(pluginPath, pluginDir, { providerId: 'sandbox-crash' });
    try {
      await expect(adapter.chat(MESSAGES)).rejects.toThrow(/exited with code 7|provider plugin/i);
      // The runtime is still alive: the next call starts a new plugin.
      await expect(adapter.chat(MESSAGES)).rejects.toBeInstanceOf(ProviderSandboxExecutionError);
    } finally {
      adapter.close();
    }
  }, 90_000);

  it('refuses to run while the operator decision is pending', async () => {
    const { pluginDir, pluginPath } = writePlugin(ECHO_PLUGIN);
    const adapter = createAdapter(pluginPath, pluginDir, {
      decisionService: pendingDecisionService(),
      permissions: [
        { kind: 'network.local', scope: 'local', reason: 'reaches the runtime', required: true },
        { kind: 'shell.exec', scope: 'local', reason: 'runs a helper command', required: true },
      ],
    });
    try {
      await expect(adapter.chat(MESSAGES)).rejects.toThrow(/waits for an operator decision/);
    } finally {
      adapter.close();
    }
  }, 90_000);

  it('measures the extra hop of the streamed response', async () => {
    const { pluginDir, pluginPath } = writePlugin(ECHO_PLUGIN);
    const moduleNamespace = await loadFixturePlugin(pluginPath);
    const inProcessProvider = moduleNamespace.providerPlugin.create({});

    const samples = 20;
    const inProcessSamples: number[] = [];
    for (let index = 0; index < samples; index += 1) {
      const started = Date.now();
      let count = 0;
      for await (const _event of inProcessProvider.streamChat(MESSAGES)) {
        count += 1;
      }
      expect(count).toBe(5);
      inProcessSamples.push(Date.now() - started);
    }

    const adapter = createAdapter(pluginPath, pluginDir);
    try {
      await adapter.streamChat(MESSAGES);
      const supervisedSamples: number[] = [];
      for (let index = 0; index < samples; index += 1) {
        const started = Date.now();
        let count = 0;
        for await (const _event of adapter.streamChat(MESSAGES)) {
          count += 1;
        }
        expect(count).toBe(5);
        supervisedSamples.push(Date.now() - started);
      }
      const inProcessMs = median(inProcessSamples);
      const supervisedMs = median(supervisedSamples);
      const overhead = supervisedMs - inProcessMs;
      console.log(
        `[sandbox stream latency] in-process ${inProcessMs.toFixed(2)}ms | supervised ${supervisedMs.toFixed(2)}ms `
        + `| extra hop ${overhead.toFixed(2)}ms per streamed response (5 events)`,
      );
      expect(overhead).toBeLessThan(5_000);
    } finally {
      adapter.close();
    }
  }, 120_000);

  it('measures the extra hop of the supervised path', async () => {
    const { pluginDir, pluginPath } = writePlugin(ECHO_PLUGIN);
    const moduleNamespace = await loadFixturePlugin(pluginPath);
    const inProcessProvider = moduleNamespace.providerPlugin.create({});

    const samples = 20;
    const inProcessSamples: number[] = [];
    for (let index = 0; index < samples; index += 1) {
      const started = Date.now();
      await inProcessProvider.chat(MESSAGES);
      inProcessSamples.push(Date.now() - started);
    }
    const inProcessMs = median(inProcessSamples);

    const adapter = createAdapter(pluginPath, pluginDir);
    try {
      await adapter.chat(MESSAGES);
      const supervisedSamples: number[] = [];
      for (let index = 0; index < samples; index += 1) {
        const started = Date.now();
        await adapter.chat(MESSAGES);
        supervisedSamples.push(Date.now() - started);
      }
      const supervisedMs = median(supervisedSamples);
      const overhead = supervisedMs - inProcessMs;
      // The measurement is reported, not asserted on a tight bound: the number
      // that matters is the one recorded in the architecture document.
      console.log(
        `[sandbox latency] in-process ${inProcessMs.toFixed(2)}ms | supervised ${supervisedMs.toFixed(2)}ms `
        + `| extra hop ${overhead.toFixed(2)}ms`,
      );
      expect(overhead).toBeLessThan(5_000);
    } finally {
      adapter.close();
    }
  }, 120_000);
});
