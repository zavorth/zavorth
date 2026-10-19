import {
  CANONICAL_ROOTS,
  COMMAND_ALIASES,
  resolveCanonical,
  registerCanonicalCommands,
  buildAutocompleteList,
} from '../../../../../src/domain/execution/infrastructure/commands/commandCatalog.js';
import { UnifiedCommandRegistry } from '../../../../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry.js';
import type { SurfaceCapabilities } from '../../../../../src/domain/execution/infrastructure/commands/SurfaceAdapter.js';

/**
 * Phase B consolidation lock: the 15 canonical roots are registered in the
 * UCR, every legacy command resolves to its canonical root via the alias
 * map (zero breakage), and the autocomplete list loads dynamically from
 * the catalog — not from a hardcoded string list.
 */
describe('Command Consolidation (Phase B)', () => {
  const cliSurface: SurfaceCapabilities = {
    kind: 'cli', locale: 'en', width: 80,
    sensoryModalities: ['streaming_text'], maxMessageLength: 4096,
  };

  let registry: UnifiedCommandRegistry;

  beforeAll(() => {
    registry = new UnifiedCommandRegistry();
    registerCanonicalCommands((d) => registry.register(d));
  });

  // ── 15 canonical roots ──
  it('registers exactly 15 canonical roots', () => {
    expect(CANONICAL_ROOTS).toHaveLength(15);
    expect(registry.listAll()).toHaveLength(15);
  });

  it('every canonical root has a valid id, name, descriptionKey, and handle', () => {
    for (const root of CANONICAL_ROOTS) {
      expect(root.id).toBeTruthy();
      expect(root.name).toBeTruthy();
      expect(root.descriptionKey).toMatch(/^command\./);
      expect(typeof root.handle).toBe('function');
    }
  });

  // ── Alias resolution (zero breakage) ──
  it('resolves every legacy alias to its canonical root', () => {
    const aliasEntries = Object.entries(COMMAND_ALIASES);
    expect(aliasEntries.length).toBeGreaterThanOrEqual(30);
    for (const [alias, canonical] of aliasEntries) {
      const resolved = resolveCanonical(alias);
      expect(resolved).toBe(canonical);
      const descriptor = registry.getById(resolved);
      expect(descriptor).toBeDefined();
    }
  });

  it('resolveCanonical is case-insensitive', () => {
    expect(resolveCanonical('CHAT')).toBe('chat');
    expect(resolveCanonical('Doctor')).toBe('doctor');
    expect(resolveCanonical('MNEMOS')).toBe('memory');
  });

  it('unknown commands pass through unchanged', () => {
    expect(resolveCanonical('nonexistent')).toBe('nonexistent');
    expect(resolveCanonical('chat')).toBe('chat');
  });

  // ── Critical alias spot checks ──
  it.each([
    ['mnemos', 'memory'],
    ['xai', 'doctor'],
    ['atlas', 'install'],
    ['ask', 'chat'],
    ['infer', 'chat'],
    ['exec-policy', 'config'],
    ['status', 'doctor'],
    ['health', 'doctor'],
    ['connect', 'channels'],
    ['plugins', 'install'],
    ['secrets', 'security'],
    ['nodes', 'network'],
    ['reset', 'backup'],
    // `completions` is its own command (shell-script generator), never an alias of help.
    ['deploy', 'daemon'],
  ])('alias %s resolves to %s', (alias, canonical) => {
    expect(resolveCanonical(alias)).toBe(canonical);
  });

  // ── Autocomplete loads dynamically ──
  it('builds a dynamic autocomplete list from the catalog', () => {
    const items = buildAutocompleteList();
    // 15 roots + subcommands + 44 aliases
    expect(items.length).toBeGreaterThan(15);
    const rootIds = items.filter((i) => !i.isAlias).map((i) => i.id);
    expect(rootIds).toContain('chat');
    expect(rootIds).toContain('channels');
    expect(rootIds).toContain('memory');
    expect(rootIds).toContain('doctor');
    const aliasIds = items.filter((i) => i.isAlias).map((i) => i.id);
    expect(aliasIds).toContain('mnemos');
    expect(aliasIds).toContain('xai');
    expect(aliasIds).toContain('connect');
  });

  it('autocomplete includes subcommands with description keys', () => {
    const items = buildAutocompleteList();
    const subcommands = items.filter((i) => i.id.includes(' ') && !i.isAlias);
    expect(subcommands.length).toBeGreaterThan(15);
    expect(items.some((i) => i.id === 'channels pair')).toBe(true);
    expect(items.some((i) => i.id === 'daemon start')).toBe(true);
    expect(items.some((i) => i.id === 'doctor explain')).toBe(true);
  });

  // ── Handlers produce pure CommandResult ──
  it('canonical root handlers return pure CommandResult DTOs', async () => {
    for (const root of ['version', 'doctor', 'channels', 'help']) {
      const result = await registry.execute(root, {
        surface: cliSurface, args: [], flags: {},
        locale: 'en', userId: 'test', sessionId: 'test',
      });
      expect(result.ok).toBe(true);
      expect(result.blocks.length).toBeGreaterThan(0);
      expect(result.title).toBeTruthy();
      expect(typeof result.title).toBe('string');
    }
  });

  it('every handler produces at least one block with a kind', async () => {
    for (const root of CANONICAL_ROOTS) {
      const result = await registry.execute(root.id, {
        surface: cliSurface, args: [], flags: {},
        locale: 'en', userId: 'test', sessionId: 'test',
      });
      expect(result.blocks.length).toBeGreaterThan(0);
      expect(result.blocks[0].kind).toBeTruthy();
    }
  });
});
