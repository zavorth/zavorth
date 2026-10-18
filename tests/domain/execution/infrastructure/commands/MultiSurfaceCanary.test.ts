import { UnifiedCommandRegistry } from '../../../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type { UnifiedCommandContext, UnifiedCommandDescriptor } from '../../../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type { SurfaceCapabilities } from '../../../../../src/domain/execution/infrastructure/commands/SurfaceAdapter.js';
import type { CommandResult } from '../../../../../src/domain/execution/infrastructure/commands/CommandResult.js';

/**
 * Fire test: the same canary command ("version") executes ONCE and the
 * SurfaceAdapter projects it into the correct format for 4 surface
 * families, driven by the canonical sensory.modalities from the
 * SurfacePlatformDescriptor. No mocks — real DTO, real adapter, real
 * rendering decisions.
 */
describe('Multi-Surface Canary: "version" command', () => {
  // ── The canary handler (thin dispatcher, pure data) ──
  const versionResult: CommandResult = {
    ok: true,
    title: 'Zavorth',
    blocks: [
      { kind: 'status', state: 'ready', message: 'v2.0.0' },
      {
        kind: 'table',
        title: 'Runtime',
        rows: [
          { label: 'Engine', value: 'Local-first governed runtime', tone: 'positive' },
          { label: 'Code TUI', value: 'Available', tone: 'positive' },
          { label: 'Channels', value: 'WhatsApp ready', tone: 'positive' },
        ],
      },
      { kind: 'hint', message: 'Run `zavorth doctor` for full diagnostics.' },
    ],
    locale: 'en',
  };

  const versionCommand: UnifiedCommandDescriptor = {
    id: 'version',
    name: 'version',
    descriptionKey: 'native.version.description',
    group: 'core',
    handle: async () => versionResult,
  };

  // ── 4 surface families driven by canonical descriptor fields ──
  const cliSurface: SurfaceCapabilities = {
    kind: 'cli', locale: 'en', width: 80,
    sensoryModalities: ['streaming_text'],
    maxMessageLength: 4096,
  };
  const telegramSurface: SurfaceCapabilities = {
    kind: 'channel', channelId: 'telegram', locale: 'en', width: 60,
    sensoryModalities: ['streaming_text', 'interactive_cards', 'file_transfer', 'voice_duplex'],
    maxMessageLength: 4096,
  };
  const smsSurface: SurfaceCapabilities = {
    kind: 'channel', channelId: 'sms', locale: 'en', width: 40,
    sensoryModalities: ['streaming_text'],
    maxMessageLength: 160,
  };
  const desktopSurface: SurfaceCapabilities = {
    kind: 'desktop', locale: 'en', width: 120,
    sensoryModalities: ['streaming_text', 'interactive_cards', 'rich_canvas', 'file_transfer'],
    maxMessageLength: 100000,
  };

  function makeContext(surface: SurfaceCapabilities): UnifiedCommandContext {
    return { surface, args: [], flags: {}, locale: 'en', userId: 'test', sessionId: 'test' };
  }

  let registry: UnifiedCommandRegistry;
  let result: CommandResult;

  beforeAll(() => {
    registry = new UnifiedCommandRegistry();
    registry.register(versionCommand);
  });

  beforeEach(async () => {
    result = await registry.execute('version', makeContext(cliSurface));
  });

  it('executes the canary once and returns a pure CommandResult', () => {
    expect(result.ok).toBe(true);
    expect(result.title).toBe('Zavorth');
    expect(result.blocks).toHaveLength(3);
    expect(result.blocks[0].kind).toBe('status');
    expect(result.blocks[1].kind).toBe('table');
    expect(result.blocks[2].kind).toBe('hint');
  });

  // ── Surface 1: CLI terminal panel ──
  it('CLI surface renders a bordered terminal panel', () => {
    const output = registry.render(result, cliSurface);
    expect(output).toContain('┌─ Zavorth');
    expect(output).toContain('● v2.0.0');
    expect(output).toContain('● Engine');
    expect(output).toContain('zavorth doctor');
    expect(output).toContain('└');
    expect(output).not.toContain('{');
    expect(output).not.toContain('**');
  });

  // ── Surface 2: Telegram card (interactive_cards modality) ──
  it('Telegram surface renders a markdown card with emoji indicators', () => {
    const output = registry.render(result, telegramSurface);
    expect(output).toContain('**Zavorth**');
    expect(output).toContain('✅ Engine');
    expect(output).toContain('💡 Run `zavorth doctor`');
    expect(output).not.toContain('┌─');
    expect(output).not.toContain('"type"');
  });

  // ── Surface 3: SMS restricted (no cards, maxMessageLength=160) ──
  it('SMS surface degrades to plain text within 160 chars', () => {
    const output = registry.render(result, smsSurface);
    expect(output).toContain('Zavorth');
    expect(output).toContain('Engine:');
    expect(output.length).toBeLessThanOrEqual(160);
    expect(output).not.toContain('┌');
    expect(output).not.toContain('**');
    expect(output).not.toContain('✅');
  });

  // ── Surface 4: Desktop rich_canvas (structured JSON payload) ──
  it('Desktop surface emits structured JSON for reactive components', () => {
    const output = registry.render(result, desktopSurface);
    const parsed = JSON.parse(output);
    expect(parsed.type).toBe('command-result');
    expect(parsed.title).toBe('Zavorth');
    expect(parsed.ok).toBe(true);
    expect(parsed.blocks).toHaveLength(3);
    expect(parsed.blocks[0].kind).toBe('status');
    expect(parsed.blocks[1].kind).toBe('table');
    expect(output).not.toContain('┌');
    expect(output).not.toContain('**');
  });

  // ── Resilience: exceptions become structured errors, never crash ──
  it('catches a thrown handler and returns ok:false INTERNAL_ERROR', async () => {
    const crashRegistry = new UnifiedCommandRegistry();
    crashRegistry.register({
      id: 'crasher',
      name: 'crasher',
      descriptionKey: 'test',
      group: 'test',
      handle: async () => { throw new Error('boom: simulated crash'); },
    });
    const crashResult = await crashRegistry.execute('crasher', makeContext(cliSurface));
    expect(crashResult.ok).toBe(false);
    expect(crashResult.error?.code).toBe('INTERNAL_ERROR');
    expect(crashResult.error?.recoverable).toBe(true);
    expect(crashResult.error?.suggestedAction).toContain('boom');
  });

  it('returns a typed NOT_FOUND for unknown commands', async () => {
    const notFound = await registry.execute('nonexistent', makeContext(cliSurface));
    expect(notFound.ok).toBe(false);
    expect(notFound.error?.code).toBe('NOT_FOUND');
  });
});
