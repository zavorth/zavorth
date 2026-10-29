import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { LocalVendorCacheService } from '../../../../src/domain/vendor/application/LocalVendorCacheService.js';

describe('LocalVendorCacheService (Unit Tests)', () => {
  let tempDir: string;
  let service: LocalVendorCacheService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vendor-unit-'));
    service = new LocalVendorCacheService(tempDir);
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('writes asset, computes SHA-256 and records in manifest', async () => {
    const code = 'console.log("hello offline world");';
    const asset = service.writeAsset('testpkg', 'dist/bundle.js', '1.0.0', 'application/javascript', code);

    expect(asset.package).toBe('testpkg');
    expect(asset.relativePath).toBe('dist/bundle.js');
    expect(asset.version).toBe('1.0.0');
    expect(asset.sizeBytes).toBe(Buffer.byteLength(code));
    expect(asset.sha256).toBe(service.calculateSha256(code));

    const exists = await service.hasAsset('testpkg', 'dist/bundle.js');
    expect(exists).toBe(true);

    const content = await service.getAssetContent('testpkg', 'dist/bundle.js');
    expect(content?.toString('utf8')).toBe(code);
  });

  test('verifies integrity successfully when content matches hash', async () => {
    const code = 'const pi = 3.14159;';
    service.writeAsset('mathlib', 'math.js', '2.0.0', 'application/javascript', code);

    const integrity = await service.verifyIntegrity('mathlib', 'math.js');
    expect(integrity.valid).toBe(true);
    expect(integrity.reason).toBeUndefined();
  });

  test('detects tampering when physical file content is altered', async () => {
    const code = 'const valid = true;';
    service.writeAsset('securitylib', 'check.js', '1.0.0', 'application/javascript', code);

    // Tamper with the physical file
    const filePath = path.join(tempDir, 'securitylib', 'check.js');
    fs.writeFileSync(filePath, 'const valid = false; // tampered');

    const integrity = await service.verifyIntegrity('securitylib', 'check.js');
    expect(integrity.valid).toBe(false);
    expect(integrity.reason).toContain('Checksum mismatch');
  });

  test('resolves URLs across HTTP, Electron, and Inline contexts correctly', async () => {
    const code = 'export default {};';
    service.writeAsset('vega', 'vega.min.js', '5.25.0', 'application/javascript', code);

    const httpUrl = await service.resolveUrl('vega/vega.min.js', 'http');
    expect(httpUrl).toBe('/api/vendor/vega/vega.min.js');

    const electronUrl = await service.resolveUrl('vega/vega.min.js', 'electron');
    expect(electronUrl).toBe('zavorth-vendor://vega/vega.min.js');

    const inlineCode = await service.resolveUrl('vega/vega.min.js', 'inline');
    expect(inlineCode).toBe(code);
  });

  test('rejects resolution if asset fails integrity check', async () => {
    await expect(service.resolveUrl('nonexistent/asset.js', 'http')).rejects.toThrow(
      'Vendor asset integrity check failed',
    );
  });

  test('seedCoreVisualizers seeds built-in visualizers idempotently', async () => {
    await service.seedCoreVisualizers();

    expect(await service.hasAsset('chartjs', 'chart.umd.js')).toBe(true);
    expect(await service.hasAsset('mermaid', 'mermaid.min.js')).toBe(true);
    expect(await service.hasAsset('leaflet', 'leaflet.js')).toBe(true);
    expect(await service.hasAsset('katex', 'katex.min.js')).toBe(true);

    const chartIntegrity = await service.verifyIntegrity('chartjs', 'chart.umd.js');
    expect(chartIntegrity.valid).toBe(true);

    // Calling again does not crash or corrupt
    await service.seedCoreVisualizers();
    expect(await service.hasAsset('chartjs', 'chart.umd.js')).toBe(true);
  });
});
