import fs from 'node:fs';
import path from 'node:path';

const capabilities = require('../../bin/lib/zavorth-capabilities.cjs') as {
  resolveCapability: (argv: string[]) =>
    | { hit: true; def: { command: string; strategy: string; cluster: string }; rest: string[] }
    | { hit: false };
  CODING_OWNED: Set<string>;
};

const projectRoot = path.resolve(__dirname, '..', '..');
const tablePath = path.join(projectRoot, 'bin', 'lib', 'cli-commands.json');

/**
 * Locks the bin routing contract for generated agent-runtime commands:
 * the committed LazyCommandRegistry table (bin/lib/cli-commands.json) fills
 * routing gaps without overriding hand-tuned defs or Code-owned commands.
 * `zavorth connect whatsapp` used to fall through to the Code TUI because
 * `connect` was missing here while the agent runtime fully supported it.
 */
describe('bin capability routing (generated table merge)', () => {
  it('commits the generated command table with the connect command', () => {
    const table = JSON.parse(fs.readFileSync(tablePath, 'utf8')) as Array<{ id: string }>;
    expect(Array.isArray(table)).toBe(true);
    expect(table.some((entry) => entry.id === 'connect')).toBe(true);
  });

  it('routes registry commands the bin never hand-declared', () => {
    const resolved = capabilities.resolveCapability(['connect', 'whatsapp']);
    expect(resolved.hit).toBe(true);
    if (!resolved.hit) return;
    expect(resolved.def.command).toBe('connect');
    expect(resolved.def.strategy).toBe('delegated');
    expect(resolved.def.cluster).toBe('channels-memory');
    expect(resolved.rest).toEqual(['whatsapp']);
  });

  it('never lets generated entries override hand-tuned defs', () => {
    const resolved = capabilities.resolveCapability(['setup', 'status']);
    expect(resolved.hit).toBe(true);
    if (!resolved.hit) return;
    expect(resolved.def.command).toBe('setup');
    expect(resolved.def.strategy).toBe('hybrid');
  });

  it('keeps Code-owned command names unintercepted', () => {
    expect(capabilities.resolveCapability(['pr']).hit).toBe(false);
    expect(capabilities.resolveCapability(['plugin']).hit).toBe(false);
  });

  it('still routes the Code-unowned registry alias of a Code-owned name', () => {
    const resolved = capabilities.resolveCapability(['plugins']);
    expect(resolved.hit).toBe(true);
    if (!resolved.hit) return;
    expect(resolved.def.command).toBe('plugins');
    expect(resolved.def.strategy).toBe('delegated');
  });
});
