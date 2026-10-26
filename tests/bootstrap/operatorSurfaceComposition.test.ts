import {
  composeOperatorSurface,
  type OperatorWebBuilder,
} from '../../src/bootstrap/operatorSurfaceComposition.js';
import { registerOperatorSurfaceFactories } from '../../src/bootstrap/operatorSurfaceFactories.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { ZavorthChannelActionService } from '../../src/domain/channels/application/services/ZavorthChannelActionService.js';
import { OperationsReportService } from '../../src/domain/surface/application/OperationsReportService.js';
import { ProductObservabilityService } from '../../src/domain/observability/application/ProductObservabilityService.js';
import { WorkflowRunService } from '../../src/domain/execution/application/WorkflowRunService.js';;
import { RuntimeDiagnosticsService } from '../../src/domain/governance/infrastructure/health/RuntimeDiagnosticsService';;
import type { ZavorthControlService } from '../../src/application/services/ZavorthControlService.js';

type AnyAsService = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsService;

type CapturedStack = Parameters<OperatorWebBuilder>[0];

function foundationDeps(): Parameters<typeof composeOperatorSurface>[0] {
  return {
    logRepo: asService({ log: jest.fn() }),
    taskManager: asService({ marker: 'task-manager' }),
    mcpRuntimeService: asService({ marker: 'mcp' }),
    mcpCapabilityControlPlaneService: asService({ marker: 'control-plane' }),
    legacyUnifiedGateway: null,
    agentGateway: asService({ marker: 'agent-gateway' }),
  };
}

type StubWeb = { permissionService: unknown } & ZavorthControlService;

function stubWebBuilder(): {
  buildWeb: OperatorWebBuilder;
  capturedStacks: CapturedStack[];
  web: StubWeb;
} {
  const capturedStacks: CapturedStack[] = [];
  const web = {
    permissionService: null,
    getOperationsOverviewReaders: () => [],
  } as unknown as StubWeb;
  const buildWeb: OperatorWebBuilder = (stack) => {
    capturedStacks.push(stack);
    web.permissionService = stack.permissionService;
    return web;
  };
  return { buildWeb, capturedStacks, web };
}

describe('composeOperatorSurface', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
    registerOperatorSurfaceFactories();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('builds the operator stack outside any channel', () => {
    const { buildWeb, capturedStacks, web } = stubWebBuilder();
    composeOperatorSurface(foundationDeps(), buildWeb);

    expect(capturedStacks).toHaveLength(1);
    expect(ServiceRegistry.get(ServiceTokens.OperatorWebControlService)).toBe(web);
    expect(ServiceRegistry.get(ServiceTokens.OperatorChannelActionService)).toBeInstanceOf(ZavorthChannelActionService);
    expect(ServiceRegistry.get(ServiceTokens.OperatorOperationsReportService)).toBeInstanceOf(OperationsReportService);
    expect(ServiceRegistry.get(ServiceTokens.OperatorProductObservabilityService)).toBeInstanceOf(ProductObservabilityService);
    expect(ServiceRegistry.get(ServiceTokens.OperatorWorkflowRunService)).toBeInstanceOf(WorkflowRunService);
    expect(ServiceRegistry.get(ServiceTokens.RuntimeDiagnosticsService)).toBeInstanceOf(RuntimeDiagnosticsService);
  });

  it('shares one permission service across the whole operator surface', () => {
    const { buildWeb, capturedStacks, web } = stubWebBuilder();
    composeOperatorSurface(foundationDeps(), buildWeb);

    const shared = ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService);

    expect(capturedStacks[0].permissionService).toBe(shared);
    expect(web.permissionService).toBe(shared);
  });

  it('feeds the web with the composed operations stack', () => {
    const { buildWeb, capturedStacks } = stubWebBuilder();
    composeOperatorSurface(foundationDeps(), buildWeb);

    const stack = capturedStacks[0];

    expect(stack.operationsReportService).toBe(
      ServiceRegistry.get(ServiceTokens.OperatorOperationsReportService),
    );
    expect(stack.productObservabilityService).toBe(
      ServiceRegistry.get(ServiceTokens.OperatorProductObservabilityService),
    );
    expect(stack.channelActionService).toBe(
      ServiceRegistry.get(ServiceTokens.OperatorChannelActionService),
    );
  });

  it('attaches broadcast gateways to the shared channel action service', () => {
    const { buildWeb } = stubWebBuilder();
    composeOperatorSurface(foundationDeps(), buildWeb);

    const channelAction = ServiceRegistry.get(ServiceTokens.OperatorChannelActionService);

    expect(() => channelAction.attachBroadcastGateway('sample-channel', null)).not.toThrow();
    expect(() =>
      channelAction.attachBroadcastGateway('sample-channel', asService({ broadcast: jest.fn() })),
    ).not.toThrow();
  });

  it('is idempotent so recomposition keeps the first neutral instance', () => {
    const { buildWeb, capturedStacks, web } = stubWebBuilder();
    composeOperatorSurface(foundationDeps(), buildWeb);

    expect(() => composeOperatorSurface(foundationDeps(), buildWeb)).not.toThrow();
    expect(ServiceRegistry.get(ServiceTokens.OperatorWebControlService)).toBe(web);
    expect(capturedStacks).toHaveLength(1);
  });
});
