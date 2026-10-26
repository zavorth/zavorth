import {
  bootstrapZavorthRuntime,
} from '../../src/bootstrap/bootstrapRuntime.js';
import {
  registerBootstrapFoundationServices,
  resolveBootstrapFoundationFromContainer,
} from '../../src/bootstrap/bootstrapFoundationComposition.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { composeOperatorSurface } from '../../src/bootstrap/operatorSurfaceComposition.js';
import { initializeBootstrapFoundation } from '../../src/bootstrap/bootstrapFoundation.js';
import type { BootstrapFoundation } from '../../src/bootstrap/bootstrapTypes.js';

type AnyAsService = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsService;

jest.mock('../../src/bootstrap/bootstrapFoundation.js', () => ({
  runCapabilityPreflight: jest.fn(),
  initializeBootstrapFoundation: jest.fn(),
  startRemoteRuntimeServices: jest.fn().mockResolvedValue({ marker: 'runtime-services' }),
}));
jest.mock('../../src/bootstrap/bootstrapSurface.js', () => ({
  startZavorthControlSurface: jest.fn().mockResolvedValue({ marker: 'bot-gateway' }),
  composeSurfaceRuntime: jest.fn().mockResolvedValue({ marker: 'surface-runtime' }),
  startRuntimeWatchers: jest.fn().mockResolvedValue(undefined),
  registerShutdownHandlers: jest.fn(),
  startChannelGateways: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../src/bootstrap/bootstrapSupervisor.js', () => ({
  printBootstrapBanner: jest.fn(),
  createBootstrapSupervisor: jest.fn(() => ({
    supervisedIpcEnabled: false,
    updateProgress: jest.fn(),
    markBootReady: jest.fn(),
    clear: jest.fn(),
    isHttpHealthy: jest.fn(),
  })),
  runInitialRuntimeMaintenance: jest.fn(),
}));
jest.mock('../../src/bootstrap/operatorSurfaceComposition.js', () => ({
  composeOperatorSurface: jest.fn(),
}));
jest.mock('../../src/domain/providers/infrastructure/plugin/ProviderPluginDiscovery.js', () => ({
  ensureProviderPluginsLoaded: jest.fn().mockResolvedValue(undefined),
}));

function fakeFoundation(): BootstrapFoundation {
  return asService<BootstrapFoundation>({
    logRepo: { log: jest.fn() },
    taskManager: { marker: 'task-manager' },
    mcpRuntime: { marker: 'mcp-runtime' },
    mcpCapabilityControlPlaneService: { marker: 'mcp-control-plane' },
    legacyUnifiedGateway: { marker: 'legacy-gateway' },
    agentGateway: { marker: 'agent-gateway' },
  });
}

describe('bootstrapFoundationComposition', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
    jest.clearAllMocks();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('registers the foundation object and its operator-critical services once', () => {
    const foundation = fakeFoundation();
    registerBootstrapFoundationServices(foundation);
    registerBootstrapFoundationServices(fakeFoundation());

    expect(ServiceRegistry.get(ServiceTokens.FoundationBootstrap)).toBe(foundation);
    expect(ServiceRegistry.get(ServiceTokens.FoundationLogRepository)).toBe(foundation.logRepo);
    expect(ServiceRegistry.get(ServiceTokens.FoundationTaskManager)).toBe(foundation.taskManager);
    expect(ServiceRegistry.get(ServiceTokens.FoundationMcpRuntimeService)).toBe(foundation.mcpRuntime);
    expect(ServiceRegistry.get(ServiceTokens.FoundationMcpCapabilityControlPlaneService)).toBe(foundation.mcpCapabilityControlPlaneService);
    expect(ServiceRegistry.get(ServiceTokens.FoundationLegacyUnifiedGateway)).toBe(foundation.legacyUnifiedGateway);
    expect(ServiceRegistry.get(ServiceTokens.FoundationAgentGateway)).toBe(foundation.agentGateway);
  });

  it('resolves null from an empty container and the foundation once registered', () => {
    expect(resolveBootstrapFoundationFromContainer()).toBeNull();

    const foundation = fakeFoundation();
    registerBootstrapFoundationServices(foundation);

    expect(resolveBootstrapFoundationFromContainer()).toBe(foundation);
  });

  it('boots the runtime flow against container fakes without the heavy foundation construction', async () => {
    const foundation = fakeFoundation();
    registerBootstrapFoundationServices(foundation);

    await expect(bootstrapZavorthRuntime()).resolves.toBeUndefined();

    expect(initializeBootstrapFoundation).not.toHaveBeenCalled();
    expect(composeOperatorSurface).toHaveBeenCalledWith(expect.objectContaining({
      logRepo: foundation.logRepo,
      taskManager: foundation.taskManager,
      mcpRuntimeService: foundation.mcpRuntime,
      mcpCapabilityControlPlaneService: foundation.mcpCapabilityControlPlaneService,
      legacyUnifiedGateway: foundation.legacyUnifiedGateway,
      agentGateway: foundation.agentGateway,
    }));
  });
});
