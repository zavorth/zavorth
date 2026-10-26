import { IntegrationHubService } from '../../../../src/domain/ecosystem/application/IntegrationHubService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('IntegrationHubService', () => {
  it('includes vendor plane metadata in the catalog snapshot and selected detail', () => {
    const manifest = asPartial({
      id: 'AIGateway',
      label: 'AIGateway',
      aliases: ['ai-gateway-local'],
      summary: 'Gateway local-first.',
      description: 'Vendor local.',
      supportLevel: 'native',
      category: 'local',
      tags: ['provider'],
      modes: [],
      defaultMode: 'cli',
      capabilities: ['chat'],
      binding: {
        kind: 'provider',
        key: 'AIGateway',
        status: 'ready',
        summary: 'ok',
      },
      requirements: [],
      onboardingQuestions: [],
      installSteps: [],
      safetyNotes: [],
      goodFor: [],
    });
    const service = new IntegrationHubService({
      now: () => new Date('2026-04-07T19:00:00.000Z'),
      routerService: asPartial({
        listCatalogEntries: jest.fn(() => [
          {
            manifest,
            installed: null,
            doctor: {
              generatedAt: '2026-04-07T19:00:00.000Z',
              integrationId: 'AIGateway',
              label: 'AIGateway',
              nickname: null,
              status: 'warn',
              binding: manifest.binding,
              configured: false,
              selectedMode: null,
              enabledCapabilities: ['chat'],
              findings: [],
              nextAction: {
                label: 'Subir sidecar',
                command: 'usar fluxo assistido do Integration Hub',
                reason: 'Falta sidecar.',
              },
            },
            readiness: 'planned',
            vendor: {
              index: {
                vendorId: 'AIGateway',
                displayName: 'AIGateway',
              },
              license: {
                vendorId: 'AIGateway',
                allowCoreCopy: true,
                summary: 'Sync normal.',
              },
            },
          },
        ]),
      }),
      registryService: asPartial({
        getManifestById: jest.fn(() => manifest),
        getSuggestedTemplates: jest.fn(() => []),
        resolveRequestedIntegration: jest.fn(() => ({
          manifest,
        })),
      }),
      installerService: asPartial({
        getInstalled: jest.fn(() => null),
        getStoredSecretKeys: jest.fn(() => []),
      }),
      healthService: asPartial({
        buildDoctorSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-07T19:00:00.000Z',
          integrationId: 'AIGateway',
          label: 'AIGateway',
          nickname: null,
          status: 'warn',
          binding: manifest.binding,
          configured: false,
          selectedMode: null,
          enabledCapabilities: ['chat'],
          findings: [],
          nextAction: {
            label: 'Subir sidecar',
            command: 'usar fluxo assistido do Integration Hub',
            reason: 'Falta sidecar.',
          },
        })),
      }),
      actionService: asPartial({
        buildActionPlan: jest.fn(() => ({
          generatedAt: '2026-04-07T19:00:00.000Z',
          integrationId: 'AIGateway',
          primaryActionId: null,
          actions: [],
        })),
        buildActionMonitor: jest.fn(() => ({
          generatedAt: '2026-04-07T19:00:00.000Z',
          integrationId: 'AIGateway',
          latestAction: null,
          recentActions: [],
          logExcerpt: {
            logFile: null,
            lines: [],
          },
        })),
      }),
      providerControlPlaneService: asPartial({
        getCurrentModelForProvider: jest.fn(() => null),
        getUsageTargets: jest.fn(() => []),
      }),
      providerDoctorService: asPartial({
        inspect: jest.fn(() => ({
          activeProviderName: 'gemini',
          activeModelName: 'gemini-2.5-flash',
          preferredZavorthBridgeModel: null,
          recommendedProfile: {
            profile: {
              id: 'coding',
              label: 'Coding',
            },
            strategy: {
              providerName: 'gemini',
              modelName: 'gemini-2.5-flash',
              fallbackOrder: ['gemini'],
            },
          },
          readyProviders: [],
          pendingConfigProviders: [],
          probeProviders: [],
          profiles: [],
          recommendations: [],
          providers: [],
        })),
      }),
      mcpCapabilityControlPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-07T19:00:00.000Z',
          manifestPath: 'config/mcp-servers.json',
          summary: {
            total: 0,
            enabled: 0,
            connected: 0,
            failed: 0,
            disabled: 0,
            stopped: 0,
            toolCount: 0,
            capabilityCount: 0,
          },
          capabilities: [],
          entries: [],
          recommendations: [],
          narrative: {
            headline: 'MCP',
            operatorSummary: 'none',
          },
        })),
      }),
      vendorReleaseIndexService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-07T19:00:00.000Z',
          summary: {
            total: 1,
            updateAvailable: 1,
            live: 0,
            ready: 0,
            reviewRequired: 0,
            blockedForCoreCopy: 0,
          },
          entries: [
            {
              vendorId: 'AIGateway',
              displayName: 'AIGateway',
            },
          ],
        })),
        getEntry: jest.fn(() => ({
          vendorId: 'AIGateway',
          displayName: 'AIGateway',
        })),
      }),
      vendorLicenseGuardService: asPartial({
        getDecision: jest.fn(() => ({
          vendorId: 'AIGateway',
          allowCoreCopy: true,
          summary: 'Sync normal.',
        })),
      }),
    });

    const snapshot = service.buildCatalogSnapshot('AIGateway');

    expect(snapshot.vendors).toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          total: 1,
          updateAvailable: 1,
        }),
      }),
    );
    expect(snapshot.selected?.vendor).toEqual(
      expect.objectContaining({
        index: expect.objectContaining({
          vendorId: 'AIGateway',
        }),
        license: expect.objectContaining({
          allowCoreCopy: true,
        }),
      }),
    );
  });

  it('renders the catalog report even when the MCP snapshot comes back without summary', () => {
    const service = new IntegrationHubService({
      routerService: asPartial({
        listCatalogEntries: jest.fn(() => []),
      }),
      registryService: asPartial({
        getSuggestedTemplates: jest.fn(() => []),
      }),
      providerControlPlaneService: asPartial({
        getCurrentModelForProvider: jest.fn(() => null),
        getUsageTargets: jest.fn(() => []),
      }),
      providerDoctorService: asPartial({
        inspect: jest.fn(() => ({
          activeProviderName: 'gemini',
          activeModelName: 'gemini-2.5-flash',
          preferredZavorthBridgeModel: null,
          recommendedProfile: {
            profile: {
              id: 'coding',
              label: 'Coding',
            },
            strategy: {
              providerName: 'gemini',
              modelName: 'gemini-2.5-flash',
              fallbackOrder: ['gemini'],
            },
          },
          readyProviders: [],
          pendingConfigProviders: [],
          probeProviders: [],
          profiles: [],
          recommendations: [],
          providers: [],
        })),
      }),
      mcpCapabilityControlPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-07T19:10:00.000Z',
          manifestPath: 'config/mcp-servers.json',
          capabilities: [],
          entries: [],
          recommendations: [],
          narrative: {
            headline: 'MCP',
            operatorSummary: 'none',
          },
        })),
      }),
      vendorReleaseIndexService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-07T19:10:00.000Z',
          summary: {
            total: 0,
            updateAvailable: 0,
            live: 0,
            ready: 0,
            reviewRequired: 0,
            blockedForCoreCopy: 0,
          },
          entries: [],
        })),
      }),
    });

    const report = service.renderCatalogReport();

    expect(report).toContain('MCP connected: 0/0 | tools: 0');
  });
});
