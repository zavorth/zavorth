import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  detectMemoryScoringFreshInstall,
  resolveRecallScoringMode,
  resolveMemoryScoringRuntime,
} from '../../src/shared/config/recallScoringMode.js';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { MemoryTrustLedger } from '../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import { ZavorthMemoryPlaneService } from '../../src/domain/memory/application/ZavorthMemoryPlaneService.js';

describe('recallScoringMode resolver', () => {
  it('honors explicit yaml value over everything else', () => {
    expect(
      resolveRecallScoringMode({ yamlValue: 'off', envValue: '1', isFreshInstall: true }),
    ).toEqual({ mode: 'off', source: 'yaml' });
    expect(
      resolveRecallScoringMode({ yamlValue: 'live', envValue: '0', isFreshInstall: false }),
    ).toEqual({ mode: 'live', source: 'yaml' });
  });

  it('honors the deprecated env var with source labeled', () => {
    expect(resolveRecallScoringMode({ yamlValue: null, envValue: '1', isFreshInstall: false })).toEqual({
      mode: 'live',
      source: 'env-deprecated',
    });
    expect(resolveRecallScoringMode({ yamlValue: null, envValue: 'false', isFreshInstall: true })).toEqual({
      mode: 'off',
      source: 'env-deprecated',
    });
  });

  it('defaults fresh installs to live and existing installs to flag (migration guard)', () => {
    expect(resolveRecallScoringMode({ yamlValue: null, envValue: null, isFreshInstall: true })).toEqual({
      mode: 'live',
      source: 'fresh-default',
    });
    expect(resolveRecallScoringMode({ yamlValue: null, envValue: null, isFreshInstall: false })).toEqual({
      mode: 'flag',
      source: 'existing-default',
    });
  });

  it('ignores invalid yaml and env values, falling back to install default', () => {
    expect(
      resolveRecallScoringMode({
        yamlValue: 'turbo' as unknown as 'live',
        envValue: 'maybe',
        isFreshInstall: true,
      }),
    ).toEqual({ mode: 'live', source: 'fresh-default' });
  });

  it('detects fresh installs only when neither yaml nor data dir exists', () => {
    expect(detectMemoryScoringFreshInstall({ yamlExists: false, dataDirExists: false })).toBe(true);
    expect(detectMemoryScoringFreshInstall({ yamlExists: true, dataDirExists: false })).toBe(false);
    expect(detectMemoryScoringFreshInstall({ yamlExists: false, dataDirExists: true })).toBe(false);
    expect(detectMemoryScoringFreshInstall({ yamlExists: true, dataDirExists: true })).toBe(false);
  });
});

describe('zavorth.yml memory section', () => {
  it('parses memory.recallScoring and defaults the section when absent', () => {
    const parsed = ZavorthYamlSchema.parse({ memory: { recallScoring: 'off' } });
    expect(parsed.memory?.recallScoring).toBe('off');
    const fallback = ZavorthYamlSchema.parse({});
    expect(fallback.memory?.recallScoring).toBeUndefined();
  });

  it('rejects unknown recallScoring values', () => {
    expect(() =>
      ZavorthYamlSchema.parse({ memory: { recallScoring: 'turbo' } }),
    ).toThrow();
  });
});

describe('MemoryTrustLedger batch persistence', () => {
  let tempDir: string;
  let persistencePath: string;

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-ledger-batch-'));
    persistencePath = path.join(tempDir, 'ledger.json');
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('persists once for a whole batch instead of once per mutation', async () => {
    const ledger = new MemoryTrustLedger({ persistencePath });
    const writeSpy = jest.spyOn(fs.promises, 'writeFile');
    try {
      ledger.beginBatch();
      await ledger.recordRecall('fact:alpha', 'q1');
      await ledger.recordGrounded('fact:alpha');
      await ledger.recordUnhelpful('fact:beta');
      expect(writeSpy).not.toHaveBeenCalled();
      await ledger.endBatch();
      expect(writeSpy).toHaveBeenCalledTimes(1);
    } finally {
      writeSpy.mockRestore();
    }

    const alpha = await ledger.getTrust('fact:alpha');
    expect(alpha.recallCount).toBe(1);
    expect(alpha.helpfulCount).toBe(1);
    const beta = await ledger.getTrust('fact:beta');
    expect(beta.unhelpfulCount).toBe(1);

    const reloaded = new MemoryTrustLedger({ persistencePath });
    expect((await reloaded.getTrust('fact:alpha')).trustScore).toBe(alpha.trustScore);
  });

  it('persists immediately outside a batch (backward compatible)', async () => {
    const ledger = new MemoryTrustLedger({ persistencePath });
    await ledger.recordRecall('fact:solo', 'q1');
    expect(fs.existsSync(persistencePath)).toBe(true);
  });
});

describe('ZavorthMemoryPlaneService scoring mode', () => {
  it('resolves yaml off to disabled scorer with source', () => {
    const plane = new ZavorthMemoryPlaneService({
      recallScoringYamlValue: 'off',
      isFreshInstall: true,
    });
    expect(plane.isRecallScorerEnabled()).toBe(false);
    expect(plane.getRecallScoringMode()).toBe('off');
    expect(plane.getRecallScoringSource()).toBe('yaml');
  });

  it('keeps an explicit boolean override above yaml and env', () => {
    const plane = new ZavorthMemoryPlaneService({
      enableRecallScorer: true,
      recallScoringYamlValue: 'off',
      isFreshInstall: false,
    });
    expect(plane.isRecallScorerEnabled()).toBe(true);
    expect(plane.getRecallScoringSource()).toBe('runtime-override');
  });

  it('applies the migration guard without filesystem access when told', () => {
    const fresh = new ZavorthMemoryPlaneService({ isFreshInstall: true });
    expect(fresh.isRecallScorerEnabled()).toBe(true);
    expect(fresh.getRecallScoringSource()).toBe('fresh-default');
    const existing = new ZavorthMemoryPlaneService({ isFreshInstall: false });
    expect(existing.isRecallScorerEnabled()).toBe(false);
    expect(existing.getRecallScoringSource()).toBe('existing-default');
  });

  it('resolves the full runtime including yaml value passthrough', () => {
    const resolved = resolveMemoryScoringRuntime({
      yamlValue: 'flag',
      env: {},
      isFreshInstall: true,
    });
    expect(resolved).toEqual({ mode: 'flag', source: 'yaml', yamlValue: 'flag' });
  });
});
