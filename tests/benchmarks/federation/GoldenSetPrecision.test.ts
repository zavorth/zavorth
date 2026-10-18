import { ComposedCapabilitySearchAdapter } from '../../../src/domain/ecosystem/infrastructure/retrieval/ComposedCapabilitySearchAdapter.js';
import { goldenCorpus } from './syntheticCapabilities.js';

/**
 * P6 — golden set: the precision@k regression anchor for the whole hybrid
 * retrieval stack. Classic specialist tasks must return the RIGHT
 * capability in the first position, across the union of internal skills
 * and delegated external agents. The adapter is fully deterministic, so
 * the anchor is exact: any ranking change that demotes a golden needle
 * fails this gate.
 */
describe('Federation golden set (P6: precision@k for classic specialist tasks)', () => {
  it('returns the correct specialist first for every golden task', async () => {
    const composed = new ComposedCapabilitySearchAdapter();
    const { manifests, queries } = goldenCorpus();

    const internal = manifests.filter((manifest) => manifest.capabilityId.startsWith('skill.'));
    const external = manifests.filter((manifest) => !manifest.capabilityId.startsWith('skill.'));
    await composed.forSource('skills').indexCapabilities(internal);
    await composed.forSource('delegated-arsenal').indexCapabilities(external);

    let top1 = 0;
    let top3 = 0;
    for (const { query, expectedTop } of queries) {
      const matches = await composed.search(query, { limit: 5 });
      const ids = matches.map((match) => match.capabilityId);
      if (ids[0] === expectedTop) {
        top1 += 1;
      }
      if (ids.slice(0, 3).includes(expectedTop)) {
        top3 += 1;
      }
      console.info(`[P6-golden] "${query}" -> top3=[${ids.slice(0, 3).join(', ')}] expected=${expectedTop}`);
    }

    console.info(`[P6-golden] precision@1=${top1}/${queries.length} precision@3=${top3}/${queries.length}`);
    expect(top1).toBe(queries.length);
    expect(top3).toBe(queries.length);
  });
});
