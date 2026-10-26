import { ZavorthControlService } from '../../../src/application/services/ZavorthControlService.js';
import { config } from '../../../src/shared/config/index.js';
import {
  createTestLogRepo,
  fetchZavorthControlJson,
} from '../../helpers/zavorthControlWebTestUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// Real HTTP servers boot in these suites; give them room beyond the 5s default.
jest.setTimeout(60_000);

describe('ZavorthControl session plane endpoint', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;

  beforeEach(() => {
    config.zavorthWebAuthToken = 'zavorthControl-ops-secret';
  });

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
  });
  const logRepo = createTestLogRepo();

  it('serves the official session plane through operations endpoint', async () => {
    const sessionPlaneService = {
      buildSnapshot: jest.fn(async () => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          commands: 4,
          tools: 4,
          sessions: 2,
          historyItems: 3,
          pendingPermissions: 1,
          linkedSurfaces: 2,
          sendReady: false,
          spawnReady: false,
        },
        store: {
          target: null,
          channel: null,
          sendReady: false,
          spawnReady: false,
        },
        commands: [
          {
            id: 'sessions',
            command: '/sessions',
            usage: '[sessionId|chatId]',
            description: 'List sessions.',
            readiness: 'ready',
            operatorSummary: 'ok',
          },
        ],
        tools: [],
        current: {
          sessionTools: null,
          history: null,
        },
        sessions: {
          generatedAt: '2026-04-02T12:00:00.000Z',
          runtimeUserId: '1',
          total: 2,
          entries: [],
        },
        narrative: {
          headline: 'Session plane ready.',
          operatorSummary: 'Official session snapshot.',
        },
      })),
    };
    const service = new ZavorthControlService(logRepo, {
      sessionPlaneService: asPartial(sessionPlaneService),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/sessions',
    );

    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        narrative: expect.objectContaining({
          headline: 'Session plane ready.',
          operatorSummary: 'Official session snapshot.',
        }),
        summary: expect.objectContaining({
          commands: 4,
          sessions: 2,
        }),
      }),
    );
  });
});
