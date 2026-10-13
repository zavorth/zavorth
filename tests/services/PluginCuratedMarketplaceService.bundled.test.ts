import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginCuratedMarketplaceService } from "../../src/domain/ecosystem/infrastructure/plugins/PluginCuratedMarketplaceService.js";

describe('PluginCuratedMarketplaceService bundled first-party layer', () => {
  function makeCatalogRoot(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mkt-bundled-'));
    const bundledDir = path.join(root, 'plugins', 'catalog');
    fs.mkdirSync(bundledDir, { recursive: true });
    fs.writeFileSync(
      path.join(bundledDir, 'zavorth-curated.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin-catalog.v1',
        entries: [
          {
            id: 'sales-pack',
            name: 'Zavorth Sales Amplifier',
            version: '1.0.0',
            summary: 'Bundled first-party pack.',
            tags: ['sales'],
            tier: 'first-party',
            source: 'skill-library/native',
          },
        ],
      }),
      'utf8',
    );
    return root;
  }

  it('merges bundled v1 entries ahead of the legacy config catalog', () => {
    const root = makeCatalogRoot();
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    // Precedence check: same id in both catalogs → bundled wins.
    fs.writeFileSync(
      path.join(root, 'config', 'plugin-marketplace-curated.json'),
      JSON.stringify([{ id: 'sales-pack', name: 'Legacy Clone' }]),
      'utf8',
    );

    const service = new PluginCuratedMarketplaceService({ projectRoot: root, remoteUrl: null });
    const result = service.list({ root });

    const entry = result.entries.find((item) => item.id === 'sales-pack');
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('Zavorth Sales Amplifier');
    expect(entry?.tier).toBe('first-party');
    expect(result.sources?.some((source) => source.kind === 'bundled')).toBe(true);
    expect(result.sources?.some((source) => source.kind === 'local' && source.count === 0)).toBe(true);
  });

  it('works without the legacy config (bundled only)', () => {
    const root = makeCatalogRoot();
    const service = new PluginCuratedMarketplaceService({ projectRoot: root, remoteUrl: null });
    const result = service.list({ root });

    expect(result.entries.some((entry) => entry.id === 'sales-pack')).toBe(true);
    expect(result.formatText().includes('bundled')).toBe(true);
  });

  it('ignores a broken bundled file without failing the list', () => {
    const root = makeCatalogRoot();
    fs.writeFileSync(
      path.join(root, 'plugins', 'catalog', 'zavorth-curated.json'),
      '{ broken json',
      'utf8',
    );
    const service = new PluginCuratedMarketplaceService({ projectRoot: root, remoteUrl: null });
    const result = service.list({ root });

    expect(result.entries).toEqual([]);
    expect(result.findings.some((finding) => finding.includes('bundled parse failed'))).toBe(true);
  });
});
