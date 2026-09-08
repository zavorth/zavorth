import { handleZavorthEnsembleRoutes } from '../../../../../../src/domain/surface/presentation/web-app/web-app-supervision-route/zavorthEnsembleRoutes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('handleZavorthEnsembleRoutes swarm scale dynamic configuration', () => {
  it('configures a swarm scale run through the gateway surface', async () => {
    const writes: Array<{ payload: unknown; status: number }> = [];
    const configureRun = jest.fn().mockReturnValue({
      runId: 'swarm-run-1',
      status: 'paused',
      dynamicConfig: {
        revision: 2,
        sourceSurface: 'dashboard',
        executionBackend: 'modal',
        cloudSandboxEnabled: true,
        deviceNodeRouting: true,
      },
    });

    const handled = await handleZavorthEnsembleRoutes({
      req: asPartial({ method: 'POST' }),
      res: asPartial({}),
      url: new URL('http://localhost/api/web/gateway/swarm-scale/configure'),
      pathname: '/api/web/gateway/swarm-scale/configure',
      deps: asPartial({
        readJsonBody: async () => ({
          runId: 'swarm-run-1',
          sourceSurface: 'dashboard',
          actorId: 'operator',
          reason: 'Move queued workers to managed sandboxes.',
          maxConcurrency: 4,
          maxSteps: 40,
          executionBackend: 'modal',
          cloudSandbox: 'on',
          deviceRouting: 'on',
        }),
        writeJson: (_res: unknown, payload: unknown, status: number) => writes.push({ payload, status }),
      }),
      experimentalAlias: false,
      zavorthEnsembleService: null,
      sessionV2Service: null,
      swarmScalePlaneService: { configureRun },
      sessionV2Label: 'Session V2',
      zavorthEnsembleLabel: 'Zavorth Ensemble',
      isSessionV2Route: () => false,
      isSessionV2RecordingRoute: false,
      isZavorthEnsembleRoute: () => false,
      isSwarmScaleRoute: (suffix = '') => `/api/web/gateway/swarm-scale${suffix}` === '/api/web/gateway/swarm-scale/configure',
    });

    expect(handled).toBe(true);
    expect(configureRun).toHaveBeenCalledWith({
      runId: 'swarm-run-1',
      // dashboard is an alias of the canonical zavorthControl control surface
      sourceSurface: 'zavorthControl',
      actorId: 'operator',
      reason: 'Move queued workers to managed sandboxes.',
      persistState: true,
      patch: {
        maxConcurrency: 4,
        maxSteps: 40,
        executionMode: undefined,
        executionBackend: 'modal',
        cloudSandboxEnabled: true,
        deviceNodeRouting: true,
        pauseReason: undefined,
      },
    });
    expect(writes).toEqual([
      {
        status: 200,
        payload: expect.objectContaining({
          ok: true,
          surface: 'swarm-scale-plane',
          snapshot: expect.objectContaining({
            runId: 'swarm-run-1',
          }),
        }),
      },
    ]);
  });
});