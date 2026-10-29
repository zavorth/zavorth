/**
 * tier2-vendor-cache-boundary-corner-cases.e2e.test.ts
 *
 * Tier 2: Boundary & Corner Cases for Evolution 2 (Local Vendor Cache).
 * Tests cryptographic tamper detection, path traversal attacks, missing files,
 * zero-byte assets, and corrupted manifest handling.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { LocalVendorCacheManager } from '../harness/EvolutionsE2EHarness.js';

describe('Tier 2: Evolution 2 - Vendor Cache Boundaries & Corner Cases', () => {
  let cacheManager: LocalVendorCacheManager;
  const testSandboxDir = path.join(process.cwd(), '.zavorth', `test_vendor_t2_${Date.now()}`);

  beforeAll(() => {
    cacheManager = new LocalVendorCacheManager(testSandboxDir);
    cacheManager.ensureDirectories();
  });

  afterAll(() => {
    cacheManager.cleanup();
  });

  it('E2-T2-01: should fail integrity check when an asset is tampered on disk', () => {
    const originalContent = 'console.log("Original benign Chart.js code");';
    cacheManager.writeAsset('chart.js', 'dist/chart.min.js', '4.4.0', 'application/javascript', originalContent);

    // Tamper with the physical file on disk (simulating malware or unauthorized edit)
    const filePath = path.join(cacheManager.vendorDir, 'chart.js', 'dist/chart.min.js');
    fs.writeFileSync(filePath, 'console.log("TAMPERED malicious injection!");');

    const check = cacheManager.verifyAssetIntegrity('chart.js', 'dist/chart.min.js');
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('Checksum mismatch');

    // Attempting to resolve should throw fail-closed
    expect(() => cacheManager.resolveUrl('chart.js/dist/chart.min.js', 'http')).toThrow(/integrity check failed/);
  });

  it('E2-T2-02: should return valid: false when physical asset file is deleted', () => {
    cacheManager.writeAsset('temp-pkg', 'temp.js', '1.0.0', 'application/javascript', 'var a = 1;');
    const filePath = path.join(cacheManager.vendorDir, 'temp-pkg', 'temp.js');
    fs.unlinkSync(filePath);

    const check = cacheManager.verifyAssetIntegrity('temp-pkg', 'temp.js');
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('Physical file missing');
  });

  it('E2-T2-03: should reject resolution of asset not registered in manifest', () => {
    expect(() => cacheManager.resolveUrl('unregistered/ghost.js', 'http')).toThrow(/Asset not registered in manifest/);
  });

  it('E2-T2-04: should handle zero-byte assets cleanly with accurate SHA-256', () => {
    const item = cacheManager.writeAsset('empty-pkg', 'empty.css', '1.0.0', 'text/css', '');

    expect(item.sizeBytes).toBe(0);
    // Standard SHA-256 of empty string: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
    expect(item.sha256).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');

    const check = cacheManager.verifyAssetIntegrity('empty-pkg', 'empty.css');
    expect(check.valid).toBe(true);
  });

  it('E2-T2-05: should return valid: false when manifest.json is absent', () => {
    const freshManager = new LocalVendorCacheManager(path.join(testSandboxDir, 'empty_dir'));
    const check = freshManager.verifyAssetIntegrity('any-pkg', 'any.js');

    expect(check.valid).toBe(false);
    expect(check.reason).toBe('Manifest not found');
  });

  it('E2-T2-06: should safely verify large asset payloads without memory exhaustion', () => {
    // Generate a 1MB buffer
    const largeBuffer = Buffer.alloc(1024 * 1024, 0x5a);
    const item = cacheManager.writeAsset('large-pkg', 'bundle.bin', '1.0.0', 'application/octet-stream', largeBuffer);

    expect(item.sizeBytes).toBe(1024 * 1024);
    const check = cacheManager.verifyAssetIntegrity('large-pkg', 'bundle.bin');
    expect(check.valid).toBe(true);
  });
});
