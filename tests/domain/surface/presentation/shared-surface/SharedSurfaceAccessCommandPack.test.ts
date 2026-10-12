import { SharedSurfaceAccessCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceAccessCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/access') {
  return {
    platform: 'telegram',
    userId: 'telegram-user',
    chatId: 'telegram:chat-1',
    isGroup: false,
    rawText,
    reply: jest.fn(async () => undefined),
    editMessage: jest.fn(async () => undefined),
  };
}

function buildManifest() {
  return {
    summary: 'Acesso local pronto e remoto em preparacao.',
    local: {
      ready: true,
      appUrl: 'http://localhost:3000/app',
      dashboardUrl: 'http://localhost:3000/dashboard',
      apiBaseUrl: 'http://localhost:3000/api',
    },
    remote: {
      ready: false,
      baseUrl: 'https://zavorth.example.dev',
      appUrl: '',
      requiresHttps: true,
    },
    auth: {
      required: true,
      source: 'ZAVORTH_WEB_TOKEN',
      authorizedHost: true,
    },
    guides: {
      local: ['Abrir app local.', 'Validar token web.'],
    },
    surfaces: [
      {
        label: 'App web',
        entry: 'http://localhost:3000/app',
        remoteEntry: 'https://zavorth.example.dev/app',
        ready: true,
      },
    ],
    commands: {
      access: '/access',
      remote: '/access remote',
      trust: '/trust',
      start: 'npm run ops:start',
      bootstrap: 'npm run ops:bootstrap -- --repair',
      manifest: 'npm run ops:access',
    },
    nextSteps: [
      {
        title: 'Validar remoto oficial',
        description: 'Confirmar URL publica.',
      },
    ],
  };
}

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceAccessCommandPack {
  return new SharedSurfaceAccessCommandPack({
    runtimeAccessManifestService: asPartial({
      buildManifest: jest.fn(async () => buildManifest()),
    }),
    runtimeBootstrapService: asPartial({
      inspectLive: jest.fn(async () => ({
        summary: 'Bootstrap quase fechado.',
        env: {
          envFilePresent: true,
          llmProvider: 'openai',
          llmCredentialReady: true,
        },
        dependencies: {
          installRequired: false,
          buildRequired: false,
        },
        supervisedRuntime: {
          accessReadiness: {
            local: { ready: true },
            remote: { ready: false },
          },
        },
        actions: [
          {
            title: 'Subir runtime supervisionado',
            command: 'npm run dev:supervised',
          },
        ],
      })),
    }),
    runtimeInstallJourneyService: asPartial({
      run: jest.fn(async () => ({
        phases: [
          {
            status: 'pending',
            title: 'Autostart no sistema',
            command: 'npm run launcher:startup:install',
          },
        ],
      })),
    }),
    runtimeOfficialRemoteAccessService: asPartial({
      inspect: jest.fn(async () => ({
        remote: {
          ready: false,
          baseUrl: 'https://zavorth.example.dev',
          appUrl: '',
        },
        recommendedPathId: 'cloudflare',
        recommendedPathReason: 'Ainda falta validar a URL publica oficial.',
        nextSteps: ['Validar tunnel oficial.'],
      })),
    }),
    sharedSurfaceConsistencyService: asPartial({
      buildManifest: jest.fn(() => ({
        summary: 'Web e Telegram estao alinhados para access, bootstrap e workflow.',
        recommended: [
          {
            surfaceCommand: '/access',
            description: 'Abrir manifesto de acesso.',
          },
        ],
      })),
    }),
    ...overrides,
  });
}

describe('SharedSurfaceAccessCommandPack', () => {
  it('surfaces official remote access and consistency details in /access', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/access');

    const handled = await pack.maybeHandle(asPartial(ctx), '/access', '');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth access manifest'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Acesso local pronto e remoto em preparacao.'));
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Web/Telegram parity: Web e Telegram estao alinhados'),
    );
  });

  it('renders local access details in /access local', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/access local');

    const handled = await pack.maybeHandle(asPartial(ctx), '/access', 'local');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth local access'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('http://localhost:3000/app'));
  });

  it('surfaces official install journey and consistency details in /bootstrap', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/bootstrap');

    const handled = await pack.maybeHandle(asPartial(ctx), '/bootstrap', '');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth operational bootstrap'));
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Official remote access: pending | Ainda falta validar a URL publica oficial.'),
    );
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Autostart no sistema: npm run launcher:startup:install'),
    );
  });

  it('ignores unrelated commands', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/platform');

    const handled = await pack.maybeHandle(asPartial(ctx), '/platform', '');

    expect(handled).toBe(false);
    expect(ctx.reply).not.toHaveBeenCalled();
  });
});
