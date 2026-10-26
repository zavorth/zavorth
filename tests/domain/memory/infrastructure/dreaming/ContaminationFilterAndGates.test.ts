import { MnemosDreamCycleService } from '../../../../../src/domain/memory/infrastructure/dreaming/MnemosDreamCycleService.js';
import type { MnemosDreamCycleInput } from '../../../../../src/contracts/memory/MnemosDreamCycleContract.js';

describe('Contamination Barrier & Promotion Gates (Phase 19 - F19.3)', () => {
  const fixedNow = new Date('2026-09-18T10:00:00.000Z');
  const service = new MnemosDreamCycleService({ now: () => fixedNow });

  it('blocks recalled memories from being re-ingested as new candidates (Contamination Barrier)', () => {
    const input: MnemosDreamCycleInput = {
      storeId: 'store-barrier',
      // The session context contained a recalled fact
      recalledMemoryKeys: ['User prefers markdown tables for comparisons.'],
      sessions: [
        {
          sessionId: 'session-contam',
          createdAt: '2026-09-18T09:00:00.000Z',
          summary: 'Session discussing markdown tables and database sharding.',
          observations: [
            {
              id: 'obs-recalled',
              kind: 'preference',
              text: 'User prefers markdown tables for comparisons.',
              evidenceRefs: ['turn-1'],
              updatedAt: '2026-09-18T09:05:00.000Z',
              confidence: 0.9,
            },
            {
              id: 'obs-brand-new',
              kind: 'project-fact',
              text: 'Database sharding migration is scheduled for October.',
              evidenceRefs: ['turn-2'],
              updatedAt: '2026-09-18T09:06:00.000Z',
              confidence: 0.85,
            },
          ],
        },
      ],
    };

    const snapshot = service.buildCycle(input);

    // Contamination barrier must have dropped obs-recalled
    expect(snapshot.candidateStore.memories).toHaveLength(1);
    expect(snapshot.candidateStore.memories[0].text).toContain('Database sharding migration');
    expect(
      snapshot.candidateStore.memories.some((m) => m.text.includes('markdown tables')),
    ).toBe(false);
  });

  it('enforces calibrated confidence threshold (minScore: 0.75 by default)', () => {
    const input: MnemosDreamCycleInput = {
      storeId: 'store-gates',
      sessions: [
        {
          sessionId: 'session-low-conf',
          createdAt: '2026-09-18T09:00:00.000Z',
          summary: 'Casual chatter.',
          observations: [
            {
              id: 'obs-low',
              kind: 'preference',
              text: 'User might like coffee.',
              evidenceRefs: ['turn-chat'],
              updatedAt: '2026-09-18T09:01:00.000Z',
              confidence: 0.65, // Below 0.75 threshold
            },
            {
              id: 'obs-high',
              kind: 'preference',
              text: 'User strictly requires dark mode UI.',
              evidenceRefs: ['turn-setting'],
              updatedAt: '2026-09-18T09:02:00.000Z',
              confidence: 0.85, // Above 0.75 threshold
            },
          ],
        },
      ],
    };

    const snapshot = service.buildCycle(input);
    expect(snapshot.candidateStore.memories).toHaveLength(1);
    expect(snapshot.candidateStore.memories[0].text).toContain('dark mode UI');
  });

  it('respects custom promotion thresholds when specified', () => {
    const input: MnemosDreamCycleInput = {
      storeId: 'store-custom-gates',
      promotionThresholds: {
        minSignals: 2, // Require at least 2 observations
        minScore: 0.8,
      },
      sessions: [
        {
          sessionId: 'session-single-signal',
          createdAt: '2026-09-18T09:00:00.000Z',
          summary: 'Single mention',
          observations: [
            {
              id: 'obs-single',
              kind: 'project-fact',
              text: 'New service deployed.',
              evidenceRefs: ['turn-single'],
              updatedAt: '2026-09-18T09:05:00.000Z',
              confidence: 0.95, // High confidence but only 1 signal
            },
          ],
        },
      ],
    };

    const snapshot = service.buildCycle(input);
    expect(snapshot.candidateStore.memories).toHaveLength(0); // Dropped because minSignals = 2
  });
});
