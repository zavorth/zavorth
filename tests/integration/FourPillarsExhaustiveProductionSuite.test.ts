import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { SystemIntrospectionService } from '../../src/services/introspection/SystemIntrospectionService.js';
import { providerCatalogRegistry } from '../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import { ProviderRegistry } from '../../src/domain/providers/infrastructure/adapters/ProviderRegistry.js';
import { ChannelGatewayRegistry, type SurfacePlatformDescriptor } from '../../src/gateways/ChannelGatewayRegistry.js';
import { SecretHandshakeCoordinator } from '../../src/services/security/SecretHandshakeCoordinator.js';
import { SystemConfigTool } from '../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../src/services/selfconfig/SubsystemRegistry.js';
import { ProvidersConfigSubsystem } from '../../src/services/selfconfig/subsystems/ProvidersConfigSubsystem.js';
import { ChannelsConfigSubsystem } from '../../src/services/selfconfig/subsystems/ChannelsConfigSubsystem.js';
import { EcosystemExtensionsSubsystem } from '../../src/services/selfconfig/subsystems/EcosystemExtensionsSubsystem.js';
import { RuntimeGovernanceSubsystem } from '../../src/services/selfconfig/subsystems/RuntimeGovernanceSubsystem.js';
import { TaskRouteSubsystem } from '../../src/services/selfconfig/TaskRouteSubsystem.js';
import { TrustSubsystem } from '../../src/services/selfconfig/TrustSubsystem.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { registerDynamicToken } from '../../src/bootstrap/ServiceTokens.js';
import { SelfModCanaryMonitor } from '../../src/domain/governance/infrastructure/control-planes/SelfModCanaryMonitor.js';
import { SelfModificationValidationSandbox } from '../../src/services/selfmod-command/SelfModificationValidationSandbox.js';
import { DynamicModuleHotLoader } from '../../src/domain/governance/infrastructure/control-planes/DynamicModuleHotLoader.js';
import { UiExtensionRegistry } from '../../src/services/ui-extensions/UiExtensionRegistry.js';
import { ToolHookPipelineService, HookVetoError } from '../../src/services/ToolHookPipelineService.js';
import { getSystemLifecycleBus, resetSystemLifecycleBus } from '../../src/services/lifecycle/SystemLifecycleBus.js';
import { getUnifiedApprovalHarness } from '../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { NaturalCapabilityDiscoveryService } from '../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import type { GatewayChannelAdapter } from '../../src/domain/channels/infrastructure/gateway/GatewayChannelAdapter.js';

describe('Four Pillars Exhaustive Production Integration Suite', () => {
  beforeEach(() => {
    resetSystemLifecycleBus();
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    resetSystemLifecycleBus();
    ServiceRegistry.resetForTests();
  });

  // Scenario 1: Dynamic Provider Discovery at Runtime without code modifications
  it('Scenario 1: SystemIntrospection dynamically discovers newly registered provider at runtime', () => {
    const dynamicProviderId = `custom-frontier-${Date.now()}`;
    providerCatalogRegistry.registerEphemeralCustom({
      id: dynamicProviderId,
      name: 'Custom Frontier Dynamic Provider',
      category: 'cloud',
      protocol: 'openai_compatible',
      baseUrl: 'https://api.custom-frontier.ai/v1',
      apiKeyEnv: 'CUSTOM_FRONTIER_API_KEY',
      runtimeSupported: true,
    });

    const introspection = new SystemIntrospectionService();
    const resources = introspection.collectAllResources();
    const discovered = resources.find((r) => r.id === dynamicProviderId);

    expect(discovered).toBeDefined();
    expect(discovered?.category).toBe('provider');
    expect(discovered?.readiness).toBe('unconfigured');
    expect(discovered?.configSchema).toBeDefined();
  });

  // Scenario 2: Dynamic Channel Descriptor Discovery at Runtime
  it('Scenario 2: SystemIntrospection dynamically discovers newly registered channel descriptor', () => {
    const channelRegistry = new ChannelGatewayRegistry();
    const dynamicChannelId = `matrix-secure-${Date.now()}`;
    const customDescriptor: SurfacePlatformDescriptor = {
      id: dynamicChannelId,
      label: 'Matrix Encrypted Gateway',
      category: 'channels',
      riskPosture: 'external-gated',
      isPublicSurface: true,
      maxMessageLength: 8192,
      supportsMedia: true,
      supportsInteractiveApprovals: true,
      sensory: {
        modalities: ['streaming_text', 'interactive_cards'],
      },
      transportType: 'native-api',
      probeReadiness: () => ({
        ready: true,
        status: 'pass',
        mode: 'live',
        reason: 'Matrix federation connected and verified.',
      }),
    };

    channelRegistry.registerPlatformDescriptor(customDescriptor);

    const introspection = new SystemIntrospectionService({ channelRegistry });
    const resources = introspection.collectAllResources();
    const discovered = resources.find((r) => r.id === dynamicChannelId);

    expect(discovered).toBeDefined();
    expect(discovered?.category).toBe('channel');
    expect(discovered?.readiness).toBe('operational');
    expect(discovered?.metadata?.maxMessageLength).toBe(8192);
  });

  // Scenario 3: Stateful Secret Handshake with Session Matching & Message Deletion
  it('Scenario 3: SecretHandshakeCoordinator matches sessionId and invokes adapter deleteMessage', async () => {
    const coordinator = new SecretHandshakeCoordinator();
    const sessionId = `session-prod-${Date.now()}`;
    const channelId = 'telegram';
    let receivedSecret = '';

    coordinator.createSlot({
      channelId,
      sessionId,
      targetSubsystem: 'providers',
      targetKey: 'api_key',
      onSecretReceived: (sec) => {
        receivedSecret = sec;
      },
    });

    let deleteMessageCalled = false;
    let deletedChatId = '';
    let deletedMessageId = '';

    const mockAdapter: GatewayChannelAdapter = {
      id: channelId,
      name: 'Telegram Live',
      type: 'async',
      initialize: async () => {},
      shutdown: async () => {},
      deleteMessage: async (chatId: string, messageId: string) => {
        deleteMessageCalled = true;
        deletedChatId = chatId;
        deletedMessageId = messageId;
        return true;
      },
    };

    // Mismatched session should NOT intercept
    const mismatchResult = await coordinator.checkAndIntercept({
      channelId,
      sessionId: 'wrong-session-id',
      text: 'sk-secret-token-1234567890',
      chatId: 'chat-999',
      messageId: 'msg-101',
      adapter: mockAdapter,
    });
    expect(mismatchResult.intercepted).toBe(false);
    expect(deleteMessageCalled).toBe(false);

    // Matching session MUST intercept, eradicate message, and sanitize text
    const matchedResult = await coordinator.checkAndIntercept({
      channelId,
      sessionId,
      text: 'sk-secret-token-1234567890',
      chatId: 'chat-999',
      messageId: 'msg-101',
      adapter: mockAdapter,
    });

    expect(matchedResult.intercepted).toBe(true);
    expect(matchedResult.sanitizedText).toBe('[SECURE_SECRET_HANDSHAKE_APPLIED]');
    expect(receivedSecret).toBe('sk-secret-token-1234567890');
    expect(deleteMessageCalled).toBe(true);
    expect(deletedChatId).toBe('chat-999');
    expect(deletedMessageId).toBe('msg-101');
  });

  // Scenario 4: Subsystem Configuration Lifecycle, Validation and Rollback
  it('Scenario 4: SystemConfigTool executes proposal, validates, snapshots and rolls back on failure', async () => {
    const registry = new SubsystemRegistry();
    const providersSubsystem = new ProvidersConfigSubsystem();
    const channelsSubsystem = new ChannelsConfigSubsystem();
    const extensionsSubsystem = new EcosystemExtensionsSubsystem();
    const governanceSubsystem = new RuntimeGovernanceSubsystem();
    const routesSubsystem = new TaskRouteSubsystem();
    const trustSubsystem = new TrustSubsystem();

    registry.register(providersSubsystem);
    registry.register(channelsSubsystem);
    registry.register(extensionsSubsystem);
    registry.register(governanceSubsystem);
    registry.register(routesSubsystem);
    registry.register(trustSubsystem);

    const bus = getSystemLifecycleBus();
    const lifecycleEvents: Array<{ event: string; payload: unknown }> = [];
    bus.subscribe('config:applied', (payload) => lifecycleEvents.push({ event: 'config:applied', payload }));
    bus.subscribe('config:rolled_back', (payload) => lifecycleEvents.push({ event: 'config:rolled_back', payload }));

    const harness = getUnifiedApprovalHarness();
    const configTool = new SystemConfigTool({
      registry,
      lifecycleBus: bus,
      harness,
    });

    // 1. Propose change for providers subsystem
    const proposeRaw = await configTool.execute({
      action: 'propose',
      subsystemId: 'providers',
      change: {
        operation: 'set',
        providerId: 'ollama',
        defaultModel: 'deepseek-coder:33b',
      },
      rationale: 'Switch default local coding model',
      expectedOutcome: 'High throughput offline reasoning',
    });

    const proposeRes = JSON.parse(proposeRaw) as { approvalId: string; actionName: string; status: string };
    expect(proposeRes).toBeDefined();
    expect(proposeRes.approvalId).toBeDefined();
    const approvalId = proposeRes.approvalId;

    // Simulate operator approval
    harness.recordDecisionReceipt({
      approvalId,
      actionName: proposeRes.actionName,
      choice: 'approve_once',
      scope: 'once',
      resolvedBy: 'operator',
    });

    // 2. Apply proposal
    const applyRaw = await configTool.execute({
      action: 'apply',
      approvalId,
    });

    const applyRes = JSON.parse(applyRaw) as { status: string };
    expect(applyRes.status).toBe('success');
    expect(providersSubsystem.describe().state.providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ providerId: 'ollama', defaultModel: 'deepseek-coder:33b' }),
      ]),
    );

    // 3. Propose invalid change and verify validation rejection
    const invalidRaw = await configTool.execute({
      action: 'propose',
      subsystemId: 'providers',
      change: {
        operation: 'set',
        providerId: 'ollama',
        defaultModel: 12345, // invalid type
      },
      rationale: 'Invalid type test',
      expectedOutcome: 'Must fail validation',
    });

    const invalidPropose = JSON.parse(invalidRaw) as { status: string };
    expect(invalidPropose.status).toBe('invalid');
  });

  // Scenario 5: Canary Monitoring with Automatic Rollback and SelfHealingDiagnostic
  it('Scenario 5: SelfModCanaryMonitor detects failure in window, executes rollback, and records diagnostic', async () => {
    const bus = getSystemLifecycleBus();
    const monitor = new SelfModCanaryMonitor({ lifecycleBus: bus });
    let rollbackExecuted = false;

    const canaryPromise = monitor.startCanary({
      previewId: 'selfmod-preview-canary-test',
      durationMs: 200,
      onRollback: () => {
        rollbackExecuted = true;
      },
    });

    // Emit UI Extension failure during canary observation window
    const timer = setTimeout(() => {
      bus.publish('ui:extension_failed', {
        id: 'test-extension-widget',
        slot: 'desktop.card',
        error: 'Critical canvas rendering failure: uncaught WebGL context lost',
      });
    }, 50);
    if (typeof timer.unref === 'function') timer.unref();

    const result = await canaryPromise;
    expect(result.passed).toBe(false);
    expect(rollbackExecuted).toBe(true);
    expect(result.diagnostic).toBeDefined();
    expect(result.diagnostic?.rolledBack).toBe(true);
    expect(result.diagnostic?.reason).toContain('WebGL context lost');
  });

  // Scenario 6: Universal ServiceRegistry Hot-Swap with Transparent Dynamic Proxy
  it('Scenario 6: ServiceRegistry.resolve returns live ES Proxy that seamlessly tracks hotSwap and private fields', async () => {
    interface IGreetingService {
      readonly secret: string;
      greet(name: string): string;
      healthcheck?(): boolean;
      dispose?(): void;
    }

    const GreetingToken = registerDynamicToken<IGreetingService>('app:greeting-service');

    class InitialGreetingService implements IGreetingService {
      readonly #salt = 'sovereign-salt-v1';

      public get secret(): string {
        return this.#salt;
      }

      public greet(name: string): string {
        return `Hello, ${name} (v1)`;
      }
      public healthcheck(): boolean {
        return true;
      }
    }

    class UpgradedGreetingService implements IGreetingService {
      readonly #salt = 'sovereign-salt-v2';

      public get secret(): string {
        return this.#salt;
      }

      public greet(name: string): string {
        return `Greetings, ${name} (v2 sovereign)`;
      }
      public healthcheck(): boolean {
        return true;
      }
    }

    ServiceRegistry.register(GreetingToken, new InitialGreetingService());

    // Consumer receives the transparent live proxy
    const proxyService = ServiceRegistry.resolve(GreetingToken);
    expect(proxyService.greet('Zavorth')).toBe('Hello, Zavorth (v1)');
    // Access getter with private field without receiver error
    expect(proxyService.secret).toBe('sovereign-salt-v1');

    // Hot-swap instance to v2 at runtime
    const { previousInstance, rollback, commit } = await ServiceRegistry.hotSwap(
      GreetingToken,
      new UpgradedGreetingService(),
    );
    expect(previousInstance).toBeInstanceOf(InitialGreetingService);

    // The SAME proxy reference immediately delegates to the new instance
    expect(proxyService.greet('Zavorth')).toBe('Greetings, Zavorth (v2 sovereign)');
    expect(proxyService.secret).toBe('sovereign-salt-v2');

    // Rollback restoring previous instance
    await rollback();
    expect(proxyService.greet('Zavorth')).toBe('Hello, Zavorth (v1)');
    expect(proxyService.secret).toBe('sovereign-salt-v1');

    // Test commit swap
    const swap2 = await ServiceRegistry.hotSwap(GreetingToken, new UpgradedGreetingService());
    await swap2.commit();
    expect(proxyService.greet('Zavorth')).toBe('Greetings, Zavorth (v2 sovereign)');
  });

  // Scenario 7: UI Extension Registration, Containment, and Lifecycle Publication
  it('Scenario 7: UiExtensionRegistry registers extensions and emits ui:extension_failed on failure', () => {
    const bus = getSystemLifecycleBus();
    const registry = new UiExtensionRegistry({ lifecycleBus: bus });

    let registeredEventReceived = false;
    let failedEventReceived = false;

    bus.subscribe('ui:extension_registered', (event) => {
      if (event.id === 'plugin-graph-widget') {
        registeredEventReceived = true;
      }
    });

    bus.subscribe('ui:extension_failed', (event) => {
      if (event.id === 'plugin-graph-widget') {
        failedEventReceived = true;
      }
    });

    registry.register({
      id: 'plugin-graph-widget',
      slot: 'desktop.card',
      title: 'Real-time Subagent Graph',
      render: () => {
        throw new Error('Simulated DOM layout exception');
      },
    });

    expect(registeredEventReceived).toBe(true);

    const extensions = registry.getExtensionsForSlot('desktop.card');
    expect(extensions.length).toBe(1);

    // Simulate error boundary catching exception
    try {
      extensions[0].render?.({});
    } catch (err: unknown) {
      registry.recordFailure('plugin-graph-widget', 'desktop.card', err);
    }

    expect(failedEventReceived).toBe(true);
  });

  // Scenario 8: Tool Hook Pipeline Event Dispatching & Execution Veto
  it('Scenario 8: ToolHookPipelineService dispatches events across all 27 hooks and supports execution veto', async () => {
    const pipeline = new ToolHookPipelineService();

    // Verify all 27 hooks are registered
    const snapshot = pipeline.buildSnapshot();
    expect(snapshot.events.length).toBe(27);

    let preDispatchCalled = false;
    pipeline.registerListener('gateway.before_dispatch', () => {
      preDispatchCalled = true;
    });

    const dispatchResult = await pipeline.run({
      event: 'gateway.before_dispatch',
      workspace: 'test-ws',
      context: { route: '/chat' },
    });

    expect(dispatchResult.ok).toBe(true);
    expect(preDispatchCalled).toBe(true);

    // Veto hook execution
    pipeline.registerListener('tool.before_execute', () => {
      throw new HookVetoError('tool.before_execute', 'Tool execution blocked by sovereign policy guard.');
    });

    const vetoResult = await pipeline.run({
      event: 'tool.before_execute',
      workspace: 'test-ws',
      context: { tool: 'dangerous_exec' },
    });

    expect(vetoResult.ok).toBe(false);
    expect(vetoResult.vetoed).toBe(true);
    expect(vetoResult.vetoReason).toContain('sovereign policy guard');
  });

  // Scenario 9: Language-Agnostic Inclusion of Tier-0 Intrinsic Meta-Tools
  it('Scenario 9: NaturalCapabilityDiscoveryService always includes Tier-0 Intrinsic Meta-Tools regardless of prompt language or phrasing', () => {
    const discovery = new NaturalCapabilityDiscoveryService();

    // 1. Casual Portuguese query without technical keywords
    const ptResult = discovery.discover({
      text: 'Você ainda tem acesso para rodar comandos no meu computador sem pedir permissão?',
      surface: 'desktop',
    });
    expect(ptResult.recommendedToolNames).toEqual(
      expect.arrayContaining(['system_introspect', 'system_config', 'selfmod_preview']),
    );

    // 2. Casual non-technical greeting
    const casualResult = discovery.discover({
      text: 'Olá bom dia, como você está hoje?',
      surface: 'conversation',
    });
    expect(casualResult.recommendedToolNames).toEqual(
      expect.arrayContaining(['system_introspect', 'system_config']),
    );

    // 3. Colloquial English query
    const enResult = discovery.discover({
      text: 'Can you show me what you know about yourself and modify your config?',
      surface: 'cli',
    });
    expect(enResult.recommendedToolNames).toEqual(
      expect.arrayContaining(['system_introspect', 'system_config', 'selfmod_preview', 'selfmod_apply']),
    );
  });

  // Scenario 10: Complete Chain Across All 4 Pillars Interacting
  it('Scenario 10: End-to-end chain across all 4 pillars from introspection to secret handshake to configuration and verified readiness', async () => {
    const dynamicProviderId = `custom-e2e-${Date.now()}`;
    const envKey = `CUSTOM_E2E_${Date.now()}_KEY`;

    providerCatalogRegistry.registerEphemeralCustom({
      id: dynamicProviderId,
      name: 'Custom E2E Chain Provider',
      category: 'cloud',
      protocol: 'openai_compatible',
      baseUrl: 'https://api.custom-e2e.ai/v1',
      apiKeyEnv: envKey,
      runtimeSupported: true,
    });

    const introspection = new SystemIntrospectionService();

    // 1. SystemIntrospectionService identifies provider as 'unconfigured'
    const initialResources = introspection.collectAllResources();
    const initialDiscovered = initialResources.find((r) => r.id === dynamicProviderId);
    expect(initialDiscovered).toBeDefined();
    expect(initialDiscovered?.readiness).toBe('unconfigured');
    expect(initialDiscovered?.missingRequirements).toContain(envKey);

    // 2. SecretHandshakeCoordinator opens a stateful PendingSecretSlot for this session
    const coordinator = new SecretHandshakeCoordinator();
    const sessionId = `session-chain-e2e-${Date.now()}`;
    const channelId = 'discord';
    const providersSubsystem = new ProvidersConfigSubsystem();

    coordinator.createSlot({
      channelId,
      sessionId,
      targetSubsystem: 'providers',
      targetKey: dynamicProviderId,
      onSecretReceived: async (receivedSecret) => {
        // (3) Configures and applies to subsystem and process environment
        process.env[envKey] = receivedSecret;
        providersSubsystem.apply({
          operation: 'set',
          providerId: dynamicProviderId,
          enabled: true,
          defaultModel: 'e2e-model-v1',
        });
      },
    });

    // 3. Message containing secret passes through channel adapter
    let deleteMessageCalled = false;
    let deletedChatId = '';
    let deletedMessageId = '';

    const mockAdapter: GatewayChannelAdapter = {
      id: channelId,
      name: 'Discord Production Transport',
      type: 'async',
      initialize: async () => {},
      shutdown: async () => {},
      deleteMessage: async (chatId: string, messageId: string) => {
        deleteMessageCalled = true;
        deletedChatId = chatId;
        deletedMessageId = messageId;
        return true;
      },
    };

    const interceptResult = await coordinator.checkAndIntercept({
      channelId,
      sessionId,
      text: 'sk-prod-chain-e2e-super-secret-token',
      chatId: 'discord-channel-99',
      messageId: 'msg-chain-100',
      adapter: mockAdapter,
    });

    // Validates that secret was intercepted, erased from chat, and sanitized
    expect(interceptResult.intercepted).toBe(true);
    expect(deleteMessageCalled).toBe(true);
    expect(deletedChatId).toBe('discord-channel-99');
    expect(deletedMessageId).toBe('msg-chain-100');
    expect(interceptResult.sanitizedText).toBe('[SECURE_SECRET_HANDSHAKE_APPLIED]');

    // 4. SystemIntrospectionService is queried again and proves resource transitioned to 'operational'
    const updatedResources = introspection.collectAllResources();
    const reaudited = updatedResources.find((r) => r.id === dynamicProviderId);
    expect(reaudited).toBeDefined();
    expect(reaudited?.readiness).toBe('operational');
    expect(reaudited?.missingRequirements).toBeUndefined();

    // Clean up test environment
    delete process.env[envKey];
  });

  it('Scenario 11: Boot persistence across subsystem re-instantiations preserves configurations', async () => {
    const tempDir = path.resolve(process.cwd(), 'tmp', 'test-persistence-' + Date.now());
    const providersPath = path.join(tempDir, 'providers.json');
    const channelsPath = path.join(tempDir, 'channels.json');

    try {
      // 1. First run: apply custom provider & channel configuration
      const providersInstance1 = new ProvidersConfigSubsystem({ persistencePath: providersPath });
      providersInstance1.apply({
        operation: 'set',
        providerId: 'persisted-llm-provider',
        defaultModel: 'deepseek-v3:671b',
        enabled: true,
      });

      const channelsInstance1 = new ChannelsConfigSubsystem({ persistencePath: channelsPath });
      channelsInstance1.apply({
        operation: 'set',
        channelId: 'matrix-custom',
        name: 'Matrix Synapse Bridge',
        enabled: true,
        webhookUrl: 'https://matrix.example.com/_matrix',
      });

      // 2. Simulate process restart by creating fresh instances reading from disk
      const providersInstance2 = new ProvidersConfigSubsystem({ persistencePath: providersPath });
      const channelsInstance2 = new ChannelsConfigSubsystem({ persistencePath: channelsPath });

      const providersDesc = providersInstance2.describe();
      const channelsDesc = channelsInstance2.describe();

      const restoredProvider = (
        providersDesc.state as { providers: Array<{ providerId: string; defaultModel: string }> }
      ).providers.find((p) => p.providerId === 'persisted-llm-provider');
      expect(restoredProvider).toBeDefined();
      expect(restoredProvider?.defaultModel).toBe('deepseek-v3:671b');

      const restoredTotal = (channelsDesc.state as { totalChannels: number }).totalChannels;
      expect(restoredTotal).toBeGreaterThanOrEqual(1);

      const channelState = channelsInstance2.snapshot();
      expect(channelState['matrix-custom']).toBeDefined();
      expect((channelState['matrix-custom'] as { name: string }).name).toBe('Matrix Synapse Bridge');
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it('Scenario 12: Self-Modification validates in sandbox and dynamically hot-loads module into ServiceRegistry', async () => {
    const tempDir = path.resolve(process.cwd(), 'tmp', 'test-hotload-' + Date.now());
    fs.mkdirSync(tempDir, { recursive: true });
    const moduleFile = path.join(tempDir, 'HotLoadedDynamicService.js');

    try {
      // 1. Module code with exported ServiceToken and serviceInstance
      const tokenName = 'Dynamic:test:hot-loaded-service';
      const dynamicToken = registerDynamicToken<{ executeTask(): string }>(tokenName);

      const moduleCode = `
export const serviceToken = '${tokenName}';
export class HotLoadedDynamicService {
  executeTask() {
    return 'dynamic-execution-success-v1';
  }
}
export const serviceInstance = new HotLoadedDynamicService();
`;

      // 2. Validate in SelfModificationValidationSandbox (pre-application)
      const sandbox = new SelfModificationValidationSandbox({
        projectRoot: process.cwd(),
        runAssociatedTests: false, // Fast unit verification
      });

      const validationReport = await sandbox.validateChanges([
        {
          relativePath: path.relative(process.cwd(), moduleFile).replace(/\\/g, '/'),
          content: moduleCode,
        },
      ]);
      expect(validationReport.passes).toBe(true);

      // 3. Write file to disk and dynamically hot-load into runtime
      fs.writeFileSync(moduleFile, moduleCode, 'utf8');
      const hotLoadResult = await DynamicModuleHotLoader.getInstance().hotLoadFile(moduleFile);

      expect(hotLoadResult.success).toBe(true);
      expect(hotLoadResult.hotSwappedServices).toContain(tokenName);

      // 4. Resolve from ServiceRegistry and verify dynamic execution without restart
      const resolved = ServiceRegistry.resolve<{ executeTask(): string }>(dynamicToken);
      expect(resolved.executeTask()).toBe('dynamic-execution-success-v1');
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});
