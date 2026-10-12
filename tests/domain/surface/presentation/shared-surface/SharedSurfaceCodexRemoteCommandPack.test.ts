import { SharedSurfaceCodexRemoteCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceCodexRemoteCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/codexremote') {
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

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceCodexRemoteCommandPack {
  return new SharedSurfaceCodexRemoteCommandPack({
    controlPlaneService: asPartial({
      buildSnapshot: jest.fn(async () => ({
        narrative: {
          headline: 'Codex Remote ativo.',
          operatorSummary: 'Sessao remota pronta.',
          nextAction: 'Abrir ou retomar uma sessao.',
        },
        activeProfile: { id: 'default', label: 'Default Codex' },
        summary: {
          cliReady: true,
          trackedSessions: 1,
          runningSessions: 0,
          readyRemotePaths: 1,
        },
        visibility: { mode: 'visible', pendingApprovals: 0, note: 'Tudo visivel.' },
        remotePaths: [{ id: 'telegram' }],
        sessionBroker: {
          telegramSummary: 'Codex Remote no Telegram',
          approvals: [],
          sessions: [],
          narrative: { headline: 'Broker pronto.' },
          selected: null,
        },
        profiles: {
          narrative: {
            headline: 'Perfis prontos.',
            operatorSummary: '1 perfil configurado.',
          },
          health: { status: 'healthy', operatorSummary: 'Registry ok.' },
          readiness: { status: 'healthy', operatorSummary: 'CLI ok.' },
          profiles: [],
        },
      })),
    }),
    actionService: asPartial({
      execute: jest.fn(async () => ({
        action: { note: 'Acao Codex Remote executada.' },
        permission: null,
        session: null,
      })),
    }),
    sessionPlaneService: null,
    ...overrides,
  });
}

describe('SharedSurfaceCodexRemoteCommandPack', () => {
  it('routes profile creation payloads through the action service', async () => {
    const execute = jest.fn(async () => ({
      action: { note: 'Perfil criado.' },
      permission: null,
      session: null,
    }));
    const pack = buildPack({
      actionService: asPartial({ execute }),
    });
    const ctx = buildCtx('/codexremote profile create work');

    await pack.handle(asPartial(ctx), 'profile create work -- {"label":"Work Codex","codexHome":"C:\\\\Users\\\\ermys\\\\.codex-work"}');

    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      actionId: 'create-profile',
      profileId: 'work',
      profileLabel: 'Work Codex',
      codexHome: 'C:\\Users\\ermys\\.codex-work',
      runtimeUserId: 'telegram-user',
      sourceSurface: 'telegram',
      sourceChatId: 'telegram:chat-1',
    }));
    expect(ctx.reply).toHaveBeenCalledWith('Perfil criado.');
  });

  it('starts a session from free-text prompt without requiring start --', async () => {
    const execute = jest.fn(async () => ({
      action: { note: 'Sessao iniciada.' },
      permission: null,
      session: {
        record: {
          sessionId: 'codex-free-1',
          title: 'Codex Remote',
          handoffCommand: null,
        },
        operatorSummary: 'Em execucao.',
        tail: { logLines: [] },
      },
    }));
    const pack = buildPack({
      actionService: asPartial({ execute }),
    });
    const ctx = buildCtx('/codexremote fix the flaky test');

    await pack.handle(asPartial(ctx), 'fix the flaky test');

    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      actionId: 'start-session',
      prompt: 'fix the flaky test',
    }));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Sessao iniciada.'));
  });

  it('starts a session when NaturalSlashConvention rewrites free text to start --', async () => {
    const execute = jest.fn(async () => ({
      action: { note: 'Sessao iniciada.' },
      permission: null,
      session: null,
    }));
    const pack = buildPack({
      actionService: asPartial({ execute }),
    });
    const ctx = buildCtx('/codexremote start -- fix the flaky test');

    await pack.handle(asPartial(ctx), 'start -- fix the flaky test');

    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      actionId: 'start-session',
      prompt: 'fix the flaky test',
    }));
  });

  it('renders pending approvals from the Codex Remote control plane', async () => {
    const buildSnapshot = jest.fn(async () => ({
      sessionBroker: {
        approvals: [
          {
            permissionId: 'perm-1',
            kind: 'shell',
            actionId: 'run-command',
            sessionId: 'codex-session-1',
            profileId: 'default',
            reason: 'Executar comando supervisionado.',
          },
        ],
      },
    }));
    const pack = buildPack({
      controlPlaneService: asPartial({ buildSnapshot }),
    });
    const ctx = buildCtx('/codexremote approvals');

    await pack.handle(asPartial(ctx), 'approvals');

    expect(buildSnapshot).toHaveBeenCalledWith({
      runtimeUserId: 'telegram-user',
    });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Codex Remote approvals'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('perm-1'));
  });
});
