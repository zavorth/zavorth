import path from 'node:path';
import type { ILlmProvider } from '../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { SystemConfigTool } from '../domain/ecosystem/tools/SystemConfigTool.js';
import { SystemIntrospectTool } from '../domain/ecosystem/tools/SystemIntrospectTool.js';
import { UiExtensionTool } from '../domain/ecosystem/tools/UiExtensionTool.js';
import { SubAgentTool } from '../domain/ecosystem/tools/SubAgentTool.js';
import { SelfmodTool } from '../domain/ecosystem/tools/SelfmodTool.js';
import { createRealAgenticSubAgentExecutionHandler } from '../domain/execution/infrastructure/agent/RealAgenticSubAgentExecutor.js';
import { createDefaultSubsystemRegistry } from '../domain/governance/infrastructure/self-modification/createDefaultSubsystemRegistry.js';
import { SubsystemRegistry } from '../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import {
  getUnifiedApprovalHarness,
  registerApprovalReceiptSink,
  type HarnessSnapshotMap,
} from '../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { ApprovalReceiptJournal } from '../domain/governance/infrastructure/approvals/ApprovalReceiptJournal.js';
import { JsonFileApprovalSnapshotStore } from '../domain/governance/infrastructure/approvals/JsonFileApprovalSnapshotStore.js';
import type { QueueSnapshotMap } from '../application/governance/OrderedApprovalQueueService.js';
import { getSystemLifecycleBus } from '../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import {
  attachSystemLifecycleJournal,
  type SystemLifecycleJournalHandle,
} from '../domain/governance/infrastructure/lifecycle/SystemLifecycleJournal.js';
import { AutonomousSelfHealingCoordinator } from '../domain/governance/infrastructure/control-planes/AutonomousSelfHealingCoordinator.js';
import { createDefaultCognitiveSelfHealingSynthesizer } from '../domain/governance/infrastructure/control-planes/LlmCognitiveSelfHealingSynthesizer.js';
import { ToolHookPipelineService } from '../domain/workspace/application/ToolHookPipelineService.js';
import { PrismTemplateRegistrationService } from '../domain/surface/application/services/PrismTemplateRegistrationService.js';
import { EcosystemExtensionsSubsystem } from '../domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';
import { ZavorthMemoryConsolidator } from '../domain/memory/application/ZavorthMemoryConsolidator.js';
import { SelfHealingMemoryBridge } from '../domain/governance/infrastructure/control-planes/SelfHealingMemoryBridge.js';
import { BackgroundSubAgentSpawner } from '../domain/execution/infrastructure/agent/BackgroundSubAgentSpawner.js';
import {
  ModelPricingSubsystem,
  getSharedModelPricingSubsystem,
} from '../domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.js';
import { ModelPricingSubsystemPricingAdapter } from '../domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystemPricingAdapter.js';
import { bindTokenPricingPort } from '../domain/governance/pricing/TokenPricingRuntime.js';

export type SelfConfigWiring = {
  readonly tool: SystemConfigTool;
  readonly introspectTool: SystemIntrospectTool;
  readonly uiExtensionTool: UiExtensionTool;
  readonly subAgentTool: SubAgentTool;
  readonly selfmodTool: SelfmodTool;
  readonly selfHealingCoordinator: AutonomousSelfHealingCoordinator;
  readonly memoryBridge: SelfHealingMemoryBridge;
  readonly subAgentSpawner: BackgroundSubAgentSpawner;
  readonly receiptJournal: ApprovalReceiptJournal;
  readonly lifecycleJournal: SystemLifecycleJournalHandle;
  readonly stateDirectory: string;
  readonly dispose: () => void;
};

export function wireSelfConfigToolRuntime(
  toolRegistry: ToolRegistry,
  options: {
    readonly projectRoot?: string;
    readonly provider?: ILlmProvider;
    readonly subsystemRegistry?: SubsystemRegistry;
  } = {},
): SelfConfigWiring {
  const projectRoot = options.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd();

  const harness = getUnifiedApprovalHarness();
  const lifecycleBus = getSystemLifecycleBus();

  const receiptJournal = new ApprovalReceiptJournal({
    directory: path.join(projectRoot, '.zavorth', 'approvals'),
  });
  const disposeReceiptSink = registerApprovalReceiptSink((receipt) => receiptJournal.append(receipt));

  const lifecycleJournal = attachSystemLifecycleJournal(lifecycleBus, {
    directory: path.join(projectRoot, '.zavorth', 'activity'),
  });

  const stateDirectory = path.join(projectRoot, '.zavorth', 'approvals', 'state');
  harness.attachStateStore(new JsonFileApprovalSnapshotStore<HarnessSnapshotMap>({ directory: stateDirectory }));
  harness
    .getQueueService()
    .attachStateStore(new JsonFileApprovalSnapshotStore<QueueSnapshotMap>({ directory: stateDirectory }));

  const subsystemRegistry =
    options.subsystemRegistry ?? createDefaultSubsystemRegistry({ projectRoot });
  const registeredPricing = subsystemRegistry.get('pricing');
  if (!registeredPricing) {
    const pricingSubsystem = getSharedModelPricingSubsystem();
    subsystemRegistry.register(pricingSubsystem);
    bindTokenPricingPort(new ModelPricingSubsystemPricingAdapter(pricingSubsystem));
  } else if (registeredPricing instanceof ModelPricingSubsystem) {
    bindTokenPricingPort(new ModelPricingSubsystemPricingAdapter(registeredPricing));
  }

  const tool = new SystemConfigTool({
    registry: subsystemRegistry,
    harness,
    lifecycleBus,
    approvalQueue: harness.getQueueService(),
  });

  toolRegistry.register(tool, {
    toolName: 'system_config',
    surface: 'native-tool',
    capabilities: ['configuration'],
    defaultRisk: 'review',
    requiresConfirmation: true,
    description:
      'Lists, inspects, proposes, and applies self-configuration changes across registered subsystems under the unified approval harness.',
  });

  const introspectTool = new SystemIntrospectTool();
  toolRegistry.register(introspectTool, {
    toolName: 'system_introspect',
    surface: 'native-tool',
    capabilities: ['local-observation', 'audit'],
    defaultRisk: 'safe',
    requiresConfirmation: false,
    description:
      'Introspects Zavorth runtime capabilities, readiness states (operational, unconfigured, partial_stub, disabled_by_policy, degraded), task routes, channels, tools, mods, and governance posture.',
  });

  const uiExtensionTool = new UiExtensionTool();
  toolRegistry.register(uiExtensionTool, {
    toolName: 'ui_extension',
    surface: 'native-tool',
    capabilities: ['desktop', 'plugin'],
    defaultRisk: 'safe',
    requiresConfirmation: false,
    description:
      'Registers, unregisters, lists, and inspects dynamic UI extension components across Desktop and Web Dashboard slots (desktop.sidebar, desktop.card, desktop.modal, dashboard.tab, dashboard.widget).',
  });

  // Dynamic visual templates: mods contribute them as pure data; the Prism
  // catalog reconciles on boot and on every mod roster change.
  const prismTemplateRegistration = PrismTemplateRegistrationService.getInstance();
  prismTemplateRegistration.attachModsProvider(() =>
    EcosystemExtensionsSubsystem.getActiveInstance()?.listDynamicMods() ?? [],
  );
  prismTemplateRegistration.attachLifecycle(lifecycleBus);
  prismTemplateRegistration.sync();

  const selfHealingCoordinator = AutonomousSelfHealingCoordinator.getInstance({
    lifecycleBus,
    projectRoot,
    autoStart: true,
  });
  if (!selfHealingCoordinator.getSynthesizer()) {
    selfHealingCoordinator.setSynthesizer(
      createDefaultCognitiveSelfHealingSynthesizer({
        projectRoot,
        provider: options.provider,
      }),
    );
  }

  const hookPipeline = ToolHookPipelineService.getDefaultPipeline();
  const memoryConsolidator = new ZavorthMemoryConsolidator(hookPipeline);
  const memoryBridge = new SelfHealingMemoryBridge({
    lifecycleBus,
    consolidator: memoryConsolidator,
    autoStart: true,
  });

  const subAgentSpawner = BackgroundSubAgentSpawner.getInstance({
    hookPipeline,
    lifecycleBus,
  });

  const subAgentTool = new SubAgentTool({
    spawner: subAgentSpawner,
    defaultHandler: createRealAgenticSubAgentExecutionHandler({ toolRegistry, projectRoot }),
  });
  toolRegistry.register(subAgentTool, {
    toolName: 'subagent_spawn',
    surface: 'native-tool',
    capabilities: ['execution', 'sandbox'],
    defaultRisk: 'safe',
    requiresConfirmation: false,
    description:
      'Spawns, monitors, lists, and cancels autonomous background sub-agents and long-running sub-tasks with lifecycle governance hooks (session.before_spawn, session.after_spawn).',
  });

  const selfmodTool = new SelfmodTool({
    projectRoot,
    provider: options.provider,
  });
  toolRegistry.register(selfmodTool, {
    toolName: 'selfmod',
    surface: 'native-tool',
    capabilities: ['configuration', 'filesystem', 'execution'],
    defaultRisk: 'review',
    requiresConfirmation: true,
    description:
      'Coordinates and executes autonomous self-modification workflows under governance policy: preview, apply, rollback, plan, and inspect changesets.',
  });

  return {
    tool,
    introspectTool,
    uiExtensionTool,
    subAgentTool,
    selfmodTool,
    selfHealingCoordinator,
    memoryBridge,
    subAgentSpawner,
    receiptJournal,
    lifecycleJournal,
    stateDirectory,
    dispose: () => {
      disposeReceiptSink();
      lifecycleJournal.dispose();
      selfHealingCoordinator.stopListening();
      memoryBridge.stop();
    },
  };
}
