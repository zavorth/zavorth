import { describe, it, expect } from '@jest/globals';
import { handleZavorthProvidersCliCommand } from '../../src/cli/commands/ZavorthProvidersCliCommand.js';
import type { CliWriter, ZavorthCliFlags } from '../../src/cli/ZavorthCliContract.js';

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
