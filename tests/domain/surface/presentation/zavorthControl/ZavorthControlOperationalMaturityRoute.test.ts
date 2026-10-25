import { ZavorthControlService } from '../../../../../src/services/ZavorthControlService.js';
import {
  createTestLogRepo,
  fetchZavorthControlJson,
} from '../../../../helpers/zavorthControlWebTestUtils.js';

// Contention budget: these suites build the full ZavorthControlService graph
// (giant fixture + import graph). They take 1-2 minutes each even solo; under
// full-group parallel workers the budget must cover starvation.
jest.setTimeout(600000);

describe('ZavorthControl operational maturity route', () => {
  jest.setTimeout(60_000);

  it('exposes the canonical maturity snapshot for ZavorthControl surfaces', async () => {
    const service = new ZavorthControlService(createTestLogRepo());

    try {
      await service.start();
      const { status, payload } = await fetchZavorthControlJson(
        service.getUrl(),
        '/api/v2/maturity/snapshot',
      );

      expect(status).toBe(200);
      expect(payload).toEqual(expect.objectContaining({
        ok: true,
        data: expect.objectContaining({
          schemaVersion: 'operational-maturity.v1',
          invariants: expect.objectContaining({
            nexusIsSurfaceOnly: true,
            echoIsEdgeLayerOnly: true,
            noParallelRuntimeClaim: true,
          }),
        }),
      }));
      expect(payload.data.capabilities).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'nexus-surface', status: 'stable' }),
        expect.objectContaining({ id: 'echo-edge-layer', status: 'stable' }),
      ]));
    } finally {
      await service.stopAsync();
    }
  }, 60_000);
});
