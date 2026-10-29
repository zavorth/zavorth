/**
 * tier1-vendor-asset-cache.e2e.test.ts
 *
 * Tier 1: Feature Coverage for Evolution 2 (Local Vendor Cache for Offline Visualization).
 * Tests opaque-box behavior, SHA-256 integrity checks, multi-context asset resolution,
 * and zero-CDN rendering for core visualization engines.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { LocalVendorCacheManager } from '../harness/EvolutionsE2EHarness.js';

describe('Tier 1: Evolution 2 - Local Vendor Cache for Offline Visualization', () => {
  let cacheManager: LocalVendorCacheManager;
  const testSandboxDir = path.join(process.cwd(), '.zavorth', `test_vendor_t1_${Date.now()}`);

  beforeAll(() => {
    cacheManager = new LocalVendorCacheManager(testSandboxDir);
    cacheManager.ensureDirectories();
  });

  afterAll(() => {
    cacheManager.cleanup();
  });

  it('E2-T1-01: should write vendor asset and record cryptographic SHA-256 in manifest.json', () => {
    const assetContent = '/* Chart.js v4.4.1 bundle mock */ window.Chart = class {};';
    const item = cacheManager.writeAsset(
      'chart.js',
      'dist/chart.umd.js',
      '4.4.1',
      'application/javascript',
      assetContent
    );

    expect(item.package).toBe('chart.js');
    expect(item.relativePath).toBe('dist/chart.umd.js');
    expect(item.sizeBytes).toBe(Buffer.byteLength(assetContent));
    expect(item.sha256).toHaveLength(64); // Hex-encoded SHA-256 string

    const manifestRaw = fs.readFileSync(cacheManager.manifestPath, 'utf8');
    const manifest = JSON.parse(manifestRaw);
    expect(manifest.assets['chart.js/dist/chart.umd.js']).toBeDefined();
    expect(manifest.assets['chart.js/dist/chart.umd.js'].sha256).toBe(item.sha256);
  });

  it('E2-T1-02: should verify SHA-256 integrity successfully on untampered asset', () => {
    const leafletContent = '/* Leaflet 1.9.4 */ window.L = { map: () => ({}) };';
    cacheManager.writeAsset('leaflet', 'dist/leaflet.js', '1.9.4', 'application/javascript', leafletContent);

    const check = cacheManager.verifyAssetIntegrity('leaflet', 'dist/leaflet.js');
    expect(check.valid).toBe(true);
    expect(check.reason).toBeUndefined();
  });

  it('E2-T1-03: should resolve asset URL for HTTP context (/api/vendor/)', () => {
    const mermaidContent = '/* Mermaid v11.17.2 */ window.mermaid = {};';
    cacheManager.writeAsset('mermaid', 'dist/mermaid.min.js', '11.17.2', 'application/javascript', mermaidContent);

    const resolved = cacheManager.resolveUrl('mermaid/dist/mermaid.min.js', 'http');
    expect(resolved).toBe('/api/vendor/mermaid/dist/mermaid.min.js');
  });

  it('E2-T1-04: should resolve asset URL for Electron custom protocol context (zavorth-vendor://)', () => {
    const prismContent = '/* Prism.js v1.29.0 */ window.Prism = {};';
    cacheManager.writeAsset('prismjs', 'prism.js', '1.29.0', 'application/javascript', prismContent);

    const resolved = cacheManager.resolveUrl('prismjs/prism.js', 'electron');
    expect(resolved).toBe('zavorth-vendor://prismjs/prism.js');
  });

  it('E2-T1-05: should resolve raw asset for inline script injection context', () => {
    const markedContent = '/* Marked v15.0.0 */ window.marked = { parse: (t) => t };';
    cacheManager.writeAsset('marked', 'marked.min.js', '15.0.0', 'application/javascript', markedContent);

    const resolved = cacheManager.resolveUrl('marked/marked.min.js', 'inline');
    expect(resolved).toContain('window.marked');
  });

  it('E2-T1-06: should support caching all standard visualization engines offline', () => {
    const supportedEngines = [
      { pkg: 'chart.js', file: 'dist/chart.umd.js', ver: '4.4.1' },
      { pkg: 'leaflet', file: 'dist/leaflet.js', ver: '1.9.4' },
      { pkg: 'mermaid', file: 'dist/mermaid.min.js', ver: '11.17.2' },
      { pkg: 'marked', file: 'lib/marked.umd.js', ver: '15.0.0' },
      { pkg: 'katex', file: 'dist/katex.min.js', ver: '0.16.8' },
      { pkg: 'tailwindcss', file: 'browser.js', ver: '4.0.0' },
    ];

    for (const engine of supportedEngines) {
      cacheManager.writeAsset(
        engine.pkg,
        engine.file,
        engine.ver,
        'application/javascript',
        `/* ${engine.pkg} bundle */`
      );
      const integrity = cacheManager.verifyAssetIntegrity(engine.pkg, engine.file);
      expect(integrity.valid).toBe(true);
    }
  });
});
