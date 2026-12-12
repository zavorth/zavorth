/**
 * Cockpit parity evidence (ADR-058 Fase 3): deep-research extension.
 *
 * The cockpit extension shipped a full research engine (typed contract with
 * question, source policy, budget caps, findings with quoted evidence,
 * calculations, and a browser report pane). The canonical successor covers
 * the search path only: DeepSearchService routes `research` and
 * `deepResearch` queries with different modes/limits, consumed by the
 * research queue worker for `/research` and `/deepresearch` commands.
 *
 * These pins lock the successor routing that does exist. The row
 * deliberately stays `partial` in the parity matrix: the cockpit research
 * contract (budgeted multi-source research, calculations, report UI) has no
 * canonical counterpart yet. See the Fase 3 status in
 * docs/migration/parity-completion-plan.md.
 */
import { describe, expect, it, jest } from '@jest/globals';
import { DeepSearchService } from '../../src/domain/ecosystem/application/DeepSearchService.js';
import type { SearchQueryService } from '../../src/domain/ecosystem/application/SearchQueryService.js';
import type { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';

interface FakeSearchRequest {
  readonly query: string;
  readonly mode: string;
  readonly limit: number;
}

function makeService(searchImpl: (request: FakeSearchRequest) => Promise<unknown>) {
  const log = jest.fn<LogRepository['log']>();
  const search = jest.fn(searchImpl);
  const service = new DeepSearchService(
    { log } as unknown as LogRepository,
    { searchQueryService: { search } as unknown as SearchQueryService },
  );
  return { service, search };
}

const successfulResult = {
  ok: true,
  qualityGate: { status: 'pass', highSignalCount: 2, highSignalRequired: 2 },
  evidenceDomain: 'auto',
  items: [
    {
      title: 'Parity source',
      url: 'https://example.com/parity',
      highSignal: true,
      evidenceScore: 30,
      snippet: 'Evidence snippet.',
      extractedContent: undefined,
    },
  ],
  groundedSynthesis: null,
};

describe('deep-research parity (cockpit successor, partial)', () => {
  it('routes research and deepResearch with distinct modes and limits', async () => {
    const { service, search } = makeService(async (request) => ({
      ...successfulResult,
      mode: request.mode,
    }));

    const researched = await service.research('parity question');
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: 'parity question', mode: 'deep', limit: 6, extractPages: true }),
    );
    expect(researched).toContain('QUALITY_GATE: pass');
    expect(researched).toContain('Parity source');

    const deepResearched = await service.deepResearch('parity question');
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: 'parity question', mode: 'grounded', limit: 8, extractPages: true }),
    );
    expect(deepResearched).toContain('QUALITY_GATE: pass');
  });

  it('surfaces provider failure as an unavailable result instead of throwing', async () => {
    const { service } = makeService(async () => ({
      ok: false,
      error: { message: 'provider boom' },
    }));

    await expect(service.deepResearch('parity question')).resolves.toBe('Search unavailable: provider boom');
  });
});
