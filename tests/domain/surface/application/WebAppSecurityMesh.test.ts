import { config } from '../../../../src/shared/config/index.js';
import { DashboardService } from '../../../../src/domain/surface/application/DashboardService.js';
import {
  createTestLogRepo,
  fetchDashboardJson,
} from '../../../helpers/dashboardWebTestUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// Real HTTP servers boot in these suites; give them room beyond the 5s default.
jest.setTimeout(60_000);

describe('Web app security mesh endpoint', () => {
  const logRepo = createTestLogRepo();
  const originalWebAuthToken = config.zavorthWebAuthToken;

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
  });

  it('exposes the Runtime & Security Mesh on the protected web surface', async () => {
    config.zavorthWebAuthToken = 'checkpoint-7-token';
    const service = new DashboardService(logRepo, {
      securityMeshService: asPartial({
        buildSnapshot: jest.fn(() => ({
          posture: {
            level: 'guarded',
            label: 'Guarded',
            summary: 'Container forte pronto e microVM em preparo.',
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
          auditTrail: {
            available: true,
            ok: true,
            totalEvents: 4,
            latestEventType: 'PERMISSION_DECISION',
            latestTaskId: 'task-audit-1',
            latestTimestamp: '2026-04-03T12:00:00.000Z',
            latestChainHash: 'abcdef1234567890',
            recentChain: [
              {
                eventId: 'audit-0000004',
                eventType: 'PERMISSION_DECISION',
                taskId: 'task-audit-1',
                timestamp: '2026-04-03T12:00:00.000Z',
                chainHash: 'abcdef1234567890',
                previousChainHash: '1234567890abcdef',
              },
            ],
          },
          suggestedActions: [
            {
              id: 'microvm-smoke',
              label: 'Validar microVM',
              command: 'npm run sandbox:firecracker:smoke',
              severity: 'warn',
              reason: 'Firecracker ainda pede smoke.',
            },
          ],
          narrative: {
            headline: 'Runtime & Security Mesh',
            operatorSummary: 'Container forte pronto; microVM ainda em preparo.',
            trustBoundary: 'Alto risco continua bloqueando sem rebaixar.',
          },
        })),
      }),
      webUserId: '1',
    });

    await service.start();
    const result = await fetchDashboardJson(service.getUrl(), '/api/web/security-mesh', {
      token: 'checkpoint-7-token',
    });
    await service.stopAsync();

    expect(result.status).toBe(200);
    expect(result.payload).toEqual(
      expect.objectContaining({
        ok: true,
        securityMesh: expect.objectContaining({
          posture: expect.objectContaining({
            level: 'guarded',
          }),
          auditTrail: expect.objectContaining({
            totalEvents: 4,
            latestEventType: 'PERMISSION_DECISION',
            latestChainHash: 'abcdef1234567890',
          }),
          suggestedActions: expect.arrayContaining([
            expect.objectContaining({
              id: 'microvm-smoke',
            }),
          ]),
        }),
      }),
    );
  });
});
