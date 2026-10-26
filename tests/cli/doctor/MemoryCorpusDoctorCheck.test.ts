import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  checkMemoryCorpusHealth,
  repairMemoryCorpus,
} from '../../../src/presentation/cli/doctor/ZavorthDoctorCheckRegistry.js';

describe('MemoryCorpusDoctorCheck (Phase 19 - F19.6)', () => {
  let tempRoot: string;
  let memoryDir: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-doc-test-'));
    memoryDir = path.join(tempRoot, 'data', 'memory');
    fs.mkdirSync(memoryDir, { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Cleanup best effort
    }
  });

  it('passes on an empty or newly created memory directory', () => {
    const check = checkMemoryCorpusHealth(tempRoot);
    expect(check.id).toBe('memory-corpus-health');
    expect(check.status).toBe('pass');
    expect(check.summary).toContain('Memory corpus clean');
  });

  it('detects stale lock files and flags warning with auto-fix command', () => {
    const staleLockPath = path.join(memoryDir, 'migration.lock');
    fs.writeFileSync(staleLockPath, 'locked', 'utf8');

    // Make file older than 2 hours
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(staleLockPath, twoHoursAgo, twoHoursAgo);

    const check = checkMemoryCorpusHealth(tempRoot);
    expect(check.status).toBe('warn');
    expect(check.summary).toContain('1 stale lock(s)');
    expect(check.canAutoFix).toBe(true);
    expect(check.fixCommand).toBe('zavorth doctor memory-repair');
  });

  it('detects orphan memory records in JSON storage', () => {
    const jsonPath = path.join(memoryDir, 'memory_vectors.json');
    const records = [
      { id: '1', sessionId: 's1', summary: 'Valid memory fact' },
      { id: '2', sessionId: '', summary: 'Orphan with empty session' },
      { id: '3', sessionId: 's2', summary: '' },
    ];
    fs.writeFileSync(jsonPath, JSON.stringify(records), 'utf8');

    const check = checkMemoryCorpusHealth(tempRoot);
    expect(check.status).toBe('warn');
    expect(check.summary).toContain('2 orphan record(s)');
  });

  it('repairs stale locks and orphan records, emitting a verifiable signed receipt', () => {
    // Setup stale lock
    const staleLockPath = path.join(memoryDir, 'stale.pending');
    fs.writeFileSync(staleLockPath, 'pending', 'utf8');

    // Setup corrupt/orphan json records
    const jsonPath = path.join(memoryDir, 'memory_vectors.json');
    const records = [
      { id: '1', sessionId: 's1', summary: 'Valid memory' },
      { id: '2', sessionId: null, summary: 'Orphan' },
    ];
    fs.writeFileSync(jsonPath, JSON.stringify(records), 'utf8');

    // Execute repair
    const repairReceipt = repairMemoryCorpus(tempRoot);
    expect(repairReceipt.repaired).toBe(true);
    expect(repairReceipt.locksCleared).toBe(1);
    expect(repairReceipt.orphansPruned).toBe(1);
    expect(repairReceipt.receiptId).toMatch(/^receipt_repair_[0-9a-f]{16}$/);
    expect(repairReceipt.signature).toHaveLength(64);

    // Stale lock should be deleted
    expect(fs.existsSync(staleLockPath)).toBe(false);

    // Verify subsequent health check passes
    const postCheck = checkMemoryCorpusHealth(tempRoot);
    expect(postCheck.status).toBe('pass');
    expect(postCheck.evidence).toContain('orphans=0');
    expect(postCheck.evidence).toContain('staleLocks=0');
  });
});
