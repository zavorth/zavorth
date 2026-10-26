import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { runPlugins } from '../../../src/presentation/cli/plugins/ZavorthCliPluginsNamespace.js';

describe('E2E: zavorth plugin native-catalog install (F6.2 smoke)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-ncat-'));
    fs.mkdirSync(path.join(root, 'plugins', 'catalog'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'plugins', 'catalog', 'zavorth-curated.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin-catalog.v1',
        entries: [
          {
            id: 'e2e-pack',
            name: 'E2E Pack',
            version: '1.0.0',
            summary: 'End-to-end smoke fixture.',
            tags: ['e2e'],
            tier: 'first-party',
            source: 'skill-library/native/e2e-pack',
          },
        ],
      }),
      'utf8',
    );
    const skillDir = path.join(root, 'skill-library', 'native', 'e2e-pack');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# E2E pack\n\nDemo skill for CLI install smoke.\n', 'utf8');
    fs.writeFileSync(
      path.join(skillDir, 'manifest.json'),
      JSON.stringify({
        name: 'e2e-pack',
        version: '1.0.0',
        description: 'E2E pack fixture for native-catalog install.',
        author: 'zavorth-test',
        category: 'other',
        tags: ['e2e'],
      }),
      'utf8',
    );
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('governs install with consent: policy decision is persisted as receipt + telemetry', async () => {
    const result = await runPlugins(root, ['native-catalog', 'install', 'e2e-pack', '--consent', '--json']);
    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(result.output) as {
      ok: boolean;
      result: { ok: boolean; installedPath: string | null; notes: string[] };
    };
    // Governed path: the pipeline policy decides (allow/block); the CLI must
    // surface the receipt + record telemetry for either outcome.
    expect(payload.result.notes.some((note) => note.startsWith('receipt:'))).toBe(true);
    expect(payload.ok).toBe(true);
    expect(payload.result.notes.some((note) => note.includes('catalog install via pipeline: status='))).toBe(true);
    if (payload.ok && payload.result.installedPath) {
      const installedReal = fs.realpathSync(payload.result.installedPath);
      const rootReal = fs.realpathSync(root);
      expect(installedReal.toLowerCase().startsWith(rootReal.toLowerCase())).toBe(true);
      expect(fs.existsSync(path.join(installedReal, 'SKILL.md'))).toBe(true);
    }

    const ledgerPath = path.join(root, '.zavorth', 'receipts', 'plugin-os-telemetry.jsonl');
    expect(fs.existsSync(ledgerPath)).toBe(true);
    const events = fs
      .readFileSync(ledgerPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { kind: string; pluginId?: string | null; meta?: Record<string, unknown> });
    expect(events.some((event) => event.kind === 'catalog-apply' && event.pluginId === 'e2e-pack')).toBe(true);
    expect(events.some((event) => typeof event.meta?.receiptId === 'string')).toBe(true);
  });

  it('blocks without consent and leaves no telemetry or materials', async () => {
    const result = await runPlugins(root, ['native-catalog', 'install', 'e2e-pack', '--json']);
    const payload = JSON.parse(result.output) as { ok: boolean; consentRequired: boolean };
    expect(payload.ok).toBe(false);
    expect(payload.consentRequired).toBe(true);

    expect(
      fs.existsSync(path.join(root, '.zavorth', 'receipts', 'plugin-os-telemetry.jsonl')),
    ).toBe(false);
  });
});
