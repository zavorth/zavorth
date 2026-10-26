import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginCatalogService, PLUGIN_CATALOG_SCHEMA_VERSION } from '../../../../src/domain/ecosystem/plugins/PluginCatalogService.js';
import { PluginInstallService, PluginInstallError } from '../../../../src/domain/ecosystem/plugins/PluginInstallService.js';

describe('PluginCatalogService (bundled curated JSON)', () => {
  it('reads the bundled catalog with schema zavorth.plugin-catalog.v1', () => {
    const service = new PluginCatalogService({ projectRoot: process.cwd() });
    const catalog = service.read();

    expect(catalog.schemaVersion).toBe(PLUGIN_CATALOG_SCHEMA_VERSION);
    expect(catalog.entries.length).toBeGreaterThan(0);
    expect(catalog.entries.every((entry) => entry.id && entry.name && entry.source)).toBe(true);
  });

  it('returns empty catalog when the bundled file is missing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-catalog-'));
    const service = new PluginCatalogService({ projectRoot: root });
    expect(service.read().entries).toHaveLength(0);
  });

  it('rejects a mismatched schema version', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-catalog-'));
    const catalogPath = path.join(root, 'plugins', 'catalog');
    fs.mkdirSync(catalogPath, { recursive: true });
    fs.writeFileSync(
      path.join(catalogPath, 'zavorth-curated.json'),
      JSON.stringify({ schemaVersion: 'legacy.v0', entries: [] }),
      'utf8',
    );

    expect(() => new PluginCatalogService({ projectRoot: root }).read()).toThrow(/schema/);
  });

  it('getById resolves entries case-insensitively', () => {
    const service = new PluginCatalogService({ projectRoot: process.cwd() });
    const entry = service.getById('SALES-PACK');
    expect(entry?.id).toBe('sales-pack');
    expect(service.getById('missing-entry')).toBeNull();
  });
});

describe('PluginInstallService (F2)', () => {
  it('previews a catalog entry without writing to disk', () => {
    const service = new PluginInstallService({ projectRoot: process.cwd() });
    const result = service.preview({ kind: 'catalog', id: 'sales-pack' });

    expect(result.name).toBe('Zavorth Sales Amplifier');
    expect(result.installedPath).toBeNull();
    expect(result.notes.some((note) => note.includes('source=skill-library/native'))).toBe(true);
  });

  it('throws for unknown catalog entries', () => {
    const service = new PluginInstallService({ projectRoot: process.cwd() });
    expect(() => service.preview({ kind: 'catalog', id: 'does-not-exist' })).toThrow(
      PluginInstallError,
    );
  });

  it('requires explicit consent for catalog install', async () => {
    const service = new PluginInstallService({ projectRoot: process.cwd() });
    await expect(service.install({ kind: 'catalog', id: 'sales-pack' })).rejects.toThrow(/[Cc]onsent/);
  });

  it('fails local install when the source directory is missing', async () => {
    const service = new PluginInstallService({ projectRoot: process.cwd() });
    await expect(
      service.install({ kind: 'local', path: path.join(os.tmpdir(), 'zavorth-no-such-plugin') }),
    ).rejects.toThrow(/missing/i);
  });

  it('records a catalog-apply telemetry event on catalog install (F5)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f5-telemetry-'));
    const catalogDir = path.join(root, 'plugins', 'catalog');
    fs.mkdirSync(catalogDir, { recursive: true });
    fs.writeFileSync(
      path.join(catalogDir, 'zavorth-curated.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin-catalog.v1',
        entries: [
          {
            id: 'f5-demo',
            name: 'F5 Demo',
            version: '1.0.0',
            summary: 'Telemetry wiring probe.',
            tier: 'first-party',
            tags: ['f5'],
            source: 'skill-library/native',
          },
        ],
      }),
      'utf8',
    );

    const service = new PluginInstallService({ projectRoot: root });
    const result = await service.install({ kind: 'catalog', id: 'f5-demo' }, { consent: true });
    expect(result.notes.some((note) => note.startsWith('receipt:'))).toBe(true);

    const ledgerPath = path.join(root, '.zavorth', 'receipts', 'plugin-os-telemetry.jsonl');
    expect(fs.existsSync(ledgerPath)).toBe(true);
    const events = fs
      .readFileSync(ledgerPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { kind: string; pluginId?: string | null; meta?: Record<string, unknown> });
    const event = events.find((item) => item.kind === 'catalog-apply');
    expect(event).toBeDefined();
    expect(event?.pluginId).toBe('f5-demo');
    expect(event?.meta?.channel).toBe('native-catalog');
    expect(event?.meta?.source).toBe('skill-library/native');
    expect(typeof event?.meta?.receiptId).toBe('string');
  });
});
