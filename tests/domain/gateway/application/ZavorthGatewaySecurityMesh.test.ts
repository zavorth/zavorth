import { ZavorthGatewayService } from '../../../../src/domain/gateway/application/ZavorthGatewayService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthGatewayService security mesh slice', () => {
  it('includes the Runtime & Security Mesh in the gateway snapshot', async () => {
    const service = new ZavorthGatewayService({
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'guarded',
            label: 'Guarded',
            summary: 'Container forte pronto; microVM em preparo.',
          },
          summary: {
            totalModes: 5,
            coreReady: 2,
            extensionsReady: 0,
            gvisorActive: true,
            firecrackerReady: false,
            neverDowngrade: true,
          },
          policies: {
            lowRiskToLocalJail: true,
            mediumRiskToContainer: true,
            highRiskToMicrovm: true,
            neverDowngrade: true,
            containerHardening: true,
            gvisorActive: true,
            firecrackerReady: false,
            nodeHostAvailable: false,
            remoteSidecarAvailable: false,
          },
          modes: {
            core: [],
            extensions: [],
          },
          suggestedActions: [],
          narrative: {
            headline: 'Runtime & Security Mesh',
            operatorSummary: 'Container forte pronto; microVM em preparo.',
            trustBoundary: 'Alto risco nao rebaixa.',
          },
        })),
      }),
      runtimeModesService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { ready: 2 },
        })),
      }),
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          integrations: { ready: 0 },
        })),
      }),
      toolSurfaceService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { families: 1 },
        })),
      }),
      hookPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { supportedEvents: 1 },
        })),
      }),
      teamCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0, active: 0, resumable: 0, completedRecently: 0, executors: [] },
          teams: [],
          narrative: { headline: 'Sem teams.', operatorSummary: 'idle' },
        })),
      }),
      nodeMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0, paired: 0, pending: 0, online: 0, offline: 0, invokable: 0, capabilities: 0 },
          entries: [],
          selected: null,
          capabilityCatalog: [],
          suggestedActions: [],
          narrative: { headline: 'Sem nodes.', operatorSummary: 'Nada pareado.' },
        })),
      }),
      pluginRegistryService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 0 },
        })),
      }),
      platformCapabilityService: asPartial({
        getCapabilities: jest.fn(() => []),
        getSummary: jest.fn(),
      }),
    });

    const snapshot = await service.buildSnapshot();

    expect(snapshot.securityMesh).toEqual(
      expect.objectContaining({
        posture: expect.objectContaining({
          level: 'guarded',
        }),
      }),
    );
    expect(snapshot.summary.securityPosture).toBe('guarded');
  });
});
