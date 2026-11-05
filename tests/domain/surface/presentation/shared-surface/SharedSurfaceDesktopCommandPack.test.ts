import { SharedSurfaceDesktopCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceDesktopCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function buildCtx(rawText = '/doctor desktop') {
  return {
    platform: 'telegram',
    userId: 'telegram-user',
    chatId: 'telegram:chat-1',
    threadId: null,
    channelId: null,
    isGroup: false,
    rawText,
    reply: jest.fn(async () => undefined),
    editMessage: jest.fn(async () => undefined),
  };
}

function buildModeSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    id: 'operator',
    label: 'Operator Mode',
    summary: 'Modo operacional completo.',
    defaultRuntimeProfile: 'ops',
    runtimeProfile: 'ops',
    profileAligned: true,
    visibleSurfaces: ['chat', 'control'],
    hiddenByDefault: ['companions'],
    escalationTargets: ['builder'],
    commands: {
      show: '/mode',
      set: '/mode <chat|assistant|builder|operator>',
      cliStatus: 'npm run mode:status',
      cliSet: 'npm run mode:set',
    },
    ...overrides,
  };
}

function buildPack(overrides: Record<string, unknown> = {}): SharedSurfaceDesktopCommandPack {
  return new SharedSurfaceDesktopCommandPack({
    desktopResourcePlaneService: asPartial({
      inspectLive: jest.fn(async () => ({ status: 'healthy' })),
      renderReport: jest.fn(() => 'Desktop Resource Plane\n\nRAM, CPU e Docker revisados.'),
    }),
    capabilityLifecycleService: asPartial({
      buildProductModeSnapshot: jest.fn(() => buildModeSnapshot()),
      setProductMode: jest.fn(() => buildModeSnapshot({ id: 'builder', label: 'Builder Mode' })),
    }),
    companionControlService: asPartial({
      buildSnapshot: jest.fn(async () => ({ companions: [{ id: 'docker-desktop' }] })),
      inspectCompanion: jest.fn(async () => ({ id: 'docker-desktop', status: 'idle' })),
      executeAction: jest.fn(async () => ({ ok: true })),
      renderSnapshot: jest.fn(() => 'Companion Control Plane\n\nDocker Desktop ativo.'),
      renderCompanion: jest.fn(() => 'Docker Desktop\n\nStatus: idle.'),
      renderActionResult: jest.fn(() => 'Companion action aplicada.'),
    }),
    workspaceOptimizerService: asPartial({
      buildLoadProfile: jest.fn(async () => ({ workspaceName: 'Zavorth' })),
      previewOptimization: jest.fn(async () => ({ mutationPlan: { id: 'plan-workspace-1' } })),
      applyOptimization: jest.fn(async () => ({ applied: true })),
      renderLoadProfile: jest.fn(() => 'Workspace Doctor: Zavorth'),
      renderPreview: jest.fn(() => 'Workspace Optimize Preview: Zavorth'),
      renderApplyResult: jest.fn(() => 'Workspace Optimize Apply: Zavorth'),
    }),
    modeEscalationService: asPartial({
      buildSnapshot: jest.fn(() => null),
      resolveRequest: jest.fn(() => ({
        summary: 'Mode escalation aprovado.',
        grant: { targetMode: 'builder', scope: 'session' },
        snapshot: { effectiveMode: { id: 'builder' } },
        request: { fallback: null },
      })),
    }),
    ...overrides,
  });
}

describe('SharedSurfaceDesktopCommandPack', () => {
  it('renders the desktop doctor report', async () => {
    const inspectLive = jest.fn(async () => ({ status: 'healthy' }));
    const renderReport = jest.fn(() => 'Desktop Resource Plane\n\nTudo pronto.');
    const pack = buildPack({
      desktopResourcePlaneService: asPartial({ inspectLive, renderReport }),
    });
    const ctx = buildCtx('/doctor desktop');

    await pack.handleDoctor(asPartial(ctx), 'desktop');

    expect(inspectLive).toHaveBeenCalledWith({ preferCachedWithinMs: 15_000 });
    expect(renderReport).toHaveBeenCalledWith({ status: 'healthy' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Desktop Resource Plane'));
  });

  it('renders and updates product mode', async () => {
    const buildProductModeSnapshot = jest.fn(() => buildModeSnapshot());
    const setProductMode = jest.fn(() => buildModeSnapshot({ id: 'builder', label: 'Builder Mode' }));
    const pack = buildPack({
      capabilityLifecycleService: asPartial({ buildProductModeSnapshot, setProductMode }),
    });
    const showCtx = buildCtx('/mode');
    const setCtx = buildCtx('/mode builder');

    await pack.handleProductMode(asPartial(showCtx), '');
    await pack.handleProductMode(asPartial(setCtx), 'builder');

    expect(buildProductModeSnapshot).toHaveBeenCalledTimes(1);
    expect(showCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Operator Mode'));
    expect(setProductMode).toHaveBeenCalledWith('builder', 'telegram-user');
    expect(setCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Builder Mode'));
  });

  it('renders workspace doctor and optimization preview', async () => {
    const buildLoadProfile = jest.fn(async () => ({ workspaceName: 'Zavorth' }));
    const previewOptimization = jest.fn(async () => ({ mutationPlan: { id: 'plan-workspace-1' } }));
    const pack = buildPack({
      workspaceOptimizerService: asPartial({
        buildLoadProfile,
        previewOptimization,
        applyOptimization: jest.fn(),
        renderLoadProfile: jest.fn(() => 'Workspace Doctor: Zavorth'),
        renderPreview: jest.fn(() => 'Workspace Optimize Preview: Zavorth'),
        renderApplyResult: jest.fn(),
      }),
    });
    const doctorCtx = buildCtx('/workspace doctor');
    const optimizeCtx = buildCtx('/workspace optimize zavorthBridge');

    await pack.handleWorkspace(asPartial(doctorCtx), 'doctor');
    await pack.handleWorkspace(asPartial(optimizeCtx), 'optimize zavorthBridge --workspace C:/workspace/demo');

    expect(buildLoadProfile).toHaveBeenCalledWith({ workspaceHint: null });
    expect(previewOptimization).toHaveBeenCalledWith(expect.objectContaining({
      presetId: 'zavorthBridge',
      workspaceHint: 'C:/workspace/demo',
      requestedBy: 'telegram-user',
      sourceSurface: 'telegram',
    }));
    expect(doctorCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Doctor'));
    expect(optimizeCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Optimize Preview'));
  });

  it('treats bare preset free text as optimize preview', async () => {
    const previewOptimization = jest.fn(async () => ({ mutationPlan: { id: 'plan-workspace-2' } }));
    const pack = buildPack({
      workspaceOptimizerService: asPartial({
        buildLoadProfile: jest.fn(),
        previewOptimization,
        applyOptimization: jest.fn(),
        renderLoadProfile: jest.fn(),
        renderPreview: jest.fn(() => 'Workspace Optimize Preview: bare preset'),
        renderApplyResult: jest.fn(),
      }),
    });
    const ctx = buildCtx('/workspace zavorthBridge');

    await pack.handleWorkspace(asPartial(ctx), 'zavorthBridge');

    expect(previewOptimization).toHaveBeenCalledWith(expect.objectContaining({
      presetId: 'zavorthBridge',
    }));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Optimize Preview'));
  });

  it('accepts free-text preset name without optimize verb', async () => {
    const previewOptimization = jest.fn(async () => ({ mutationPlan: { id: 'plan-workspace-1' } }));
    const pack = buildPack({
      workspaceOptimizerService: asPartial({
        buildLoadProfile: jest.fn(),
        previewOptimization,
        applyOptimization: jest.fn(),
        renderLoadProfile: jest.fn(),
        renderPreview: jest.fn(() => 'Workspace Optimize Preview: free preset'),
        renderApplyResult: jest.fn(),
      }),
    });
    const ctx = buildCtx('/workspace zavorthBridge');

    await pack.handleWorkspace(asPartial(ctx), 'zavorthBridge');

    expect(previewOptimization).toHaveBeenCalledWith(expect.objectContaining({
      presetId: 'zavorthBridge',
      requestedBy: 'telegram-user',
    }));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Optimize Preview'));
    expect(ctx.reply).not.toHaveBeenCalledWith(expect.stringMatching(/^Uso:/));
  });

  it('accepts free-text workspace path as doctor hint', async () => {
    const buildLoadProfile = jest.fn(async () => ({ workspaceName: 'demo' }));
    const pack = buildPack({
      workspaceOptimizerService: asPartial({
        buildLoadProfile,
        previewOptimization: jest.fn(),
        applyOptimization: jest.fn(),
        renderLoadProfile: jest.fn(() => 'Workspace Doctor: demo'),
        renderPreview: jest.fn(),
        renderApplyResult: jest.fn(),
      }),
    });
    const ctx = buildCtx('/workspace C:/workspace/demo');

    await pack.handleWorkspace(asPartial(ctx), 'C:/workspace/demo');

    expect(buildLoadProfile).toHaveBeenCalledWith({ workspaceHint: 'C:/workspace/demo' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Doctor: demo'));
  });

  it('renders companion list and inspection', async () => {
    const buildSnapshot = jest.fn(async () => ({ companions: [{ id: 'docker-desktop' }] }));
    const inspectCompanion = jest.fn(async () => ({ id: 'docker-desktop', status: 'idle' }));
    const pack = buildPack({
      companionControlService: asPartial({
        buildSnapshot,
        inspectCompanion,
        executeAction: jest.fn(),
        renderSnapshot: jest.fn(() => 'Companion Control Plane\n\nDocker Desktop ativo.'),
        renderCompanion: jest.fn(() => 'Docker Desktop\n\nStatus: idle.'),
        renderActionResult: jest.fn(),
      }),
    });
    const listCtx = buildCtx('/companion list');
    const inspectCtx = buildCtx('/companion inspect docker-desktop');

    await pack.handleCompanion(asPartial(listCtx), 'list');
    await pack.handleCompanion(asPartial(inspectCtx), 'inspect docker-desktop');

    expect(buildSnapshot).toHaveBeenCalledWith({ preferCachedWithinMs: 15_000 });
    expect(inspectCompanion).toHaveBeenCalledWith('docker-desktop', { preferCachedWithinMs: 15_000 });
    expect(listCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Companion Control Plane'));
    expect(inspectCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Docker Desktop'));
  });

  it('renders workspace project catalog for /project list', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/project list');

    await pack.handleProject(asPartial(ctx), 'list');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Projects Catalog'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('zavorth'));
  });

  it('binds session to a specific project with /project <name>', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/project zavorth');

    await pack.handleProject(asPartial(ctx), 'zavorth');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Session Bound to Project'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('zavorth'));
  });

  it('unpins session to personal profile with /project personal', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/project personal');

    await pack.handleProject(asPartial(ctx), 'personal');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('unpinned from project workspace'));
  });

  it('inspects session anchor scope with /project info', async () => {
    const pack = buildPack();
    const ctx = buildCtx('/project info');

    await pack.handleProject(asPartial(ctx), 'info');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Active Session Workspace & Memory Scope'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('telegram'));
  });
});
