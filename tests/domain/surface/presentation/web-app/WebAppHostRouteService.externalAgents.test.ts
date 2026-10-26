import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebAppHostRouteService } from '../../../../../src/domain/surface/presentation/web-app/WebAppHostRouteService.js';
import { ZavorthExternalAgentGatewayService } from '../../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('WebAppHostRouteService Zavorth runtime adapter dashboard routes', () => {
  const now = () => new Date('2026-05-31T15:00:00.000Z');
  let root: string;
  let gateways: ZavorthExternalAgentGatewayService[];

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-web-external-agents-'));
    gateways = [];
    // This suite pins the legacy synchronous invoke path (mocked spawnSync).
    // The default-ON async invocation engine has its own suites
    // (CliAsyncInvocationService, ExternalAgentProgressProjector).
    process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = '0';
  });

  afterEach(async () => {
    delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    for (const gateway of gateways) {
      gateway.close();
    }
    // Windows file locks can linger briefly after sqlite handles close;
    // retry cleanup instead of failing the suite on EPERM/EBUSY.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        fs.rmSync(root, { recursive: true, force: true });
        return;
      } catch (error: unknown) {
        const code = (error as { code?: unknown })?.code;
        if ((code === 'EPERM' || code === 'EBUSY') && attempt < 9) {
          await new Promise((resolve) => { setTimeout(resolve, 100); });
          continue;
        }
        throw error;
      }
    }
  });

  it('exposes registry, registration and invocation through governed host routes', async () => {
    const service = new WebAppHostRouteService();
    const gateway = new ZavorthExternalAgentGatewayService({
      now,
      projectRoot: root,
      registryFile: path.join(root, 'profiles.json'),
      spawnSync: asPartial(jest.fn().mockReturnValue({
        status: 0,
        stdout: 'external-route-ok',
        stderr: '',
        signal: null,
      })),
    });
    gateways.push(gateway);
    (asPartial(service)).externalAgentGateway = gateway;
    const responses: Array<{ status: number; payload: unknown }> = [];
    const deps = asPartial({
      runtime: { webUserId: 'route-test' },
      readJsonBody: jest.fn(),
      writeJson: jest.fn((_res: unknown, payload: unknown, status: number) => {
        responses.push({ status, payload });
      }),
    });

    await service.handleRequest(
      asPartial({ method: 'GET' }),
      asPartial({}),
      new URL('http://zavorth.local/api/web/zavorth-runtime-adapters'),
      '/api/web/zavorth-runtime-adapters',
      deps,
    );

    deps.readJsonBody.mockResolvedValueOnce({
      id: 'route-cli',
      label: 'Route CLI',
      adapter: 'cli',
      command: process.execPath,
      args: ['-e', 'console.log("should-not-run-on-registration")'],
      enableLive: true,
      approveRegistration: true,
    });
    await service.handleRequest(
      asPartial({ method: 'POST' }),
      asPartial({}),
      new URL('http://zavorth.local/api/web/zavorth-runtime-adapters/register'),
      '/api/web/zavorth-runtime-adapters/register',
      deps,
    );

    deps.readJsonBody.mockResolvedValueOnce({
      profileId: 'route-cli',
      prompt: 'route prompt',
    });
    await service.handleRequest(
      asPartial({ method: 'POST' }),
      asPartial({}),
      new URL('http://zavorth.local/api/web/zavorth-runtime-adapters/invoke'),
      '/api/web/zavorth-runtime-adapters/invoke',
      deps,
    );

    deps.readJsonBody.mockResolvedValueOnce({
      profileId: 'route-cli',
      prompt: 'route prompt',
      approveExternalExecution: true,
    });
    await service.handleRequest(
      asPartial({ method: 'POST' }),
      asPartial({}),
      new URL('http://zavorth.local/api/web/zavorth-runtime-adapters/invoke'),
      '/api/web/zavorth-runtime-adapters/invoke',
      deps,
    );

    expect(responses[0]).toEqual(expect.objectContaining({
      status: 200,
      payload: expect.objectContaining({
        ok: true,
        snapshot: expect.objectContaining({
          surface: 'external-agent-zavorthControl',
          summary: expect.objectContaining({ profiles: 0 }),
        }),
      }),
    }));
    expect(responses[1]).toEqual(expect.objectContaining({
      status: 200,
      payload: expect.objectContaining({
        ok: true,
        receipt: expect.objectContaining({ status: 'registered' }),
        snapshot: expect.objectContaining({
          summary: expect.objectContaining({ profiles: 1, liveEnabled: 1 }),
        }),
      }),
    }));
    expect(responses[2]).toEqual(expect.objectContaining({
      status: 202,
      payload: expect.objectContaining({
        ok: true,
        receipt: expect.objectContaining({
          status: 'approval-required',
          execution: expect.objectContaining({ adapterInvoked: false }),
        }),
      }),
    }));
    expect(responses[3]).toEqual(expect.objectContaining({
      status: 200,
      payload: expect.objectContaining({
        ok: true,
        receipt: expect.objectContaining({
          status: 'completed',
          execution: expect.objectContaining({
            adapterInvoked: true,
            liveExecutionPerformed: true,
          }),
        }),
        snapshot: expect.objectContaining({
          latestReceipt: expect.objectContaining({ status: 'completed' }),
        }),
      }),
    }));
  });
});
