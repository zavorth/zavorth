import { describe, it, expect } from '@jest/globals';
import {
  describeProviderProbeFailure,
  handleZavorthProvidersCliCommand,
  listSelectableCatalogProviders,
  resolveProviderAddTarget,
} from '../../src/presentation/cli/commands/ZavorthProvidersCliCommand.js';
import type { CliWriter, ZavorthCliFlags } from '../../src/presentation/cli/ZavorthCliContract.js';

describe('ZavorthProvidersCliCommand', () => {
  const dummyFlags: ZavorthCliFlags = {
    headless: true,
    json: false,
    repl: false,
    verbose: false,
    quiet: true,
  };

  const createMockWriter = () => {
    const lines: string[] = [];
    const writer: CliWriter = {
      write: (text: string) => lines.push(text),
      line: (text: string) => lines.push(text),
      error: (text: string) => lines.push(text),
    };
    return { writer, lines };
  };

  it('handles "providers list" without errors', async () => {
    const { writer, lines } = createMockWriter();
    const res = await handleZavorthProvidersCliCommand({
      args: ['list'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(true);
    expect(res.handled).toBe(true);
    expect(lines.join('\n')).toContain('CONFIGURED PROVIDERS');
  });

  it('rejects "provider add" without base-url', async () => {
    const { writer, lines } = createMockWriter();
    const res = await handleZavorthProvidersCliCommand({
      args: ['add', 'my-api'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(false);
    expect(lines.join('\n')).toContain('--base-url <url> is required');
  });

  it('rejects unknown subcommand', async () => {
    const { writer, lines } = createMockWriter();
    const res = await handleZavorthProvidersCliCommand({
      args: ['unknown-cmd'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(false);
    expect(lines.join('\n')).toContain('Unknown providers subcommand');
  });
});

describe('resolveProviderAddTarget', () => {
  it('resolves endpoint and credential env from the catalog id', () => {
    const { target, error } = resolveProviderAddTarget({ providerId: 'groq' });

    expect(error).toBeNull();
    expect(target).toMatchObject({
      providerId: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      defaultModel: null,
      credentialEnv: 'GROQ_API_KEY',
    });
    expect(target?.catalogEntry?.id).toBe('groq');
  });

  it('matches catalog names case-insensitively', () => {
    const { target } = resolveProviderAddTarget({ providerId: 'Groq' });

    expect(target?.providerId).toBe('groq');
  });

  it('lets explicit flags override catalog data', () => {
    const { target } = resolveProviderAddTarget({
      providerId: 'groq',
      baseUrl: 'http://localhost:9999/v1',
      model: 'override-model',
    });

    expect(target?.baseUrl).toBe('http://localhost:9999/v1');
    expect(target?.defaultModel).toBe('override-model');
  });

  it('asks for an explicit base URL when the catalog entry has no endpoint', () => {
    const { target, error } = resolveProviderAddTarget({ providerId: 'azure' });

    expect(target).toBeNull();
    expect(error).toContain('has no catalog endpoint');
  });

  it('keeps the base-url contract for providers outside the catalog', () => {
    const { target, error } = resolveProviderAddTarget({ providerId: 'my-api' });

    expect(target).toBeNull();
    expect(error).toContain('--base-url <url> is required');
  });

  it('only lists runtime-backed catalog providers with a known endpoint', () => {
    const entries = listSelectableCatalogProviders();

    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.runtimeSupported && Boolean(entry.baseUrl))).toBe(true);
    expect(entries.map((entry) => entry.id)).toEqual(expect.arrayContaining(['groq', 'ollama']));
    expect(entries.map((entry) => entry.id)).not.toEqual(expect.arrayContaining(['azure', 'anthropic-direct']));
  });
});

describe('describeProviderProbeFailure', () => {
  it('reports the observation, HTTP status and exact error', () => {
    const message = describeProviderProbeFailure({
      observation: 'authRejected',
      endpoint: 'https://api.example.com/v1/models',
      statusCode: 401,
      statusText: 'Unauthorized',
      headers: {},
      durationMs: 12,
      error: 'Authentication failed (HTTP 401 Unauthorized)',
    });

    expect(message).toContain('authRejected');
    expect(message).toContain('HTTP 401 Unauthorized');
    expect(message).toContain('Authentication failed');
  });

  it('handles transport failures without an HTTP status', () => {
    const message = describeProviderProbeFailure({
      observation: 'unreachable',
      endpoint: 'https://api.example.com/v1/models',
      statusCode: null,
      statusText: null,
      headers: {},
      durationMs: 12,
      error: 'ECONNREFUSED',
    });

    expect(message).toContain('no HTTP response');
    expect(message).toContain('ECONNREFUSED');
  });
});
