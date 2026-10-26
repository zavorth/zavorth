import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { loadWakeYaml } from '../../src/shared/config/wakeGate.js';
import { loadUiYaml } from '../../src/shared/config/uiGate.js';

describe('zavorth.yml wake and ui sections', () => {
  it('parses wake and ui fields', () => {
    const parsed = ZavorthYamlSchema.parse({
      wake: { ttlSeconds: 600, embedded: true, command: 'hey-zavorth', args: '--low-power' },
      ui: { skin: 'midnight', reducedMotion: true, asciiLogo: true, quiet: true },
    });
    expect(parsed.wake?.ttlSeconds).toBe(600);
    expect(parsed.wake?.embedded).toBe(true);
    expect(parsed.wake?.command).toBe('hey-zavorth');
    expect(parsed.ui?.skin).toBe('midnight');
    expect(parsed.ui?.quiet).toBe(true);
  });

  it('rejects non-positive ttl and non-boolean flags', () => {
    expect(() => ZavorthYamlSchema.parse({ wake: { ttlSeconds: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ ui: { quiet: 'yes' } })).toThrow();
  });
});

describe('wake and ui loaders pick every field (drift guard)', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-wake-ui-yaml-'));
    await fs.promises.writeFile(
      path.join(root, 'zavorth.yml'),
      [
        'wake:',
        '  ttlSeconds: 600',
        '  embedded: true',
        '  command: "hey-zavorth"',
        '  args: "--low-power"',
        'ui:',
        '  skin: "midnight"',
        '  reducedMotion: true',
        '  asciiLogo: true',
        '  quiet: true',
        '',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('loads wake and ui sections from fixture', () => {
    const wake = loadWakeYaml(root);
    expect(wake.ttlSeconds).toBe(600);
    expect(wake.embedded).toBe(true);
    expect(wake.command).toBe('hey-zavorth');
    expect(wake.args).toBe('--low-power');

    const ui = loadUiYaml(root);
    expect(ui.skin).toBe('midnight');
    expect(ui.reducedMotion).toBe(true);
    expect(ui.asciiLogo).toBe(true);
    expect(ui.quiet).toBe(true);
  });
});
