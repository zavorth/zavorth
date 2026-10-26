import { SharedSurfaceCommandService } from '../../../src/domain/workspace/application/SharedSurfaceCommandService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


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
  return new SharedSurfaceCommandService({
    runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
    supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
    autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
    ...overrides,
  });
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
