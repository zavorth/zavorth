import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  handleZavorthProvidersCliCommand,
  describeProviderTypoNudge,
} from '../../src/presentation/cli/commands/ZavorthProvidersCliCommand.js';
import { ZavorthProviderFuzzyResolver } from '../../src/domain/providers/catalog/ZavorthProviderFuzzyResolver.js';
import type { RegisteredProvider } from '../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import type { CliWriter, ZavorthCliFlags } from '../../src/presentation/cli/ZavorthCliContract.js';

function nvidiaFixture(): RegisteredProvider {
  return {
    id: 'nvidia',
    name: 'NVIDIA',
    category: 'cloud',
    envKey: 'NVIDIA_API_KEY',
    protocol: 'openai_compatible',
    runtimeSupported: true,
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    custom: false,
  };
}

const headlessFlags: ZavorthCliFlags = {
  headless: true,
  json: false,
  repl: false,
  verbose: false,
  quiet: true,
};

function createMockWriter(): { writer: CliWriter; lines: string[] } {
  const lines: string[] = [];
  const writer: CliWriter = {
    write: (text: string) => lines.push(text),
    line: (text: string) => lines.push(text),
    error: (text: string) => lines.push(text),
  };
  return { writer, lines };
}

/** Dead endpoint: the probe fails instantly and the interview state store writes into a tmp ZAVORTH_HOME. */
const DEAD_BASE_URL = 'http://127.0.0.1:1/v1';

describe('provider add typo nudge', () => {
  let zavorthHome: string;
  let previousZavorthHome: string | undefined;

  beforeEach(() => {
    zavorthHome = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-add-nudge-'));
    previousZavorthHome = process.env.ZAVORTH_HOME;
    process.env.ZAVORTH_HOME = zavorthHome;
  });

  afterEach(() => {
    if (previousZavorthHome === undefined) {
      delete process.env.ZAVORTH_HOME;
    } else {
      process.env.ZAVORTH_HOME = previousZavorthHome;
    }
    fs.rmSync(zavorthHome, { recursive: true, force: true });
  });

  it('suggests the near-miss id on a typo registration (non-TTY never blocks)', async () => {
    const { writer, lines } = createMockWriter();
    const result = await handleZavorthProvidersCliCommand({
      args: ['add', 'nivida-something', '--base-url', DEAD_BASE_URL],
      flags: headlessFlags,
      writer,
      resolver: new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]),
    });

    const output = lines.join('\n');
    expect(output).toContain("Note: 'nivida-something' did not match an existing provider");
    expect(output).toContain("if you meant 'nvidia', use that id");
    // Non-blocking: the flow continued past the nudge to the probe.
    expect(output).toContain('Probing provider');
    expect(result.handled).toBe(true);
  });

  it('stays silent for ids that resemble nothing registered', async () => {
    const { writer, lines } = createMockWriter();
    await handleZavorthProvidersCliCommand({
      args: ['add', 'zzqxwv-nonsense', '--base-url', DEAD_BASE_URL],
      flags: headlessFlags,
      writer,
    });

    expect(lines.join('\n')).not.toContain('did not match an existing provider');
  });

  it('stays silent when the id exactly matches an existing provider', async () => {
    const { writer, lines } = createMockWriter();
    await handleZavorthProvidersCliCommand({
      args: ['add', 'nvidia', '--base-url', DEAD_BASE_URL],
      flags: headlessFlags,
      writer,
    });

    expect(lines.join('\n')).not.toContain('did not match an existing provider');
  });

  it('builds the nudge line from the resolver query without re-routing the id', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    expect(describeProviderTypoNudge('nivida-2', resolver)).toBe(
      "Note: 'nivida-2' did not match an existing provider; if you meant 'nvidia', use that id",
    );
    expect(describeProviderTypoNudge('nvidia', resolver)).toBeNull();
  });
});
