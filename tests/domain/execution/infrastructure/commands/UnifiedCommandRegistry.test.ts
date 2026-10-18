import { UnifiedCommandRegistry } from '../../../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type { UnifiedCommandContext } from '../../../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type { CommandResult } from '../../../../../src/domain/execution/infrastructure/commands/CommandResult.js';

/**
 * Phase A foundation lock: the UCR accepts handlers that return pure
 * CommandResult DTOs, and the SurfaceAdapter renders them into
 * surface-appropriate output driven by sensory modalities.
 */
describe('UnifiedCommandRegistry (Phase A)', () => {
  const cliSurface = {
    kind: 'cli' as const,
    modality: {
      supportsInteractiveCards: false,
      supportsTables: true,
      supportsQrCodes: true,
      maxMessageLength: 4096,
    },
    locale: 'en',
    width: 80,
  };

  const channelsResult: CommandResult = {
    ok: true,
    title: 'WhatsApp',
    blocks: [
      { kind: 'status', state: 'standby', message: 'Not configured' },
      {
        kind: 'table',
        title: 'Capabilities',
        rows: [
          { label: 'Read messages', value: 'Yes', tone: 'positive' },
          { label: 'Send messages', value: 'Yes', tone: 'positive' },
          { label: 'QR pairing', value: 'Yes', tone: 'positive' },
          { label: 'Voice', value: 'No', tone: 'negative' },
        ],
      },
      { kind: 'hint', message: 'Run: zavorth channels whatsapp pair' },
    ],
    locale: 'en',
  };

  function makeContext(args: string[] = []): UnifiedCommandContext {
    return {
      surface: cliSurface,
      args,
      flags: {},
      locale: 'en',
      userId: 'test',
      sessionId: 'test',
    };
  }

  it('registers and executes a command returning pure CommandResult data', async () => {
    const registry = new UnifiedCommandRegistry();
    registry.register({
      id: 'channels-whatsapp',
      name: 'channels whatsapp',
      descriptionKey: 'native.channels.description',
      group: 'channels',
      handle: async () => channelsResult,
    });

    const result = await registry.execute('channels-whatsapp', makeContext());
    expect(result.ok).toBe(true);
    expect(result.title).toBe('WhatsApp');
    expect(result.blocks).toHaveLength(3);
    expect(result.blocks[0].kind).toBe('status');
    expect(result.blocks[1].kind).toBe('table');
  });

  it('rejects duplicate command ids', () => {
    const registry = new UnifiedCommandRegistry();
    registry.register({
      id: 'test',
      name: 'test',
      descriptionKey: 'test',
      group: 'test',
      handle: async () => channelsResult,
    });
    expect(() => {
      registry.register({
        id: 'test',
        name: 'test',
        descriptionKey: 'test',
        group: 'test',
        handle: async () => channelsResult,
      });
    }).toThrow(/Duplicate UCR command id/);
  });

  it('returns a typed error result for unknown commands', async () => {
    const registry = new UnifiedCommandRegistry();
    const result = await registry.execute('nonexistent', makeContext());
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('NOT_FOUND');
    expect(result.blocks[0].kind).toBe('hint');
  });

  it('renders CommandResult through the SurfaceAdapter as a terminal panel', () => {
    const registry = new UnifiedCommandRegistry();
    const output = registry.render(channelsResult, cliSurface);
    expect(output).toContain('WhatsApp');
    expect(output).toContain('Not configured');
    expect(output).toContain('Read messages');
    expect(output).toContain('QR pairing');
    expect(output).toContain('zavorth channels whatsapp pair');
    expect(output).toContain('┌─');
    expect(output).toContain('└');
  });

  it('renders the status block with the standby symbol', () => {
    const registry = new UnifiedCommandRegistry();
    const output = registry.render(channelsResult, cliSurface);
    expect(output).toContain('○ Not configured');
  });

  it('renders the table with positive/negative tone symbols', () => {
    const registry = new UnifiedCommandRegistry();
    const output = registry.render(channelsResult, cliSurface);
    expect(output).toContain('● Read messages');
    expect(output).toContain('✕ Voice');
  });
});
