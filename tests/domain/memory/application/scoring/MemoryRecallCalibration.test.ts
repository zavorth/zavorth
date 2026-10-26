import fs from 'node:fs';
import path from 'node:path';
import { MemoryRecallScorer } from '../../../../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { MemoryTrustLedger } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import { ZavorthMemoryPlaneService } from '../../../../../src/domain/memory/application/ZavorthMemoryPlaneService.js';
import type { MemoryCandidate } from '../../../../../src/contracts/memory/MemoryRecallScorerContract.js';

describe('Memory Recall Calibration & Feature Flag', () => {
  const calibrationConfigPath = path.join(process.cwd(), 'config', 'memory-recall-calibration.json');

  it('validates calibration matrix structure, weight rationale, and sum to 1.00', () => {
    expect(fs.existsSync(calibrationConfigPath)).toBe(true);
    const raw = fs.readFileSync(calibrationConfigPath, 'utf8');
    const calibration = JSON.parse(raw);

    expect(calibration.contractVersion).toBe('2026-09-18.memory-recall-calibration.v1');
    const rationales = calibration.documentation.weightsRationale;

    const weights = [
      rationales.relevance.weight,
      rationales.trust.weight,
      rationales.recency.weight,
      rationales.frequency.weight,
      rationales.diversity.weight,
      rationales.consolidation.weight,
    ];

    const sum = weights.reduce((acc, w) => acc + w, 0);
    expect(Math.round(sum * 100) / 100).toBe(1.0);

    expect(calibration.documentation.thresholds.minTrustThreshold).toBe(0.25);
    expect(calibration.documentation.thresholds.halfLifeDays).toBe(90);
    expect(Array.isArray(calibration.frozenCorpus)).toBe(true);
    expect(calibration.frozenCorpus.length).toBeGreaterThanOrEqual(5);
  });

  it('evaluates frozen benchmark corpus against calibrated weights', async () => {
    const raw = fs.readFileSync(calibrationConfigPath, 'utf8');
    const calibration = JSON.parse(raw);
    const fixedNow = new Date('2026-09-18T12:00:00.000Z');

    for (const scenario of calibration.frozenCorpus) {
      const ledger = new MemoryTrustLedger({ clock: () => fixedNow });
      if (scenario.ledgerMock) {
        for (let i = 0; i < scenario.ledgerMock.recallCount; i++) {
          await ledger.recordRecall(scenario.candidate.key, scenario.ledgerMock.queryHashes[0] || 'q');
        }
        for (let i = 0; i < scenario.ledgerMock.helpfulCount; i++) {
          await ledger.recordGrounded(scenario.candidate.key);
        }
        for (let i = 0; i < scenario.ledgerMock.unhelpfulCount; i++) {
          await ledger.recordUnhelpful(scenario.candidate.key);
        }
      }

      const scorer = new MemoryRecallScorer({
        clock: () => fixedNow,
        trustLedger: ledger,
      });

      const candidates: MemoryCandidate[] = [scenario.candidate];
      const results = await scorer.scoreCandidatesAsync(candidates, scenario.query, 5);

      if (scenario.expectedAccepted === false) {
        // Suppressed by minTrustThreshold
        expect(results).toHaveLength(0);
      } else {
        expect(results).toHaveLength(1);
        const result = results[0];

        if (scenario.expectedMinScore !== undefined) {
          expect(result.compositeScore).toBeGreaterThanOrEqual(scenario.expectedMinScore);
        }
        if (scenario.expectedMaxScore !== undefined) {
          expect(result.compositeScore).toBeLessThanOrEqual(scenario.expectedMaxScore);
        }
        if (scenario.expectedContradictionFlagged !== undefined) {
          expect(result.contradictionFlagged).toBe(scenario.expectedContradictionFlagged);
        }
      }
    }
  });

  it('respects enableRecallScorer feature flag in ZavorthMemoryPlaneService', async () => {
    const ledger = new MemoryTrustLedger();
    // Pre-seed trusted vs low-trust candidates
    await ledger.recordGrounded('key-trusted');
    await ledger.recordGrounded('key-trusted');
    await ledger.recordUnhelpful('key-untrusted');
    await ledger.recordUnhelpful('key-untrusted');
    await ledger.recordUnhelpful('key-untrusted'); // drops below 0.25

    const mockCandidates = [
      {
        id: 1,
        user_id: 'u1',
        key: 'key-untrusted',
        value: 'Untrusted fact with higher initial relevance',
        category: 'vector',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 2,
        user_id: 'u1',
        key: 'key-trusted',
        value: 'Trusted fact with lower initial relevance',
        category: 'vector',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    const mockMemoryService = {
      listAll: jest.fn().mockReturnValue([]),
      listRelevant: jest.fn().mockResolvedValue(mockCandidates),
    };

    // Case 1: Flag DISABLED (default) -> Baseline top-k preserved
    const planeDisabled = new ZavorthMemoryPlaneService({
      memoryService: mockMemoryService as any,
      memoryTrustLedger: ledger,
      enableRecallScorer: false,
    });
    expect(planeDisabled.isRecallScorerEnabled()).toBe(false);

    const snapshotDisabled = await planeDisabled.buildSnapshot({ userId: 'u1', query: 'verify ranking' });
    // Untrusted fact is NOT suppressed when flag is false
    expect(snapshotDisabled.memory.relevant).toHaveLength(2);
    expect(snapshotDisabled.memory.relevant[0].key).toBe('key-untrusted');

    // Case 2: Flag ENABLED -> 6-dimension scorer filters out low-trust and re-ranks
    const planeEnabled = new ZavorthMemoryPlaneService({
      memoryService: mockMemoryService as any,
      memoryTrustLedger: ledger,
      enableRecallScorer: true,
    });
    expect(planeEnabled.isRecallScorerEnabled()).toBe(true);

    const snapshotEnabled = await planeEnabled.buildSnapshot({ userId: 'u1', query: 'verify ranking' });
    // Low-trust fact is suppressed (trust < 0.25), only trusted fact survives
    expect(snapshotEnabled.memory.relevant).toHaveLength(1);
    expect(snapshotEnabled.memory.relevant[0].key).toBe('key-trusted');
  });
});
