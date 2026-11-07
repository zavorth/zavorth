import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DistributionIntegrityService } from '../../../src/domain/distribution/domain/services/DistributionIntegrityService';

describe('DistributionIntegrityService', () => {
  let service: DistributionIntegrityService;
  let tempDir: string;

  beforeEach(() => {
    service = new DistributionIntegrityService();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dist-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('computeFileHash', () => {
    it('computes expected SHA256 digest for known string', () => {
      const testFile = path.join(tempDir, 'sample.txt');
      fs.writeFileSync(testFile, 'hello zavorth standalone', 'utf8');

      const hash = service.computeFileHash(testFile);
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('computes valid SHA256 for empty file', () => {
      const emptyFile = path.join(tempDir, 'empty.bin');
      fs.writeFileSync(emptyFile, Buffer.alloc(0));

      const hash = service.computeFileHash(emptyFile);
      // Known sha256 of empty buffer
      expect(hash).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });
  });

  describe('generateManifest', () => {
    it('indexes files recursively and excludes release-manifest.json', () => {
      // Create test directory structure
      fs.writeFileSync(path.join(tempDir, 'zavorth.exe'), 'mock binary');
      fs.writeFileSync(path.join(tempDir, 'release-manifest.json'), '{"version": "1.0.0"}');

      const subDir = path.join(tempDir, 'native');
      fs.mkdirSync(subDir);
      fs.writeFileSync(path.join(subDir, 'better_sqlite3.node'), 'mock addon');

      const manifest = service.generateManifest(tempDir, '2.0.0', 'win32', 'x64');

      expect(manifest.version).toBe('2.0.0');
      expect(manifest.platform).toBe('win32');
      expect(manifest.arch).toBe('x64');
      expect(manifest.files.length).toBe(2);

      const fileNames = manifest.files.map((f) => f.name);
      expect(fileNames).toContain('zavorth.exe');
      expect(fileNames).toContain('native/better_sqlite3.node');
      expect(fileNames).not.toContain('release-manifest.json');
    });

    it('handles empty directory gracefully', () => {
      const manifest = service.generateManifest(tempDir, '2.0.0');
      expect(manifest.files).toEqual([]);
      expect(manifest.version).toBe('2.0.0');
    });
  });

  describe('verifyDistribution', () => {
    it('validates pristine distribution successfully', () => {
      fs.writeFileSync(path.join(tempDir, 'bundle.cjs'), 'function test() {}');
      const subDir = path.join(tempDir, 'native');
      fs.mkdirSync(subDir);
      fs.writeFileSync(path.join(subDir, 'addon.node'), 'addon bytes');

      const manifest = service.generateManifest(tempDir, '2.0.0');
      const result = service.verifyDistribution(tempDir, manifest);

      expect(result.valid).toBe(true);
      expect(result.missingFiles).toHaveLength(0);
      expect(result.corruptedFiles).toHaveLength(0);
    });

    it('detects missing files when artifact is deleted', () => {
      const file1 = path.join(tempDir, 'file1.txt');
      const file2 = path.join(tempDir, 'file2.txt');
      fs.writeFileSync(file1, 'content 1');
      fs.writeFileSync(file2, 'content 2');

      const manifest = service.generateManifest(tempDir, '2.0.0');

      // Delete file2
      fs.unlinkSync(file2);

      const result = service.verifyDistribution(tempDir, manifest);
      expect(result.valid).toBe(false);
      expect(result.missingFiles).toContain('file2.txt');
      expect(result.corruptedFiles).toHaveLength(0);
    });

    it('detects tampered content with size difference', () => {
      const file = path.join(tempDir, 'app.exe');
      fs.writeFileSync(file, 'original application');

      const manifest = service.generateManifest(tempDir, '2.0.0');

      // Alter file size
      fs.writeFileSync(file, 'modified larger application content');

      const result = service.verifyDistribution(tempDir, manifest);
      expect(result.valid).toBe(false);
      expect(result.corruptedFiles).toContain('app.exe');
    });

    it('detects tampered content with identical size but altered checksum', () => {
      const file = path.join(tempDir, 'checksum-test.bin');
      fs.writeFileSync(file, Buffer.from('AAAA'));

      const manifest = service.generateManifest(tempDir, '2.0.0');

      // Alter content with same length
      fs.writeFileSync(file, Buffer.from('BBBB'));

      const result = service.verifyDistribution(tempDir, manifest);
      expect(result.valid).toBe(false);
      expect(result.corruptedFiles).toContain('checksum-test.bin');
      expect(result.details.some((d) => d.includes('Checksum mismatch'))).toBe(true);
    });
  });
});
