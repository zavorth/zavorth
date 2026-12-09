import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EgressNetPolicyGuard } from '../../../src/domain/security/EgressNetPolicyGuard.js';
import { PluginScopedBlobStore } from '../../../src/domain/ecosystem/application/PluginScopedBlobStore.js';
import { BackupService } from '../../../src/domain/workspace/BackupService.js';
import { ExtensionCodeSafetyAuditor } from '../../../src/domain/security/application/ExtensionCodeSafetyAuditor.js';

describe('Wave 5B — Security & Infrastructure (URL Redaction, Plugin Blob Store, Verified Snapshots, Safety Auditor)', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wave5b-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('redacts embedded credentials, sensitive query parameters, and parameterized fragments from URLs', () => {
    const raw =
      'https://alice:supersecret@api.example.com/v1/stream?api_key=sk-123&mode=fast&access_token=tok-999#jwt=abc';
    const redacted = EgressNetPolicyGuard.redactSensitiveUrl(raw);

    expect(redacted).not.toContain('alice');
    expect(redacted).not.toContain('supersecret');
    expect(redacted).not.toContain('sk-123');
    expect(redacted).not.toContain('tok-999');
    expect(redacted).not.toContain('jwt=abc');
    expect(redacted).toContain('mode=fast');
    expect(redacted).toContain('api_key=%5BREDACTED%5D');
  });

  test('stores, verifies SHA-256 integrity, enforces quotas, and blocks path traversal in PluginScopedBlobStore', () => {
    const store = new PluginScopedBlobStore({
      rootDir: path.join(tempRoot, 'plugin-blobs'),
      maxBytesPerPlugin: 2048,
      maxEntriesPerPlugin: 2,
    });

    const meta = store.putBlob('weather-plugin', 'forecast.json', JSON.stringify({ temp: 24 }), 'application/json');
    expect(meta.sha256).toHaveLength(64);

    const loaded = store.getBlob('weather-plugin', 'forecast.json');
    expect(loaded?.data.toString('utf8')).toBe('{"temp":24}');

    expect(() => store.putBlob('../escape', 'bad', 'data')).toThrow(/traversal/i);
    expect(() => store.putBlob('weather-plugin', 'too-large', Buffer.alloc(4096))).toThrow(/quota/i);

    expect(store.deleteBlob('weather-plugin', 'forecast.json')).toBe(true);
    expect(store.getBlob('weather-plugin', 'forecast.json')).toBeNull();
  });

  test('creates SHA-256 verified snapshots, detects tampering, and prunes stale snapshots', () => {
    const sourceDir = path.join(tempRoot, 'workspace-src');
    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(sourceDir, 'config.json'), '{"version":1}', 'utf8');

    const service = new BackupService({ storageDir: path.join(tempRoot, 'backups') });
    const snap1 = service.createVerifiedSnapshot('snap-1', sourceDir, { maxSnapshots: 2 });
    const snap2 = service.createVerifiedSnapshot('snap-2', sourceDir, { maxSnapshots: 2 });
    const snap3 = service.createVerifiedSnapshot('snap-3', sourceDir, { maxSnapshots: 2 });

    expect(snap3.prunedIds).toContain(snap1.entry.id);
    expect(service.verifySnapshotIntegrity(snap2.entry.id).valid).toBe(true);

    // Tamper with a file inside snap3 and verify integrity fails.
    fs.writeFileSync(path.join(snap3.entry.path, 'config.json'), '{"version":999}', 'utf8');
    const tamperedReport = service.verifySnapshotIntegrity(snap3.entry.id);
    expect(tamperedReport.valid).toBe(false);
    expect(tamperedReport.corruptedFiles).toContain('config.json');
  });

  test('ExtensionCodeSafetyAuditor blocks undeclared process spawn / eval and allows declared capabilities', () => {
    const extDir = path.join(tempRoot, 'sample-ext');
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(
      path.join(extDir, 'index.ts'),
      `import { spawn } from 'node:child_process';\nexport const run = () => spawn('echo', ['hi']);\n`,
      'utf8',
    );

    const auditor = new ExtensionCodeSafetyAuditor();
    const blocked = auditor.auditDirectory(extDir, []);
    expect(blocked.verdict).toBe('block');
    expect(blocked.findings.some((f) => f.code === 'undeclared-process-spawn')).toBe(true);

    const allowed = auditor.auditDirectory(extDir, ['process:spawn']);
    expect(allowed.verdict).toBe('allow');
    expect(allowed.findings).toHaveLength(0);
  });
});
