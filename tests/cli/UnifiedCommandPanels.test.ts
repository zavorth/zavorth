import { SurfaceAdapter, type SurfaceCapabilities } from '../../src/domain/execution/infrastructure/commands/SurfaceAdapter';
import { unifiedCommandRegistry } from '../../src/domain/execution/infrastructure/commands/UnifiedCommandRegistry';
import { registerCanonicalCommands } from '../../src/domain/execution/infrastructure/commands/commandCatalog';
import type { CommandResult } from '../../src/domain/execution/infrastructure/commands/CommandResult';

const CAPS: SurfaceCapabilities = {
  kind: 'cli',
  locale: 'en',
  width: 80,
  sensoryModalities: ['streaming_text'],
  maxMessageLength: 4096,
};

const CTX = {
  surface: CAPS,
  args: [] as string[],
  flags: {},
  locale: 'en',
  userId: 'test',
  sessionId: 'test',
};

function render(result: CommandResult): string[] {
  return new SurfaceAdapter(CAPS).render(result).split('\n');
}

describe('Unified command terminal panels', () => {
  beforeAll(() => {
    if (unifiedCommandRegistry.listAll().length === 0) {
      registerCanonicalCommands((descriptor) => unifiedCommandRegistry.register(descriptor));
    }
  });

  it('renders help as a single screen grouped by domain', async () => {
    const result = await unifiedCommandRegistry.execute('help', CTX);
    const lines = render(result);

    expect(lines.length).toBeLessThan(20);
    for (const root of ['home', 'chat', 'channels', 'memory', 'install', 'daemon', 'doctor', 'tasks', 'config', 'security', 'network', 'docs', 'backup', 'help', 'version']) {
      expect(lines.join('\n')).toContain(root);
    }
    expect(lines.join('\n')).toContain('Core ');
    expect(lines.join('\n')).toContain('Channels ');
    // CommandDef-style usage hints: arguments and subcommands are visible.
    const panel = lines.join('\n');
    expect(panel).toMatch(/chat \[prompt\]/);
    expect(panel).toMatch(/channels <name> \[pair\|status\|…\]/);
    expect(panel).toMatch(/help \[command\]/);
  });

  it('renders the channels stub honestly with the native path pointer', async () => {
    const result = await unifiedCommandRegistry.execute('channels', CTX);
    const panel = render(result).join('\n');

    expect(panel).toContain('Live channel inventory is served by the native `zavorth channels` path.');
    expect(panel).toContain('Run `zavorth channels <name> pair` to pair a channel.');
    // No invented channel state may reach the panel.
    expect(panel).not.toContain('WhatsApp');
    expect(panel).not.toContain('Connected channels');
    for (const line of render(result)) {
      expect(line).toHaveLength(80);
    }
  });

  it('renders the pairing panel with a centered QR and three numbered steps', async () => {
    const result = await unifiedCommandRegistry.execute('channels', {
      ...CTX,
      args: ['whatsapp', 'pair'],
    });
    const lines = render(result);
    const panel = lines.join('\n');
    const qrBlock = result.blocks.find((block) => block.kind === 'qr');

    expect(panel).toContain('Pair whatsapp');
    expect(panel).toContain('1. Open whatsapp on your phone.');
    expect(panel).toContain('2. Tap Linked devices, then Link a device.');
    expect(panel).toContain('3. Scan this code to connect.');
    expect(result.data).toMatchObject({ channel: 'whatsapp', mode: 'pair' });
    expect(qrBlock).toMatchObject({ kind: 'qr', raw: 'zavorth://pair/whatsapp' });
    // jest ESM cannot load the untransformed CJS qrcode package; the panel
    // must degrade honestly to the placeholder. Real art on the production
    // path (dist/tsx) is verified by the bin smoke, not in this unit test.
    expect(panel).toContain('[QR CODE]');
    for (const line of lines) {
      expect(line).toHaveLength(80);
    }
  });

  it('renders doctor as an honest pointer to the native diagnostics', async () => {
    const result = await unifiedCommandRegistry.execute('doctor', CTX);
    const panel = render(result).join('\n');

    expect(panel).toContain('Diagnostics');
    expect(panel).toContain('Full system diagnostics are served by the native `zavorth doctor` path.');
    // No invented subsystem state may reach the panel.
    expect(panel).not.toContain('Health');
    expect(panel).not.toContain('Database');
    for (const line of render(result)) {
      expect(line).toHaveLength(80);
    }
  });

  it('centers pre-rendered QR art and keeps the box closed', () => {
    const qrArt = ['██ ██', '█  ██', '██ ██'];
    const result: CommandResult = {
      ok: true,
      title: 'Pair test',
      blocks: [
        { kind: 'qr', raw: 'zavorth://pair/test', qrAscii: qrArt.join('\n'), instructions: ['Step one', 'Step two', 'Step three'] },
      ],
      locale: 'en',
    };
    const lines = render(result);

    const artLines = lines.filter((line) => line.includes('█'));
    expect(artLines).toHaveLength(3);
    const firstArt = artLines[0].replace('│', '').replace('│', '').trimStart();
    const lastArt = artLines[2].replace('│', '').replace('│', '').trimStart();
    expect(firstArt.length).toBe(lastArt.length);
    expect(lines.some((line) => line.includes('1. Step one'))).toBe(true);
    expect(lines.every((line) => line.length === 80)).toBe(true);
  });

  it('falls back to a QR placeholder when no art is available', () => {
    const result: CommandResult = {
      ok: true,
      title: 'Pair test',
      blocks: [
        { kind: 'qr', raw: 'zavorth://pair/test', instructions: ['Step one'] },
      ],
      locale: 'en',
    };

    expect(render(result).join('\n')).toContain('[QR CODE]');
  });
});
