import {
  ComposedCapabilitySearchAdapter,
} from '../../../../../src/domain/ecosystem/infrastructure/retrieval/ComposedCapabilitySearchAdapter.js';
import {
  getSharedComposedCapabilitySearchAdapter,
  resetSharedComposedCapabilitySearchAdapterForTests,
} from '../../../../../src/domain/ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import type { DeclarativeCapabilityManifest } from '../../../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';

function manifestOf(capabilityId: string, description: string): DeclarativeCapabilityManifest {
  return { capabilityId, description };
}

describe('ComposedCapabilitySearchAdapter (Frente P production wiring)', () => {
  afterEach(() => {
    resetSharedComposedCapabilitySearchAdapterForTests();
  });

  it('exposes the union of every source corpus in one search', async () => {
    const composed = new ComposedCapabilitySearchAdapter();
    const skills = composed.forSource('skills');
    const arsenal = composed.forSource('delegated-arsenal');

    await skills.indexCapabilities([manifestOf('skill.invoice', 'quarterly invoice reconciliation')]);
    await arsenal.indexCapabilities([manifestOf('external:demo:tool.search', 'searches kube deployment logs')]);

    expect(composed.listSources()).toEqual(['skills', 'delegated-arsenal']);
    expect((await composed.search('invoice reconciliation')).map((match) => match.capabilityId)).toContain('skill.invoice');
    expect((await composed.search('kube deployment')).map((match) => match.capabilityId)).toContain('external:demo:tool.search');
  });

  it('never lets one source batch evict another source corpus', async () => {
    const composed = new ComposedCapabilitySearchAdapter();
    const sourceA = composed.forSource('source-a');
    const sourceB = composed.forSource('source-b');

    await sourceA.indexCapabilities([manifestOf('a1', 'alpha one'), manifestOf('a2', 'alpha two')]);
    await sourceB.indexCapabilities([manifestOf('b1', 'bravo one')]);
    await sourceA.indexCapabilities([manifestOf('a3', 'alpha three')]);

    expect(composed.corpusOf('source-a')).toEqual([manifestOf('a3', 'alpha three')]);
    expect(composed.corpusOf('source-b')).toEqual([manifestOf('b1', 'bravo one')]);
    const visible = new Set((await composed.search('alpha bravo three one')).map((match) => match.capabilityId));
    expect(visible.has('a3')).toBe(true);
    expect(visible.has('b1')).toBe(true);
    expect(visible.has('a1')).toBe(false);
    expect(visible.has('a2')).toBe(false);
  });

  it('works as a drop-in ICapabilitySearchPort through the default source', async () => {
    const composed = new ComposedCapabilitySearchAdapter();
    await composed.indexCapabilities([manifestOf('default.entry', 'default corpus entry')]);
    expect(composed.listSources()).toEqual(['default']);
    expect(composed.corpusOf('default').map((manifest) => manifest.capabilityId)).toEqual(['default.entry']);
  });

  it('normalizes blank source keys onto the default source', () => {
    const composed = new ComposedCapabilitySearchAdapter();
    const blank = composed.forSource('   ');
    expect(blank).toBeDefined();
    expect(composed.listSources()).toEqual([]);
  });

  it('returns empty searches before anything is indexed', async () => {
    const composed = new ComposedCapabilitySearchAdapter();
    expect(await composed.search('anything')).toEqual([]);
  });

  it('serves one process-wide shared instance, first-wins with a test seam', () => {
    const first = getSharedComposedCapabilitySearchAdapter();
    expect(getSharedComposedCapabilitySearchAdapter()).toBe(first);
    resetSharedComposedCapabilitySearchAdapterForTests();
    const second = getSharedComposedCapabilitySearchAdapter();
    expect(second).not.toBe(first);
    expect(second).toBe(getSharedComposedCapabilitySearchAdapter());
  });
});
