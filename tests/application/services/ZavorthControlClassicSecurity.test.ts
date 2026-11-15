import { config } from '../../../src/shared/config/index.js';
import { ZavorthControlService } from '../../../src/application/services/ZavorthControlService.js';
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

describe('ZavorthControlService classic security', () => {
  const logRepo = createTestLogRepo();
  const originalWebAuthToken = config.zavorthWebAuthToken;

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
  });

  it('blocks classic zavorthControl endpoints when the request is not local and no token is provided', async () => {
    config.zavorthWebAuthToken = 'classic-secret';
    const service = new ZavorthControlService(logRepo, {
      operationsHealthService: asPartial({
        readSnapshot: jest.fn(async () => ({ generatedAt: '2026-04-01T12:00:00.000Z' })),
      }),
    });
    (asPartial(service)).classicAccess.isLoopbackAddress = () => false;

    await service.start();
    const result = await fetchZavorthControlJson(service.getUrl(), '/api/operations/health');
    await service.stopAsync();

    expect(result.status).toBe(403);
    expect(result.payload).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining('Classic ZavorthControl'),
      }),
    );
  });

  it('allows classic zavorthControl endpoints with a valid token even when the request is not local', async () => {
    config.zavorthWebAuthToken = 'classic-secret';
    const service = new ZavorthControlService(logRepo, {
      operationsHealthService: asPartial({
        readSnapshot: jest.fn(async () => ({ generatedAt: '2026-04-01T12:00:00.000Z' })),
      }),
    });
    (asPartial(service)).classicAccess.isLoopbackAddress = () => false;

    await service.start();
    const result = await fetchZavorthControlJson(service.getUrl(), '/api/operations/health', {
      token: 'classic-secret',
    });
    await service.stopAsync();

    expect(result.status).toBe(200);
    expect(result.payload).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(String),
      }),
    );
  });

  it.each(['/api/plugin-os/actions', '/api/skill-registry/actions'])(
    'requires a token for new control-plane mutations on %s',
    async (route) => {
      config.zavorthWebAuthToken = 'classic-secret';
      const service = new ZavorthControlService(logRepo);
      await service.start();

      const result = await fetchZavorthControlJson(service.getUrl(), route, {
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refresh', approved: true }),
        },
      });
      await service.stopAsync();

      expect(result.status).toBe(403);
      expect(result.payload).toEqual(expect.objectContaining({ ok: false }));
    },
  );
});
