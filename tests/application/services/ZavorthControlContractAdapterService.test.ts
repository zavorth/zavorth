import { ZavorthControlContractAdapterService } from '../../../src/application/services/ZavorthControlContractAdapterService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthControlContractAdapterService', () => {
  it('builds the ZavorthControl projection from canonical API v1 contracts', async () => {
    const publicApi = {
      readRuntimeStatus: jest.fn(() => ({
        schemaVersion: 1,
        surface: 'runtime-api-v1',
        status: 'ready',
      })),
      readRuntimeHealth: jest.fn(() => ({
        schemaVersion: 1,
        surface: 'runtime-health-v1',
        healthy: true,
      })),
      readProviders: jest.fn(() => ({
        schemaVersion: 1,
        surface: 'provider-mesh-v1',
        providers: [],
      })),
      readChannels: jest.fn(() => ({
        schemaVersion: 1,
        surface: 'channel-mesh-v1',
        entries: [],
      })),
      readApprovals: jest.fn(async () => ({
        schemaVersion: 1,
        surface: 'approvals-v1',
        data: [],
      })),
      readReceipts: jest.fn(() => ({
        surface: 'visual-receipt-ux',
        apiSurface: 'receipts-v1',
      })),
      readMissions: jest.fn(() => ({
        schemaVersion: 1,
        surface: 'missions-v1',
        data: [],
      })),
    };
    const service = new ZavorthControlContractAdapterService(asPartial(publicApi));

    const snapshot = await service.buildSnapshot({
      includeAdvanced: true,
      providerId: 'openai',
      approvalStatus: 'pending',
      missionRequest: 'Review this repo.',
    });

    expect(publicApi.readProviders).toHaveBeenCalledWith({
      includeAdvanced: true,
      selectedTarget: 'openai',
    });
    expect(publicApi.readApprovals).toHaveBeenCalledWith({
      status: 'pending',
      limit: 20,
    });
    expect(snapshot).toEqual(expect.objectContaining({
      surface: 'zavorthControl-contract-adapter',
      source: expect.objectContaining({
        authority: 'runtime-api-v1',
        zavorthControlExecutionAuthority: false,
      }),
      consistency: expect.objectContaining({
        providersFromCanonicalApi: true,
        channelsFromCanonicalApi: true,
        approvalsFromCanonicalApi: true,
        receiptsFromCanonicalApi: true,
        missionsFromCanonicalApi: true,
      }),
      safety: expect.objectContaining({
        projectionOnly: true,
        rawSecretsSerialized: false,
        policyBrokerRequiredForActions: true,
      }),
    }));
    expect(snapshot.providers.surface).toBe('provider-mesh-v1');
    expect(snapshot.channels.surface).toBe('channel-mesh-v1');
    expect(snapshot.approvals.surface).toBe('approvals-v1');
    expect(snapshot.missions.surface).toBe('missions-v1');
  });
});
