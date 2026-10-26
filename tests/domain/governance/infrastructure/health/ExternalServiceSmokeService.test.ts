import { config } from '../../../../../src/shared/config/index';
import { ExternalServiceSmokeService } from '../../../../../src/domain/governance/infrastructure/health/ExternalServiceSmokeService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ExternalServiceSmokeService', () => {
  const originalAIGatewayEnabled = config.AIGatewaySidecarEnabled;
  const originalZavorthBridgeEnabled = config.ZavorthTerminalSidecarEnabled;

  afterEach(() => {
    config.AIGatewaySidecarEnabled = originalAIGatewayEnabled;
    config.ZavorthTerminalSidecarEnabled = originalZavorthBridgeEnabled;
    jest.restoreAllMocks();
  });

  it('runs the AIGateway smoke probe when the runtime is supervised and the sidecar is ready', async () => {
    config.AIGatewaySidecarEnabled = true;

    const fetchImpl = jest.fn().mockResolvedValue({ status: 200 });
    const service = new ExternalServiceSmokeService({
      fetchImpl: asPartial(fetchImpl),
      sidecarStatusService: asPartial({
        readSummary: jest.fn().mockReturnValue({
          AIGateway: {
            ready: true,
            baseUrl: 'http://127.0.0.1:3210',
            message: 'ok',
          },
          ZavorthTerminal: {
            ready: false,
            baseUrl: null,
            message: 'skip',
          },
        }),
      }),
      zavorthBridgeRemoteDoctorService: asPartial({
        run: jest.fn(),
      }),
    });

    const steps = await service.run({
      targetFile: 'src/index.ts',
      supervisedRuntime: true,
      domains: ['telegram'],
    });

    expect(steps).toHaveLength(1);
    expect(steps[0]?.label).toBe('AIGateway-smoke');
    expect(steps[0]?.status).toBe('passed');
    expect(fetchImpl).toHaveBeenCalledWith('http://127.0.0.1:3210/models', { method: 'GET' });
  });

  it('fails the ZavorthBridge remote smoke when the doctor still reports the runtime as unhealthy', async () => {
    config.ZavorthTerminalSidecarEnabled = true;

    const zavorthBridgeRemoteDoctorService = {
      run: jest.fn().mockResolvedValue({
        readyAfter: false,
        summary: 'Remote is not ready yet.',
        remainingRecommendations: ['Open the remote session.'],
      }),
    };
    const service = new ExternalServiceSmokeService({
      sidecarStatusService: asPartial({
        readSummary: jest.fn(),
      }),
      zavorthBridgeRemoteDoctorService: asPartial(zavorthBridgeRemoteDoctorService),
    });

    const steps = await service.run({
      targetFile: 'src/services/zavorth-bridge-remote-runtime.ts',
      supervisedRuntime: true,
      domains: [],
    });

    expect(steps).toHaveLength(1);
    expect(steps[0]?.label).toBe('zavorth-bridge-remote-smoke');
    expect(steps[0]?.status).toBe('failed');
    expect(steps[0]?.output).toContain('pending items');
    expect(zavorthBridgeRemoteDoctorService.run).toHaveBeenCalledWith(false, false);
  });
});
