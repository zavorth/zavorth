import { ZavorthControlOperationsOverviewReaderBridgeService } from '../../../../../src/domain/surface/presentation/zavorthControl/ZavorthControlOperationsOverviewReaderBridgeService.js';

// Contention budget: these suites build the full ZavorthControlService graph
// (giant fixture + import graph). They take 1-2 minutes each even solo; under
// full-group parallel workers the budget must cover starvation.
jest.setTimeout(600000);

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthControlOperationsOverviewReaderBridgeService', () => {
  it('delegates all canonical overview reads through the shared snapshot service', async () => {
    const deps = asPartial({
      workspaceRoot: 'C:/workspace',
      continuityUserId: '1',
    });
    const getDeps = jest.fn(() => deps);
    const snapshots = asPartial({
      readOperationalOverviewSnapshot: jest.fn().mockResolvedValue({ summary: { posture: 'healthy' } }),
      readTrustOverviewSnapshot: jest.fn().mockResolvedValue({ summary: { posture: 'attention' } }),
      readProductOverviewSnapshot: jest.fn().mockResolvedValue({ summary: { posture: 'critical' } }),
    });

    const bridge = new ZavorthControlOperationsOverviewReaderBridgeService(getDeps, snapshots);
    const readers = bridge.buildReaders();

    await expect(bridge.readOperationalOverviewSnapshot()).resolves.toEqual({ summary: { posture: 'healthy' } });
    await expect(readers.readTrustOverviewSnapshot?.()).resolves.toEqual({ summary: { posture: 'attention' } });
    await expect(readers.readProductOverviewSnapshot?.()).resolves.toEqual({ summary: { posture: 'critical' } });

    expect(getDeps).toHaveBeenCalledTimes(3);
    expect(snapshots.readOperationalOverviewSnapshot).toHaveBeenCalledWith(deps);
    expect(snapshots.readTrustOverviewSnapshot).toHaveBeenCalledWith(deps);
    expect(snapshots.readProductOverviewSnapshot).toHaveBeenCalledWith(deps);
  });
});
