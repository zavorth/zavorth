import { composeSurfaceDecisionSpine } from '../../../../../../src/domain/governance/application/services/SurfaceDecisionSpineComposer.js';
import { SurfaceDecisionSpine } from '../../../../../../src/domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';
import { ServiceRegistry } from '../../../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../../src/bootstrap/ServiceTokens.js';
import { TelegramPermissionController } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramPermissionController.js';
import type { AgentPermissionService } from '../../../../../../src/domain/governance/infrastructure/permissions/AgentPermissionService.js';

type AnyAsService = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsService;

type ControllerDepsInput = ConstructorParameters<typeof TelegramPermissionController>;

function buildControllerDeps(): ControllerDepsInput[0] {
  return asService({
    permissionService: {
      grantPolicy: jest.fn().mockResolvedValue(null),
      approveRequest: jest.fn().mockResolvedValue(null),
      rejectRequest: jest.fn().mockResolvedValue(null),
    },
    taskManager: {
      getRecentTasks: () => [],
    },
    persistTask: jest.fn(),
    getZavorthBridgeController: () => null,
    resumeTaskExecution: jest.fn(),
    resumeWorkflowExecution: jest.fn().mockResolvedValue(false),
    workflowRunService: {},
    hostIdentityService: { getStatus: () => ({ authorized: true }) },
    telemetryRuntime: null,
    auditLogger: {
      logPermissionDecision: jest.fn(),
      logApprovalDecision: jest.fn(),
    },
  });
}

describe('SurfaceDecisionSpineComposer', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('composes a shared spine with neutral coordinator and scope memory defaults', () => {
    const spine = composeSurfaceDecisionSpine({
      accessGate: async () => ({ allowed: true }),
    });

    expect(spine).toBeInstanceOf(SurfaceDecisionSpine);
    const probed = spine as unknown as { scopeMemory: unknown; coordinator: unknown };
    expect(probed.scopeMemory).toBeTruthy();
    expect(probed.coordinator).toBeTruthy();
  });

  it('honors an injected scope memory and advisor instead of building defaults', () => {
    const scopeMemory = asService<AgentPermissionService>({ marker: 'scope-memory' });
    const smartAdvisor = { advise: jest.fn() };

    const spine = composeSurfaceDecisionSpine({
      accessGate: async () => ({ allowed: true }),
      scopeMemory,
      smartAdvisor,
    });

    const probed = spine as unknown as { scopeMemory: unknown; smartAdvisor: unknown };
    expect(probed.scopeMemory).toBe(scopeMemory);
    expect(probed.smartAdvisor).toBe(smartAdvisor);
  });

  it('lets the first controller register its spine for the neutral composition', () => {
    const first = new TelegramPermissionController(buildControllerDeps());
    const second = new TelegramPermissionController(buildControllerDeps());

    const registered = ServiceRegistry.get(ServiceTokens.OperatorSurfaceDecisionSpine);

    expect(registered).toBeInstanceOf(SurfaceDecisionSpine);
    expect(first.getDecisionSpine()).toBe(registered);
    expect(second.getDecisionSpine()).not.toBe(registered);
  });

  it('keeps an injected spine outside the container registration path', () => {
    const injected = composeSurfaceDecisionSpine({
      accessGate: async () => ({ allowed: true }),
    });
    const controller = new TelegramPermissionController({
      ...buildControllerDeps(),
      decisionSpine: injected,
    });

    expect(controller.getDecisionSpine()).toBe(injected);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceDecisionSpine)).toBe(false);
  });
});
