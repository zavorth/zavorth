import { SharedSurfaceZavorthBridgeMobileCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceZavorthBridgeMobileCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/agmobile status') {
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

function buildAccessResult(overrides: Record<string, unknown> = {}) {
  return {
    action: 'status',
    ok: true,
    state: 'ready',
    mode: 'lan',
    readyForRemoteUse: true,
    accessUrl: 'http://192.168.0.20:4747',
    publicUrl: null,
    localUrl: 'http://192.168.0.20:4747',
    requiresPassword: false,
    secret: null,
    lease: { active: false, expiresAt: null },
    verification: null,
    summary: 'ZavorthBridge remote ready for mobile via LAN.',
    recommendations: [],
    doctorSummary: null,
    guide: {
      steps: ['Conecte o celular na mesma rede e abra o link.'],
      notes: [],
    },
    ...overrides,
  };
}

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceZavorthBridgeMobileCommandPack {
  return new SharedSurfaceZavorthBridgeMobileCommandPack({
    accessService: asPartial({
      start: jest.fn(async () => buildAccessResult({ action: 'start' })),
      status: jest.fn(async () => buildAccessResult()),
      guide: jest.fn(async () => buildAccessResult({ action: 'guide' })),
      stop: jest.fn(async () => buildAccessResult({ action: 'stop', state: 'stopped' })),
      ...overrides,
    }),
  });
}

describe('SharedSurfaceZavorthBridgeMobileCommandPack', () => {
  it('routes status requests through the access service', async () => {
    const status = jest.fn(async () => buildAccessResult());
    const pack = buildPack({ status });
    const ctx = buildCtx('/agmobile status');

    await pack.handle(asPartial(ctx), 'status');

    expect(status).toHaveBeenCalledTimes(1);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('ZavorthBridge mobile'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('http://192.168.0.20:4747'));
  });

  it('renders start replies with secret and verified remote URL', async () => {
    const start = jest.fn(async () => buildAccessResult({
      action: 'start',
      ok: true,
      state: 'active',
      mode: 'public',
      accessUrl: 'https://ag.example.com',
      publicUrl: 'https://ag.example.com',
      requiresPassword: true,
      secret: 'mobile-secret',
      lease: { active: true, expiresAt: '2026-04-04T20:00:00.000Z' },
      verification: {
        ok: true,
        summary: 'URL final validada com HTTP 200 na rota principal.',
        targetUrl: 'https://ag.example.com',
        httpStatus: 200,
      },
      summary: 'Acesso movel do ZavorthBridge ativo via URL publica.',
      doctorSummary: 'Doctor concluiu com sucesso.',
    }));
    const pack = buildPack({ start });
    const ctx = buildCtx('/agmobile start');

    await pack.handle(asPartial(ctx), 'start');

    expect(start).toHaveBeenCalledWith({ requestedBy: 'telegram-user' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('https://ag.example.com'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Password: mobile-secret'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Final confirmation: yes.'));
  });
});
