import { SharedSurfaceTenantGovernanceCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceTenantGovernanceCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



function buildCtx(rawText = '/tenants') {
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

function buildTeamSnapshot() {
  return {
    narrative: {
      headline: 'Teams prontos.',
      operatorSummary: '1 team composto disponivel.',
    },
    teams: [
      {
        id: 'ops',
        label: 'Ops Team',
        summary: 'Fluxo composto operacional.',
        entryCommand: '/workflow ops',
        status: 'ready',
        runStats: { total: 2, resumable: 1 },
        surfaces: [{ label: 'Telegram', status: 'ready', summary: 'Comando exposto.' }],
        operatorSummary: 'Pronto para execucao assistida.',
      },
    ],
  };
}

function buildTenantSnapshot() {
  return {
    narrative: {
      headline: 'Governanca pronta.',
      operatorSummary: '1 tenant observado.',
      nextAction: 'Revisar canais compartilhados.',
    },
    summary: {
      total: 1,
      shared: 1,
      personal: 0,
      pendingOnboarding: 0,
      publicServers: 1,
      readyShared: 1,
    },
    tenants: [
      {
        platform: 'discord',
        governanceStatus: 'attention',
        tenantId: 'discord-public',
        scopeLabel: 'publico',
        operatorSummary: 'Tenant publico precisa revisao guiada.',
        sessionId: null,
        sourceUserId: null,
        runtimeUserId: 'telegram-user',
        recipe: { label: 'Review', summary: 'Revisar setup compartilhado.' },
        nextAction: 'Executar inspect-tenant.',
        actions: [
          {
            id: 'inspect-tenant',
            actionKind: 'guided',
            label: 'Inspecionar tenant',
            command: '/tenants discord-public',
          },
        ],
      },
    ],
  };
}

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceTenantGovernanceCommandPack {
  return new SharedSurfaceTenantGovernanceCommandPack({
    teamCatalogService: asPartial({
      buildSnapshot: jest.fn(() => buildTeamSnapshot()),
    }),
    tenantGovernanceService: asPartial({
      buildSnapshot: jest.fn(() => buildTenantSnapshot()),
    }),
    tenantGovernanceActionService: asPartial({
      execute: jest.fn(async () => ({
        action: {
          label: 'Inspecionar tenant',
          note: 'Inspecao concluida.',
          replies: [],
        },
        tenantGovernance: buildTenantSnapshot(),
      })),
    }),
    channelMeshService: asPartial({
      renderReport: jest.fn(() => 'Channel mesh report'),
    }),
    formatSecurityMeshReply: jest.fn(() => 'Security mesh report'),
    ...overrides,
  });
}

describe('SharedSurfaceTenantGovernanceCommandPack', () => {
  it('renders teams from the team catalog', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/teams');

    await pack.handleTeams(asPartial(ctx), '');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth composite teams and workflows'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Ops Team (ops)'));
  });

  it('renders tenant governance snapshots', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/tenants');

    await pack.handleTenants(asPartial(ctx), '');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth tenant governance'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('discord-public (publico)'));
  });

  it('executes guided tenant actions through the action service', async () => {
    const execute = jest.fn(async () => ({
      action: {
        label: 'Inspecionar tenant',
        note: 'Inspecao concluida.',
        replies: [],
      },
      tenantGovernance: buildTenantSnapshot(),
    }));
    const pack = buildPack({
      tenantGovernanceActionService: asPartial({ execute }),
    });
    const ctx = buildCtx('/tenants discord-public inspect-tenant');

    await pack.handleTenants(asPartial(ctx), 'discord-public inspect-tenant');

    expect(execute).toHaveBeenCalledWith({
      tenantId: 'discord-public',
      actionId: 'inspect-tenant',
      workspace: process.cwd(),
    });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Guided tenant action discord-public'));
  });
});
