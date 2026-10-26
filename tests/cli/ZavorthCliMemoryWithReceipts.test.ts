import { handleZavorthCliRegistrySessionsCommand } from '../../src/presentation/cli/ZavorthCliRegistrySessions.js';
import {
  buildMemoryWithReceiptsCliSnapshot,
  formatMemoryWithReceiptsSnapshot,
  resolveMemoryWithReceiptsCliText,
} from '../../src/presentation/cli/ZavorthCliMemoryWithReceiptsRenderer.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createFlags(json: boolean) {
  return {
    command: null,
    repl: false,
    json,
    live: false,
    userId: 'grey',
    platform: 'web' as const,
    chatId: 'web:grey',
    sessionId: 'session-cli-memory-receipts',
    workspaceHint: null,
    commandText: null,
  };
}

describe('Zavorth CLI Memory With Receipts', () => {
  it('parses memory receipt text after the subcommand', () => {
    expect(resolveMemoryWithReceiptsCliText('receipts "de onde veio isso?"')).toBe('de onde veio isso?');
  });

  it('renders memory receipts JSON through the registry command', async () => {
    const writes: string[] = [];

    const result = await handleZavorthCliRegistrySessionsCommand({
      runtime: asPartial({}),
      effectiveFlags: createFlags(true),
      commandName: 'memory',
      args: 'receipts "lembre preferencia de tom"',
      writer: {
        line: (text) => writes.push(text),
        error: (text) => writes.push(text),
      },
    });

    expect(result).toEqual(expect.objectContaining({
      ok: true,
      handled: true,
    }));
    const payload = JSON.parse(writes[0] || '{}');
    expect(payload).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.memory-receipts',
      audit: expect.objectContaining({
        allMemoryHasReceipt: true,
        canForgetOrCorrect: true,
      }),
    }));
    expect(payload.receipts[0]).toEqual(expect.objectContaining({
      memoryId: 'cli-memory-signal',
      actions: expect.objectContaining({
        askSourceCommand: 'zavorth memory source cli-memory-signal',
      }),
    }));
  });

  it('formats a compact human summary', () => {
    const snapshot = buildMemoryWithReceiptsCliSnapshot({
      text: 'preferencia de tom',
      userId: 'grey',
      sessionId: 'session-cli-memory-human',
    });

    const text = formatMemoryWithReceiptsSnapshot(snapshot);

    expect(text).toContain('Memory With Receipts - Memory Receipts');
    expect(text).toContain('Receipts');
    expect(text).toContain('forget: zavorth memory forget');
    expect(text).toMatch(/ZavorthControl: \/zavorthControl\.\.\.sector=dreams/i);
  });
});
