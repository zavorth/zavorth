import { SharedSurfaceCommandService } from '../../../src/domain/workspace/application/SharedSurfaceCommandService.js';
import { UniversalGatewayClient } from '../../../src/domain/surface/presentation/shared-surface/UniversalGatewayClient.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

// Mock gateway client for tests
const mockGatewayClient = {
  agents: {
    list: jest.fn(async () => []),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  rooms: {
    list: jest.fn(async () => []),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    send: jest.fn(),
    history: jest.fn(),
    manage: jest.fn(),
    subscribe: jest.fn(() => () => {}),
  },
  session: {
    state: jest.fn(),
    patch: jest.fn(),
    list: jest.fn(),
  },
  chat: {
    send: jest.fn(),
    history: jest.fn(),
    abort: jest.fn(),
  },
  approval: {
    list: jest.fn(),
    resolve: jest.fn(),
  },
  artifact: {
    list: jest.fn(),
    diff: jest.fn(),
  },
  memory: {
    recallPreview: jest.fn(),
    sourcesList: jest.fn(),
  },
  runtime: {
    modeGet: jest.fn(),
    modeSet: jest.fn(),
    modeEscalationGet: jest.fn(),
    modeEscalationResolve: jest.fn(),
  },
  capability: {
    list: jest.fn(),
    enable: jest.fn(),
    disable: jest.fn(),
  },
  command: {
    exec: jest.fn(),
  },
  design: {
    export: jest.fn(),
    formats: jest.fn(),
    connections: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
  },
  selfmod: {
    preview: jest.fn(),
    apply: jest.fn(),
    rollback: jest.fn(),
  },
  gateway: {
    runtime: jest.fn(),
  },
  config: {
    set: jest.fn(),
  },
  cron: {
    manage: jest.fn(),
  },
  call: jest.fn(),
  notify: jest.fn(),
  subscribe: jest.fn(() => () => {}),
  connect: jest.fn(),
  disconnect: jest.fn(),
  onConnectionChange: jest.fn(() => () => {}),
  getTransportType: () => 'mock',
  getCapabilities: () => ({ streaming: true, bidirectional: true, persistent: true, auth: 'none' }),
} as unknown as UniversalGatewayClient;

function createContext(rawText: string) {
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

function createService(overrides: Record<string, unknown> = {}) {
  const baseDeps = {
    runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
    supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
    autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
    gatewayClient: mockGatewayClient,
  };
  const deps = { ...baseDeps, ...overrides };
  return new SharedSurfaceCommandService(deps);
}

describe('SharedSurfaceCommandService command boundary', () => {
  it.each([
    'mais detalhado',
    'faz uma versao mais curta e mais tecnica',
    'Quero colocar voce no discord',
    'promova o aprendizado candidate:wf-1',
    'retome o workflow de onboarding',
  ])('leaves free text for the agent model: %s', async (rawText) => {
    const workflowController = { handleWorkflow: jest.fn() };
    const surfaceTaskDispatcher = { dispatchTaskMessage: jest.fn() };
    const service = createService({ workflowController, surfaceTaskDispatcher });

    expect(await service.maybeHandle(asPartial(createContext(rawText)))).toBe(false);
    expect(workflowController.handleWorkflow).not.toHaveBeenCalled();
    expect(surfaceTaskDispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('routes an explicit workflow command through the deterministic surface', async () => {
    const ctx = createContext('/workflow review fechar onboarding do discord');
    const workflowController = { handleWorkflow: jest.fn(async () => undefined) };
    const service = createService({ workflowController });

    expect(await service.maybeHandle(asPartial(ctx))).toBe(true);
    expect(workflowController.handleWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'telegram-user',
        chatId: 'telegram:chat-1',
        platform: 'telegram',
      }),
      'run review fechar onboarding do discord',
    );
  });

  it('does not claim empty messages', async () => {
    const service = createService();
    expect(await service.maybeHandle(asPartial(createContext('   ')))).toBe(false);
  });
});
