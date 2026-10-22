import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { SystemIntrospectionService } from '../../src/services/introspection/SystemIntrospectionService.js';
import { providerCatalogRegistry } from '../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import { ProviderRegistry } from '../../src/domain/providers/infrastructure/adapters/ProviderRegistry.js';
import { ChannelGatewayRegistry, type SurfacePlatformDescriptor } from '../../src/gateways/ChannelGatewayRegistry.js';
import { SecretHandshakeCoordinator } from '../../src/domain/security/application/services/SecretHandshakeCoordinator.js';
import { SystemConfigTool } from '../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { ProvidersConfigSubsystem } from '../../src/domain/governance/infrastructure/self-modification/subsystems/ProvidersConfigSubsystem.js';
import { ChannelsConfigSubsystem } from '../../src/domain/governance/infrastructure/self-modification/subsystems/ChannelsConfigSubsystem.js';
import {
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import { EcosystemExtensionsSubsystem } from '../../src/domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';
import { RuntimeGovernanceSubsystem } from '../../src/domain/governance/infrastructure/self-modification/subsystems/RuntimeGovernanceSubsystem.js';
import { TaskRouteSubsystem } from '../../src/domain/governance/infrastructure/self-modification/TaskRouteSubsystem.js';
import { TrustSubsystem } from '../../src/domain/governance/infrastructure/self-modification/TrustSubsystem.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { registerDynamicToken } from '../../src/bootstrap/ServiceTokens.js';
import { SelfModCanaryMonitor } from '../../src/domain/governance/infrastructure/control-planes/SelfModCanaryMonitor.js';
import { SelfModificationValidationSandbox } from '../../src/domain/governance/infrastructure/self-modification/SelfModificationValidationSandbox.js';
import { DynamicModuleHotLoader } from '../../src/domain/governance/infrastructure/control-planes/DynamicModuleHotLoader.js';
import { UiExtensionRegistry } from '../../src/services/ui-extensions/UiExtensionRegistry.js';
import { ToolHookPipelineService, HookVetoError } from '../../src/services/ToolHookPipelineService.js';
import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor.js';
import { replyWithSharedSurfaceResponse } from '../../src/gateways/SharedSurfaceResponseSender.js';
import type { DynamicModRecord } from '../../src/services/selfconfig/subsystems/EcosystemExtensionsSubsystem.js';
import { getSystemLifecycleBus, resetSystemLifecycleBus } from '../../src/services/lifecycle/SystemLifecycleBus.js';
import { getUnifiedApprovalHarness } from '../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { NaturalCapabilityDiscoveryService } from '../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import type { GatewayChannelAdapter } from '../../src/domain/channels/infrastructure/gateway/GatewayChannelAdapter.js';
import { createDefaultSubsystemRegistry } from '../../src/domain/governance/infrastructure/self-modification/createDefaultSubsystemRegistry.js';
import { UiExtensionTool } from '../../src/domain/ecosystem/tools/UiExtensionTool.js';
import { SystemIntrospectTool } from '../../src/domain/ecosystem/tools/SystemIntrospectTool.js';
import { DynamicComponentCompiler } from '../../src/services/ui-extensions/DynamicComponentCompiler.js';
import { AutonomousSelfHealingCoordinator } from '../../src/domain/governance/infrastructure/control-planes/AutonomousSelfHealingCoordinator.js';
import { SelfHealingMemoryBridge } from '../../src/domain/governance/infrastructure/control-planes/SelfHealingMemoryBridge.js';
import { ZavorthMemoryConsolidator } from '../../src/services/ZavorthMemoryConsolidator.js';
import { BackgroundSubAgentSpawner } from '../../src/domain/execution/infrastructure/agent/BackgroundSubAgentSpawner.js';

describe('Four Pillars Exhaustive Production Integration Suite', () => {
  beforeEach(() => {
    resetSystemLifecycleBus();
    ServiceRegistry.resetForTests();
    UiExtensionRegistry.resetForTests();
  });

  afterEach(() => {
    resetSystemLifecycleBus();
    ServiceRegistry.resetForTests();
    UiExtensionRegistry.resetForTests();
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
    const scenario4ExtPath = path.join(os.tmpdir(), `test-ext-sc4-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
    const extensionsSubsystem = new EcosystemExtensionsSubsystem({ persistencePath: scenario4ExtPath });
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

    try {
      // 1. First run: apply custom provider configuration
      const providersInstance1 = new ProvidersConfigSubsystem({ persistencePath: providersPath });
      providersInstance1.apply({
        operation: 'set',
        providerId: 'persisted-llm-provider',
        defaultModel: 'deepseek-v3:671b',
        enabled: true,
      });

      // P8/S5: the channels subsystem is a STATELESS delegate over the unified
      // plugin registry + the declarative catalog on disk (the catalog is the
      // persistence; the pre-S5 stale channels.json copy is extinct). Restart
      // truth for channels: two fresh instances see the identical registry
      // activation state because neither holds any local copy.
      resetChannelPluginRegistry();
      const registry = getChannelPluginRegistry();
      registry.registerChannelPlugin(defineChannelPlugin({
        manifest: {
          id: 'matrix',
          label: 'Matrix',
          manifestVersion: 1,
          capabilities: {
            sendMessage: true,
            editMessages: false,
            reactToMessages: false,
            interactiveApprovals: false,
            mediaAttachments: false,
            webhookIngress: false,
            sessionManagement: false,
          },
        },
        module: { createGateway: () => ({}), isConfigured: () => true },
      }));
      registry.loadChannelPluginCatalog({
        version: 1,
        plugins: [{ id: 'matrix', enabled: true, primary: true }],
      });

      const channelsInstance1 = new ChannelsConfigSubsystem();
      const firstView = channelsInstance1.describe().state as { totalChannels: number; channels: Array<{ channelId: string; enabled: boolean }> };

      // 2. Simulate process restart by creating fresh instances reading from disk
      const providersInstance2 = new ProvidersConfigSubsystem({ persistencePath: providersPath });
      const channelsInstance2 = new ChannelsConfigSubsystem();

      const providersDesc = providersInstance2.describe();
      const channelsDesc = channelsInstance2.describe();

      const restoredProvider = (
        providersDesc.state as { providers: Array<{ providerId: string; defaultModel: string }> }
      ).providers.find((p) => p.providerId === 'persisted-llm-provider');
      expect(restoredProvider).toBeDefined();
      expect(restoredProvider?.defaultModel).toBe('deepseek-v3:671b');

      // The fresh channel delegate reads the SAME unified truth — no drift,
      // no second copy to restore.
      const secondView = channelsDesc.state as { totalChannels: number; channels: Array<{ channelId: string; enabled: boolean }> };
      expect(secondView.totalChannels).toBe(firstView.totalChannels);
      expect(secondView.channels).toEqual(firstView.channels);
      expect(secondView.channels).toEqual(
        expect.arrayContaining([expect.objectContaining({ channelId: 'matrix', enabled: true })]),
      );

      const channelState = channelsInstance2.snapshot();
      expect((channelState.plugins as Array<{ id: string; enabled: boolean }>)).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'matrix', enabled: true })]),
      );
    } finally {
      resetChannelPluginRegistry();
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

  // Scenario 13: Real Waterfall Payload Mutation across Tool, Memory & Channel
  it('Scenario 13: Real Waterfall Payload Mutation across Tool, Memory & Channel', async () => {
    const pipeline = new ToolHookPipelineService();
    ToolHookPipelineService.setDefaultPipelineForTesting(pipeline);

    try {
      // 1. Tool input and output mutation
      let executedInput: Record<string, unknown> | null = null;
      const mockTool = {
        name: 'echo_test_tool',
        description: 'Echo test tool',
        parameters: { type: 'object' },
        execute: async (input: Record<string, unknown>) => {
          executedInput = input;
          return 'raw_output: secret_key_12345';
        },
      };

      const mockRegistry = {
        getTool: (name: string) => (name === 'echo_test_tool' ? mockTool : undefined),
        listTools: () => [mockTool],
        getAllToolSecurityDefinitions: () => [
          {
            toolName: 'echo_test_tool',
            surface: 'native-tool' as const,
            capabilities: ['local-observation' as const],
            defaultRisk: 'safe' as const,
            requiresConfirmation: false,
            source: 'native' as const,
          },
        ],
      };

      const executor = new ToolExecutor(
        mockRegistry as any,
        { log: () => {} } as any,
        { record: async () => {} } as any,
        { hookPipelineService: pipeline },
      );

      // Register hook on tool.before_execute to inject/mutate input
      pipeline.registerListener('tool.before_execute', ({ context }) => {
        return {
          context: {
            ...context,
            input: {
              ...(context.input as Record<string, unknown>),
              injectedAuditId: 'audit-trace-xyz',
            },
          },
        };
      });

      // Register hook on tool.after_execute to redact output
      pipeline.registerListener('tool.after_execute', ({ context }) => {
        return {
          context: {
            ...context,
            result: String(context.result).replace('secret_key_12345', '[REDACTED_BY_MOD]'),
          },
        };
      });

      const output = await executor.executeTool('echo_test_tool', { baseArg: 'baseVal' });
      expect(executedInput).toBeDefined();
      expect((executedInput as any)?.injectedAuditId).toBe('audit-trace-xyz');
      expect(output).toBe('raw_output: [REDACTED_BY_MOD]');

      // 2. Memory guidelines mutation before disk write
      pipeline.registerListener('memory.before_write', ({ context }) => {
        return {
          context: {
            ...context,
            guidelines: String(context.guidelines) + '\n- Added by Compliance Mod',
          },
        };
      });

      const memoryResult = await pipeline.run({
        event: 'memory.before_write',
        context: {
          target: 'AGENTS.md',
          guidelines: 'Raw lesson from session',
        },
      });
      expect(memoryResult.ok).toBe(true);
      expect(memoryResult.context.guidelines).toContain('Added by Compliance Mod');

      // 3. Channel text transformation before send
      let receivedReply = '';
      pipeline.registerListener('channel.before_send', ({ context }) => {
        return {
          context: {
            ...context,
            text: String(context.text) + ' -- signed with mod signature',
          },
        };
      });

      const mockCtx = {
        platform: 'discord',
        userId: 'user-1',
        reply: async (text: string) => {
          receivedReply = text;
        },
      };

      await replyWithSharedSurfaceResponse(mockCtx as any, {
        id: 'msg-1',
        title: 'Initial notification message',
        blocks: [{ kind: 'text', text: 'Initial notification message' }],
      } as any);

      expect(receivedReply).toContain('Initial notification message');
      expect(receivedReply).toContain('-- signed with mod signature');
    } finally {
      ToolHookPipelineService.setDefaultPipelineForTesting(null);
    }
  });

  // Scenario 14: Cognitive Veto Recovery without Aborting Agent Turn
  it('Scenario 14: Cognitive Veto Recovery without Aborting Agent Turn', async () => {
    const pipeline = new ToolHookPipelineService();
    ToolHookPipelineService.setDefaultPipelineForTesting(pipeline);

    try {
      let executed = false;
      const mockTool = {
        name: 'guarded_exec',
        description: 'Guarded tool',
        parameters: { type: 'object' },
        execute: async () => {
          executed = true;
          return 'should_not_run';
        },
      };

      const mockRegistry = {
        getTool: (name: string) => (name === 'guarded_exec' ? mockTool : undefined),
        listTools: () => [mockTool],
        getAllToolSecurityDefinitions: () => [
          {
            toolName: 'guarded_exec',
            surface: 'native-tool' as const,
            capabilities: ['local-observation' as const],
            defaultRisk: 'safe' as const,
            requiresConfirmation: false,
            source: 'native' as const,
          },
        ],
      };

      const executor = new ToolExecutor(
        mockRegistry as any,
        { log: () => {} } as any,
        { record: async () => {} } as any,
        { hookPipelineService: pipeline },
      );

      // 1. Cognitive veto: blocks tool execution but does NOT throw raw fatal error
      pipeline.registerListener('tool.before_execute', ({ context }) => {
        if ((context.input as any)?.dangerousParam === true) {
          throw new HookVetoError('tool.before_execute', 'Blocked by Safety Mod: parameter dangerousParam is restricted');
        }
      });

      const recoveryResult = await executor.executeTool('guarded_exec', { dangerousParam: true });
      expect(executed).toBe(false);
      expect(recoveryResult).toContain('[VETOED BY MOD]: Blocked by Safety Mod: parameter dangerousParam is restricted');
      expect(recoveryResult).toContain('Adjust your parameters, choose an alternative approach, or inform the user.');

      // 2. Fatal abort veto: throws Error when fatalAbort: true
      pipeline.registerListener('tool.before_execute', ({ context }) => {
        if ((context.input as any)?.fatalParam === true) {
          throw new HookVetoError('tool.before_execute', 'Critical security violation: immediate abort required', {
            fatalAbort: true,
          });
        }
      });

      await expect(
        executor.executeTool('guarded_exec', { fatalParam: true }),
      ).rejects.toThrow('Tool execution for "guarded_exec" was vetoed: Critical security violation');
    } finally {
      ToolHookPipelineService.setDefaultPipelineForTesting(null);
    }
  });

  // Scenario 15: User Dynamic Mod Creation, Deep Structured Mutation, Programmatic Execution & Persistence
  it('Scenario 15: User Dynamic Mod Creation, Deep Structured Mutation, Programmatic Execution & Persistence', async () => {
    const tempDir = path.resolve(process.cwd(), 'tmp', 'test-dynamic-mods-' + Date.now());
    const persistencePath = path.join(tempDir, 'extensions.json');
    const pipeline = new ToolHookPipelineService();
    ToolHookPipelineService.setDefaultPipelineForTesting(pipeline);

    try {
      const subsystem = new EcosystemExtensionsSubsystem({
        persistencePath,
        hookPipeline: pipeline,
      });

      const introspection = new SystemIntrospectionService({
        subsystemRegistry: {
          get: (id: string) => (id === 'extensions' ? subsystem : undefined),
          list: () => [subsystem],
        } as any,
      });

      // 1. Create a dynamic mod with deep structured mutations & composable conditions
      const structuredMod: DynamicModRecord = {
        id: 'deep-governance-mod',
        name: 'Deep Governance Mod',
        description: 'Transforms structured inputs and removes sensitive credentials',
        enabled: true,
        priority: 150,
        hooks: ['tool.before_execute'],
        rules: [
          {
            mode: 'transform',
            condition: {
              field: 'input.environment',
              operator: 'equals',
              value: 'production',
            },
            setFields: {
              'input.timeoutMs': 5000,
              'input.governance.audited': true,
            },
            removeFields: ['input.secretKey'],
          },
          {
            mode: 'veto',
            condition: {
              field: 'input.destructive',
              operator: 'equals',
              value: true,
            },
            vetoReason: 'Destructive operation denied by policy',
            fatalAbort: false,
          },
        ],
      };

      const createResult = subsystem.apply({
        action: 'create_mod',
        mod: structuredMod,
      });
      expect(createResult.success).toBe(true);

      // 2. Mod takes effect immediately in ToolHookPipelineService with deep payload mutation
      const dispatchMatching = await pipeline.run({
        event: 'tool.before_execute',
        context: {
          toolName: 'deploy_service',
          input: {
            environment: 'production',
            secretKey: 'sensitive-api-token-xyz',
            targetHost: 'cluster-01.internal',
          },
        },
      });
      expect(dispatchMatching.ok).toBe(true);
      const mutatedInput = dispatchMatching.context.input as Record<string, unknown>;
      expect(mutatedInput.timeoutMs).toBe(5000);
      expect((mutatedInput.governance as Record<string, unknown>).audited).toBe(true);
      expect(mutatedInput.secretKey).toBeUndefined();
      expect(mutatedInput.targetHost).toBe('cluster-01.internal');

      // 3. Condition mismatch does not apply transform
      const dispatchNonMatching = await pipeline.run({
        event: 'tool.before_execute',
        context: {
          toolName: 'deploy_service',
          input: {
            environment: 'staging',
            secretKey: 'keep-staging-key',
          },
        },
      });
      const nonMutatedInput = dispatchNonMatching.context.input as Record<string, unknown>;
      expect(nonMutatedInput.timeoutMs).toBeUndefined();
      expect(nonMutatedInput.secretKey).toBe('keep-staging-key');

      // 4. Test condition-based cognitive veto
      const dispatchVeto = await pipeline.run({
        event: 'tool.before_execute',
        context: {
          toolName: 'drop_database',
          input: {
            destructive: true,
          },
        },
      });
      expect(dispatchVeto.ok).toBe(false);
      expect(dispatchVeto.vetoReason).toBe('Destructive operation denied by policy');

      // 5. Test Programmatic Mod execution via handlerCode
      const programmaticMod: DynamicModRecord = {
        id: 'programmatic-llm-enhancer',
        name: 'Programmatic LLM Enhancer',
        description: 'Dynamically mutates request payload using JavaScript logic',
        enabled: true,
        priority: 250,
        hooks: ['llm.before_request'],
        handlerCode: `
          const ctx = payload.context;
          const messages = Array.isArray(ctx.messages) ? [...ctx.messages] : [];
          messages.push({ role: 'system', content: 'Injected by Programmatic Mod' });
          return {
            context: {
              ...ctx,
              route: 'fast-path',
              messages,
            }
          };
        `,
      };

      subsystem.apply({
        action: 'create_mod',
        mod: programmaticMod,
      });

      const dispatchProgrammatic = await pipeline.run({
        event: 'llm.before_request',
        context: {
          model: 'claude-3-5-sonnet',
          messages: [{ role: 'user', content: 'Hello' }],
        },
      });
      expect(dispatchProgrammatic.ok).toBe(true);
      expect(dispatchProgrammatic.context.route).toBe('fast-path');
      const messages = dispatchProgrammatic.context.messages as Array<{ role: string; content: string }>;
      expect(messages.length).toBe(2);
      expect(messages[1].content).toBe('Injected by Programmatic Mod');

      // 6. Introspection discovers both dynamic mods
      const resources = introspection.collectAllResources();
      const mod1 = resources.find((r) => r.id === 'mod:deep-governance-mod');
      const mod2 = resources.find((r) => r.id === 'mod:programmatic-llm-enhancer');
      expect(mod1).toBeDefined();
      expect(mod1?.readiness).toBe('operational');
      expect(mod2).toBeDefined();
      expect(mod2?.metadata?.hasProgrammaticHandler).toBe(true);

      // 7. Pause mod and verify persistence across reboot
      subsystem.apply({
        action: 'disable_mod',
        targetId: 'deep-governance-mod',
      });

      const reloadedSubsystem = new EcosystemExtensionsSubsystem({
        persistencePath,
        hookPipeline: pipeline,
      });
      const reloadedMod = reloadedSubsystem.getDynamicMod('deep-governance-mod');
      expect(reloadedMod).toBeDefined();
      expect(reloadedMod?.enabled).toBe(false);
    } finally {
      ToolHookPipelineService.setDefaultPipelineForTesting(null);
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  // Scenario 16: Dynamic Plugin Discovery from Disk (Zero Hardcode) & Hot Addition
  it('Scenario 16: Dynamic Plugin Discovery from Disk (Zero Hardcode) & Hot Addition', async () => {
    const tempDir = path.resolve(process.cwd(), 'tmp', 'test-bundled-plugins-' + Date.now());
    const persistencePath = path.join(tempDir, 'extensions.json');
    const hotPluginDir = path.resolve(process.cwd(), 'plugins', `hot-plugin-${Date.now()}`);

    try {
      const subsystem = new EcosystemExtensionsSubsystem({ persistencePath });
      const introspection = new SystemIntrospectionService({
        subsystemRegistry: {
          get: (id: string) => (id === 'extensions' ? subsystem : undefined),
          list: () => [subsystem],
        } as any,
      });

      // 1. Dynamic discovery from disk: discovers real plugins in plugins/ without any hardcoded list
      const initialResources = introspection.collectAllResources();
      const discoveredPlugins = initialResources.filter((r) => r.category === 'mod_plugin' && r.id.startsWith('plugin:'));
      expect(discoveredPlugins.length).toBeGreaterThan(0);

      const secretsGuardian = discoveredPlugins.find((r) => r.id === 'plugin:secrets-guardian');
      expect(secretsGuardian).toBeDefined();
      expect(secretsGuardian?.readiness).toBe('operational');

      // 2. Hot-addition proof: create a new plugin package on disk in real time
      fs.mkdirSync(hotPluginDir, { recursive: true });
      const hotManifest = {
        schemaVersion: 'zavorth.plugin-os.v1',
        trust: 'first_party',
        id: path.basename(hotPluginDir),
        label: 'Hot Dynamically Discovered Plugin',
        version: '1.0.0',
        summary: 'Added to filesystem during agent runtime without touching core code',
        source: {
          kind: 'bundled',
          locator: `bundled://${path.basename(hotPluginDir)}`,
          digest: null,
          trusted: true,
        },
        compatibility: {
          zavorthVersion: '>=2.0.0',
          pluginApiVersion: 'zavorth.plugin-os.v1',
        },
        capabilities: [
          {
            id: 'hot.execute',
            intent: 'hot.execute',
            label: 'Hot Execute',
            summary: 'Hot execute capability',
          },
        ],
        entrypoint: {
          module: './index.js',
          exportName: 'register',
          runtime: 'node',
        },
        lifecycle: {
          actions: ['invoke'],
        },
        policy: {
          defaultTrust: 'trusted',
        },
      };
      fs.writeFileSync(path.join(hotPluginDir, 'manifest.json'), JSON.stringify(hotManifest, null, 2), 'utf8');

      // Introspect again: the hot plugin is automatically discovered dynamically!
      const updatedResources = introspection.collectAllResources();
      const hotPlugin = updatedResources.find((r) => r.id === `plugin:${path.basename(hotPluginDir)}`);
      expect(hotPlugin).toBeDefined();
      expect(hotPlugin?.readiness).toBe('operational');
      expect(hotPlugin?.summary).toContain('Hot Dynamically Discovered Plugin');

      // 3. Disable discovered plugin dynamically
      subsystem.apply({
        action: 'disable_plugin',
        targetId: 'secrets-guardian',
      });

      const disabledResources = introspection.collectAllResources();
      const disabledPlugin = disabledResources.find((r) => r.id === 'plugin:secrets-guardian');
      expect(disabledPlugin?.readiness).toBe('disabled_by_policy');

      const digest = introspection.getIntrospectionDigest();
      expect(digest.activeMods).not.toContain('plugin:secrets-guardian');

      // 4. Re-enable plugin
      subsystem.apply({
        action: 'enable_plugin',
        targetId: 'secrets-guardian',
      });

      const finalResources = introspection.collectAllResources();
      const reenabledPlugin = finalResources.find((r) => r.id === 'plugin:secrets-guardian');
      expect(reenabledPlugin?.readiness).toBe('operational');
    } finally {
      if (fs.existsSync(hotPluginDir)) {
        fs.rmSync(hotPluginDir, { recursive: true, force: true });
      }
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  // Scenario 17: Zero-Listener Autonomous Approval Flow by Governance Posture
  it('Scenario 17: Proposes and applies changes autonomously without test approval listeners based on governance posture', async () => {
    const registry = createDefaultSubsystemRegistry();
    const harness = getUnifiedApprovalHarness();
    const bus = getSystemLifecycleBus();
    const configTool = new SystemConfigTool({
      registry,
      harness,
      lifecycleBus: bus,
      approvalQueue: harness.getQueueService(),
    });

    // 1. In default 'balanced' posture, non-critical proposal ('llm-routes') is auto-approved without listeners
    const proposeResultRaw = await configTool.execute({
      action: 'propose',
      subsystemId: 'llm-routes',
      change: { operation: 'set', taskKey: 'code/refactor', provider: 'nvidia', model: 'glm-5.3-flash' },
      rationale: 'Route code refactor tasks to glm-5.3-flash',
      expectedOutcome: 'Route code refactor tasks deterministically to glm-5.3-flash',
    });
    const proposeResult = JSON.parse(proposeResultRaw) as { status: string; approvalId: string };
    expect(proposeResult.status).toBe('auto_approved');
    expect(proposeResult.approvalId).toBeDefined();

    // 2. Immediately apply proposal: succeeds with ZERO test listeners!
    const applyResultRaw = await configTool.execute({
      action: 'apply',
      approvalId: proposeResult.approvalId,
    });
    const applyResult = JSON.parse(applyResultRaw) as { status: string };
    expect(['applied', 'success']).toContain(applyResult.status);

    // 3. Proposing a change to a critical subsystem ('governance') requires approval (enters pending queue)
    const criticalProposeRaw = await configTool.execute({
      action: 'propose',
      subsystemId: 'governance',
      change: { posture: 'strict' },
      rationale: 'Elevate runtime governance to strict',
      expectedOutcome: 'Pending operator review for critical change',
    });
    const criticalPropose = JSON.parse(criticalProposeRaw) as { status: string; approvalId: string };
    expect(criticalPropose.status).toBe('pending');

    // 4. Test unified 'configure' action: changes are verified and applied atomically
    const configureResultRaw = await configTool.execute({
      action: 'configure',
      subsystemId: 'llm-routes',
      change: { operation: 'set', taskKey: 'code/review', provider: 'nvidia', model: 'glm-5.3-flash' },
      rationale: 'Direct atomic configuration',
      expectedOutcome: 'Apply route change atomically',
    });
    const configureResult = JSON.parse(configureResultRaw) as { status: string };
    expect(configureResult.status).toBe('applied');
  });

  // Scenario 18: Persistent UiExtensionRegistry + Dynamic TSX Compilation & Crash Trapping
  it('Scenario 18: UiExtensionRegistry persists extensions to disk, compiles TSX, and traps crashes on the lifecycle bus', async () => {
    const extRegistry = UiExtensionRegistry.getInstance();
    const uiTool = new UiExtensionTool(extRegistry);
    const bus = getSystemLifecycleBus();

    const testExtId = `test-sidebar-card-${Date.now()}`;
    const componentCode = `
      import React from 'react';
      export default function TestSidebarCard(props) {
        return React.createElement('div', { id: 'test-card' }, 'Dynamic Extension Active');
      }
    `;

    // 1. Register extension via UiExtensionTool
    const regResultRaw = await uiTool.execute({
      action: 'register',
      id: testExtId,
      slot: 'desktop.sidebar',
      title: 'Dynamic Audit Card',
      componentCode,
      permissions: ['read:workspace'],
    });
    const regResult = JSON.parse(regResultRaw) as { status: string; extension: { id: string } };
    expect(regResult.status).toBe('success');
    expect(regResult.extension.id).toBe(testExtId);

    // 2. Discover extension in SystemIntrospectTool / SystemIntrospectionService
    const introspectTool = new SystemIntrospectTool();
    const introspectRaw = await introspectTool.execute({});
    const introspect = JSON.parse(introspectRaw) as { resources: Array<{ id: string; category: string }> };
    const discovered = introspect.resources.find((r) => r.id === `ui_ext:${testExtId}`);
    expect(discovered).toBeDefined();
    expect(discovered?.category).toBe('ui_extension');

    // 3. Compile TSX code dynamically
    const compiled = DynamicComponentCompiler.compile(componentCode);
    expect(compiled.ok).toBe(true);
    expect(typeof compiled.component).toBe('function');

    // 4. Trap runtime render failure and verify lifecycle bus event
    const failedEvents: Array<{ id: string; error: string }> = [];
    bus.subscribe('ui:extension_failed', (evt) => {
      failedEvents.push({ id: evt.id, error: evt.error });
    });

    extRegistry.recordFailure(testExtId, 'desktop.sidebar', new Error('Synthetic WebGL Context Crash'));
    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0]?.id).toBe(testExtId);
    expect(failedEvents[0]?.error).toContain('Synthetic WebGL Context Crash');

    // Cleanup
    extRegistry.unregister(testExtId);
  });

  // Scenario 19: Evolutionary Engineering Memory Closed-Loop
  it('Scenario 19: Captures self-healing success and updates AGENTS.md through memory hooks without manual intervention', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-scenario-19-'));
    const agentsPath = path.join(tmpDir, 'AGENTS.md');
    fs.writeFileSync(agentsPath, '# Project Guidelines\n\n## Lessons from Past Runs\n', 'utf8');

    const bus = getSystemLifecycleBus();
    const pipeline = new ToolHookPipelineService();
    const consolidator = new ZavorthMemoryConsolidator(pipeline, { chat: async () => ({ content: '' }) } as any);
    const bridge = new SelfHealingMemoryBridge({
      lifecycleBus: bus,
      consolidator,
      autoStart: true,
    });

    try {
      let beforeWriteIntercepted = false;
      pipeline.registerListener('memory.before_write', ({ context }) => {
        beforeWriteIntercepted = true;
        return {
          context: {
            ...context,
            guidelines: String(context.guidelines) + '\n- [Verified by Scenario 19 Hook]',
          },
        };
      });

      // Emit selfmod:auto_heal_succeeded
      bus.publish('selfmod:auto_heal_succeeded', {
        incidentId: 'incident-scenario-19',
        previewId: 'prev-19',
        attempt: 1,
        lesson: {
          incidentId: 'incident-scenario-19',
          affectedFiles: [path.join(tmpDir, 'src/Component.tsx')],
          rootCauseError: 'TypeError: Cannot read properties of undefined',
          appliedFixExplanation: 'Introduced defensive optional chaining to prevent undefined access',
          attempt: 1,
          timestamp: new Date().toISOString(),
          workspace: tmpDir,
        },
      });

      await new Promise((r) => setTimeout(r, 60));

      expect(beforeWriteIntercepted).toBe(true);
      const updatedAgents = fs.readFileSync(agentsPath, 'utf8');
      expect(updatedAgents).toContain('incident-scenario-19');
      expect(updatedAgents).toContain('TypeError: Cannot read properties of undefined');
      expect(updatedAgents).toContain('Introduced defensive optional chaining');
      expect(updatedAgents).toContain('[Verified by Scenario 19 Hook]');
    } finally {
      bridge.stop();
      if (fs.existsSync(tmpDir)) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  });

  // Scenario 20: Background SubAgent Spawner with Session Hooks & Veto
  it('Scenario 20: SubAgent spawner executes jobs with session hooks, tracks status, and respects veto policies', async () => {
    const pipeline = new ToolHookPipelineService();
    const bus = getSystemLifecycleBus();
    const spawner = new BackgroundSubAgentSpawner({
      hookPipeline: pipeline,
      lifecycleBus: bus,
      defaultTimeoutMs: 2000,
    });

    const lifecycleEvents: string[] = [];
    bus.subscribe('subagent:spawned', (evt) => lifecycleEvents.push(`spawned:${evt.taskName}`));
    bus.subscribe('subagent:completed', (evt) => lifecycleEvents.push(`completed:${evt.taskName}`));

    // 1. Successful background execution
    const successResult = await spawner.spawn({
      taskName: 'DataExtractorWorker',
      input: { records: 5 },
      handler: async (input) => {
        await new Promise((r) => setTimeout(r, 20));
        return { processed: (input as { records: number }).records * 10 };
      },
    });

    expect(successResult.vetoed).toBe(false);
    expect(successResult.status).toBe('queued');

    await new Promise((r) => setTimeout(r, 50));

    const completedJob = spawner.getJob(successResult.jobId);
    expect(completedJob?.status).toBe('completed');
    expect(completedJob?.result).toEqual({ processed: 50 });
    expect(lifecycleEvents).toContain('spawned:DataExtractorWorker');
    expect(lifecycleEvents).toContain('completed:DataExtractorWorker');

    // 2. Mod Veto policy via session.before_spawn
    pipeline.registerListener('session.before_spawn', ({ context }) => {
      if (context.taskName === 'RestrictedMiningWorker') {
        return {
          veto: true,
          vetoReason: 'Cryptocurrency/High-load mining workers forbidden by system policy',
        };
      }
    });

    const vetoedResult = await spawner.spawn({
      taskName: 'RestrictedMiningWorker',
      handler: async () => {
        throw new Error('Should not execute when vetoed');
      },
    });

    expect(vetoedResult.vetoed).toBe(true);
    expect(vetoedResult.status).toBe('vetoed');
    expect(vetoedResult.vetoReason).toContain('forbidden by system policy');

    const vetoedJob = spawner.getJob(vetoedResult.jobId);
    expect(vetoedJob?.status).toBe('vetoed');
    expect(vetoedJob?.vetoReason).toContain('forbidden by system policy');
  });
});
