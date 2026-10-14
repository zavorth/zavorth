import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { MemoryTrustLedger } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';

describe('MemoryTrustLedger Persistence', () => {
  let tempDir: string;
  let persistencePath: string;

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-trust-test-'));
    persistencePath = path.join(tempDir, 'test-trust-ledger.json');
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('persists trust state and survives restart across instances', async () => {
    const fixedTime = new Date('2026-09-18T10:00:00.000Z');
    const ledger1 = new MemoryTrustLedger({
      persistencePath,
      clock: () => fixedTime,
    });

    await ledger1.recordRecall('fact:node-version', 'query-hash-1');
    await ledger1.recordGrounded('fact:node-version');
    await ledger1.recordGrounded('fact:node-version');

    const entry1 = await ledger1.getTrust('fact:node-version');
    expect(entry1.recallCount).toBe(1);
    expect(entry1.helpfulCount).toBe(2);
    expect(entry1.trustScore).toBe(0.6); // 0.50 + 0.05 + 0.05
    expect(entry1.queryHashes).toEqual(['query-hash-1']);

    // Check file on disk
    expect(fs.existsSync(persistencePath)).toBe(true);
    const diskContent = JSON.parse(await fs.promises.readFile(persistencePath, 'utf8'));
    expect(Array.isArray(diskContent)).toBe(true);
    expect(diskContent[0].memoryKey).toBe('fact:node-version');
    expect(diskContent[0].trustScore).toBe(0.6);

    // Instantiate new ledger on the same file (simulating process restart)
    const ledger2 = new MemoryTrustLedger({
      persistencePath,
      clock: () => fixedTime,
    });

    const entry2 = await ledger2.getTrust('fact:node-version');
    expect(entry2.recallCount).toBe(1);
    expect(entry2.helpfulCount).toBe(2);
    expect(entry2.trustScore).toBe(0.6);
    expect(entry2.queryHashes).toEqual(['query-hash-1']);

    // Mutate in second instance: unhelpful penalty
    await ledger2.recordUnhelpful('fact:node-version');
    const entry3 = await ledger2.getTrust('fact:node-version');
    expect(entry3.unhelpfulCount).toBe(1);
    expect(entry3.trustScore).toBe(0.5); // 0.6 - 0.10

    // Third instance sees the updated penalty
    const ledger3 = new MemoryTrustLedger({
      persistencePath,
      clock: () => fixedTime,
    });
    const entry4 = await ledger3.getTrust('fact:node-version');
    expect(entry4.trustScore).toBe(0.5);
  });

  it('handles purge by persisting deletion to disk', async () => {
    const ledger = new MemoryTrustLedger({ persistencePath });
    await ledger.recordRecall('temp-fact');
    expect(await ledger.listAll()).toHaveLength(1);

    const deleted = await ledger.purge('temp-fact');
    expect(deleted).toBe(true);

    const diskContent = JSON.parse(await fs.promises.readFile(persistencePath, 'utf8'));
    expect(diskContent).toEqual([]);

    const reloaded = new MemoryTrustLedger({ persistencePath });
    expect(await reloaded.listAll()).toHaveLength(0);
  });

  it('gracefully degrades and starts fresh if persistence file is corrupt', async () => {
    await fs.promises.writeFile(persistencePath, '{ invalid json content !!!', 'utf8');

    const ledger = new MemoryTrustLedger({ persistencePath });
    const entry = await ledger.getTrust('fallback-fact');
    expect(entry.trustScore).toBe(0.5);
    expect(entry.recallCount).toBe(0);
  });
});
