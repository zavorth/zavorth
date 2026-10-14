import { describe, expect, it } from '@jest/globals';
import { MemoryBacktestHarness } from '../../../../../src/domain/memory/application/services/MemoryBacktestHarness.js';
import { MnemosDreamCycleService } from '../../../../../src/domain/memory/infrastructure/dreaming/MnemosDreamCycleService.js';
import type { BacktestCorpus } from '../../../../../src/contracts/memory/MemoryBacktestContract.js';

describe('MemoryBacktestHarness (F21.1)', () => {
  const fixedClock = () => new Date('2026-09-18T10:00:00.000Z');

  it('evaluates high-utility candidate with positive lift and signs receipt', async () => {
    const harness = new MemoryBacktestHarness({ clock: fixedClock });
    const result = await harness.runBacktest({
      key: 'user-coding-guidelines',
      value: 'Strict TypeScript guidelines: zero any type and English-first comments.',
      category: 'preference',
    });

    expect(result.promoted).toBe(true);
    expect(result.lift).toBeGreaterThanOrEqual(0.02);
    expect(result.candidateKey).toBe('user-coding-guidelines');
    expect(result.receipt).toBeDefined();
    expect(result.receipt.receiptId).toMatch(/^receipt_backtest_/);
    expect(result.receipt.signature).toHaveLength(64);
    expect(result.receipt.promoted).toBe(true);
    expect(result.receipt.timestamp).toBe('2026-09-18T10:00:00.000Z');
  });

  it('evaluates noise/irrelevant candidate with zero lift and rejects promotion', async () => {
    const harness = new MemoryBacktestHarness({ clock: fixedClock });
    const result = await harness.runBacktest({
      key: 'unrelated-fluff',
      value: 'Banana smoothie recipe with crushed almonds and blueberries.',
      category: 'noise',
    });

    expect(result.promoted).toBe(false);
    expect(result.lift).toBeLessThan(0.02);
    expect(result.receipt.promoted).toBe(false);
    expect(result.receipt.receiptId).toMatch(/^receipt_backtest_/);
  });

  it('supports runBacktestSync with identical deterministic output', () => {
    const harness = new MemoryBacktestHarness({ clock: fixedClock });
    const candidate = {
      key: 'terminal-execution-safety',
      value: 'Batch and recursive deletions (rm -rf, Remove-Item) are strictly prohibited.',
      category: 'safety',
    };

    const syncResult = harness.runBacktestSync(candidate);
    expect(syncResult.promoted).toBe(true);
    expect(syncResult.lift).toBeGreaterThan(0.02);
    expect(syncResult.receipt.signature).toHaveLength(64);
  });

  it('evaluates with custom corpus and threshold', async () => {
    const customCorpus: BacktestCorpus = {
      corpusId: 'custom-math-corpus',
      version: '1.0.0',
      description: 'Custom corpus for arithmetic validation',
      episodes: [
        {
          id: 'ep-calc',
          query: 'calculate matrix multiplication',
          expectedKeywords: ['matrix', 'multiplication', 'linear', 'algebra'],
          groundTruthContext: 'Matrix operations require linear algebra routines.',
        },
      ],
    };

    const harness = new MemoryBacktestHarness({
      customCorpus,
      minLiftThreshold: 0.1,
      clock: fixedClock,
    });

    const relevantResult = await harness.runBacktest({
      key: 'linear-algebra-rules',
      value: 'Matrix multiplication linear algebra algorithm optimization.',
    });

    expect(relevantResult.corpusId).toBe('custom-math-corpus');
    expect(relevantResult.evaluatedEpisodesCount).toBe(1);
    expect(relevantResult.promoted).toBe(true);
    expect(relevantResult.lift).toBeGreaterThanOrEqual(0.1);
  });

  it('falls back gracefully when corpus file path is invalid', () => {
    const harness = new MemoryBacktestHarness({
      corpusPath: 'non-existent/path/corpus.json',
      clock: fixedClock,
    });

    const corpus = harness.getEvaluationCorpus();
    expect(corpus.corpusId).toBe('zavorth-fallback-backtest-v1');
    expect(corpus.episodes.length).toBeGreaterThan(0);
  });

  describe('MnemosDreamCycleService Backtest Integration', () => {
    it('promotes candidate memory and records backtest receipt in dream cycle', () => {
      const harness = new MemoryBacktestHarness({ clock: fixedClock });
      const service = new MnemosDreamCycleService({
        now: fixedClock,
        backtestHarness: harness,
      });

      const snapshot = service.buildCycle({
        storeId: 'test-store',
        requireBacktestLift: true,
        sessions: [
          {
            sessionId: 'sess-1',
            createdAt: '2026-09-18T09:00:00.000Z',
            summary: 'User discussion on TypeScript rules',
            observations: [
              {
                id: 'obs-1',
                kind: 'preference',
                text: 'Strict TypeScript zero any type English-first clean-code standard.',
                evidenceRefs: ['ev-1'],
                updatedAt: '2026-09-18T09:00:00.000Z',
                confidence: 0.95,
              },
            ],
          },
        ],
      });

      expect(snapshot.candidateStore.memories.length).toBe(1);
      const memory = snapshot.candidateStore.memories[0];
      expect(memory.backtestReceipt).toBeDefined();
      expect(memory.backtestReceipt?.promoted).toBe(true);
      expect(snapshot.actions.some((a) => a.kind === 'backtest-promoted')).toBe(true);
      expect(snapshot.quarantine.length).toBe(0);
    });

    it('quarantines candidate memory with unproven-lift when requireBacktestLift is true', () => {
      const harness = new MemoryBacktestHarness({ clock: fixedClock });
      const service = new MnemosDreamCycleService({
        now: fixedClock,
        backtestHarness: harness,
      });

      const snapshot = service.buildCycle({
        storeId: 'test-store',
        requireBacktestLift: true,
        sessions: [
          {
            sessionId: 'sess-noise',
            createdAt: '2026-09-18T09:00:00.000Z',
            summary: 'Irrelevant chit-chat about snacks',
            observations: [
              {
                id: 'obs-noise',
                kind: 'preference',
                text: 'Blueberry pancakes with maple syrup recipe.',
                evidenceRefs: ['ev-snack'],
                updatedAt: '2026-09-18T09:00:00.000Z',
                confidence: 0.9,
              },
            ],
          },
        ],
      });

      expect(snapshot.candidateStore.memories.length).toBe(0);
      expect(snapshot.quarantine.length).toBe(1);
      expect(snapshot.quarantine[0].kind).toBe('unproven-lift');
      expect(snapshot.quarantine[0].approvalRequired).toBe(true);
      expect(snapshot.actions.some((a) => a.kind === 'quarantine-unproven-lift')).toBe(true);
    });
  });
});
