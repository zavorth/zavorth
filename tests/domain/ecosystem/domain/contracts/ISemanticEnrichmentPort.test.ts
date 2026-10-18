import {
  createNoopSemanticEnrichmentPort,
  parseSemanticEnrichment,
} from '../../../../../src/domain/ecosystem/domain/contracts/ISemanticEnrichmentPort.js';

describe('ISemanticEnrichmentPort contract (P7.a.1 — enrichment at registration only)', () => {
  it('the default port enriches nothing — the query path stays untouched', async () => {
    const port = createNoopSemanticEnrichmentPort();
    const enrichment = await port.enrich({
      capabilityId: 'external:demo:tool.search',
      description: 'searches the web for current facts',
    });
    expect(enrichment.semanticTags).toEqual([]);
  });

  it('parses a valid enrichment payload', () => {
    const parsed = parseSemanticEnrichment({
      semanticTags: ['buscar na web', 'pesquisa', 'recherche web', 'web search'],
    });
    expect(parsed?.semanticTags).toEqual(['buscar na web', 'pesquisa', 'recherche web', 'web search']);
  });

  it('rejects hallucinated enrichment shapes fail-closed', () => {
    expect(parseSemanticEnrichment({ semanticTags: [] })).not.toBeNull(); // empty list is valid: "no tags"
    expect(parseSemanticEnrichment({ semanticTags: ['ok'], surprise: 1 })).toBeNull();
    expect(parseSemanticEnrichment({ semanticTags: [''] })).toBeNull();
    expect(parseSemanticEnrichment({ semanticTags: ['x'.repeat(5)] })).not.toBeNull();
    expect(parseSemanticEnrichment({ semanticTags: Array.from({ length: 65 }, (_, i) => `tag-${i}`) })).toBeNull();
    expect(parseSemanticEnrichment('text')).toBeNull();
    expect(parseSemanticEnrichment(null)).toBeNull();
    expect(parseSemanticEnrichment([{ tag: 'nested' }])).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"semanticTags":["ok"],"__proto__":{"polluted":true}}`,
    );
    expect(parseSemanticEnrichment(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
