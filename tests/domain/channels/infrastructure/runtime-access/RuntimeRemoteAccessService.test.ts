import { RuntimeRemoteAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RuntimeRemoteAccessService', () => {
  it('prefers the official path when the remote app is already validated', async () => {
    const service = new RuntimeRemoteAccessService({
      officialAccessService: asPartial({
        prepare: jest.fn().mockResolvedValue({
          nextSteps: [],
          manifest: {
            remote: {
              appUrl: 'https://zavorth.example.com/app',
              baseUrl: 'https://zavorth.example.com',
            },
            commands: {
              remote: 'npm run ops:remote:official',
            },
          },
          remote: {
            ready: true,
            appUrl: 'https://zavorth.example.com/app',
            appProbe: { ok: true, targetUrl: 'https://zavorth.example.com/app', statusCode: 200, error: null },
            authProbe: {
              ok: true,
              targetUrl: 'https://zavorth.example.com/api/auth/validate',
              statusCode: 200,
              error: null,
            },
          },
        }),
      }),
      localCloudflareRolloutService: asPartial({
        inspect: jest.fn().mockReturnValue({
          readyForPlanB: false,
          summary: 'pending',
          steps: [],
        }),
      }),
      oracleCloudflareRolloutService: asPartial({
        inspect: jest.fn().mockReturnValue({
          readyForRemoteRollout: false,
          summary: 'pending',
          steps: [],
        }),
      }),
      platform: 'win32',
    });

    const report = await service.inspect();

    expect(report.recommendedPathId).toBe('official');
    expect(report.summary).toContain('Official remote access ready');
    expect(report.paths.find((path) => path.id === 'official')?.status).toBe('ready');
  });

  it('recommends the Windows local + Cloudflare path when official remote is still pending', async () => {
    const service = new RuntimeRemoteAccessService({
      officialAccessService: asPartial({
        prepare: jest.fn().mockResolvedValue({
          nextSteps: ['Valide a URL publica e o token web com npm run ops:remote:official.'],
          manifest: {
            remote: {
              appUrl: 'https://zavorth.example.com/app',
              baseUrl: 'https://zavorth.example.com',
            },
            commands: {
              remote: 'npm run ops:remote:official',
            },
          },
          remote: {
            ready: false,
            appUrl: 'https://zavorth.example.com/app',
            appProbe: { ok: false, targetUrl: 'https://zavorth.example.com/app', statusCode: null, error: 'timeout' },
            authProbe: { ok: false, targetUrl: 'https://zavorth.example.com/api/auth/validate', statusCode: null, error: 'timeout' },
          },
        }),
      }),
      localCloudflareRolloutService: asPartial({
        inspect: jest.fn().mockReturnValue({
          readyForPlanB: true,
          summary: 'Plano B local com Cloudflare e Gemini/Gemma pronto para rollout.',
          steps: [
            {
              id: 'validate-runtime',
              title: 'Validar plano B',
              status: 'pending',
              detail: 'Depois de configurar Tunnel e Gateway, valide o runtime supervisionado local.',
              command: 'npm run build && npm run ops:access && npm run ops:local-cloudflare',
            },
          ],
        }),
      }),
      oracleCloudflareRolloutService: asPartial({
        inspect: jest.fn().mockReturnValue({
          readyForRemoteRollout: false,
          summary: 'Rollout Oracle ainda pendente.',
          steps: [],
        }),
      }),
      platform: 'win32',
    });

    const report = await service.inspect();

    expect(report.recommendedPathId).toBe('windows-local-cloudflare');
    expect(report.recommendedPathReason).toContain('Cloudflare');
    expect(report.nextSteps).toEqual(
        expect.arrayContaining([
        expect.stringContaining('npm run ops:remote:official'),
      ]),
    );
    expect(report.paths.find((path) => path.id === 'windows-local-cloudflare')?.status).toBe('rollout-ready');
  });
});


