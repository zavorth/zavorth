import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { UnifiedSearchTool } from '../tools/UnifiedSearchTool.js';
import { DeepSearchTool } from '../tools/DeepSearchTool.js';
import { CreateFileTool } from '../tools/CreateFileTool.js';
import { ReadFileTool } from '../tools/ReadFileTool.js';
import { ListDirectoryTool } from '../tools/ListDirectoryTool.js';
import {
  HashlineFileEditorTool,
  HostCommandProposeTool,
  HostCommandRunTool,
  PtySessionProposeTool,
  PtyTerminateTool,
  PtyWriteTool,
  WorkspaceApplyPatchTool,
  WorkspaceCommandProposeTool,
  WorkspaceCommandRunTool,
  WorkspaceEditTool,
  WorkspaceListTool,
  WorkspaceReadTool,
  WorkspaceTaskMandateProposeTool,
  WorkspaceWriteTool,
} from '../tools/workspace/index.js';
import { DateTimeTool } from '../tools/DateTimeTool.js';
import { RemoteShellTool } from '../tools/RemoteShellTool.js';
import { QueryExternalAiTool } from '../tools/QueryExternalAiTool.js';
import { SandboxExecutionTool } from '../tools/SandboxExecutionTool.js';
import { AgentCodeModeTool } from '../tools/AgentCodeModeTool.js';
import { Mem0Tool } from '../tools/Mem0Tool.js';
import { DesktopAutomationTool } from '../tools/DesktopAutomationTool.js';
import { PlanMnemosScopeTool } from '../tools/PlanMnemosScopeTool.js';
import { EnableMnemosTool } from '../tools/EnableMnemosTool.js';
import { ToolRuntimeHandsTool as EchoHandsTool } from '../tools/ToolRuntimeHandsTool.js';
import { ConfigureLlmProfileTool } from '../tools/ConfigureLlmProfileTool.js';
import { ZavorthActionTool } from '../tools/ZavorthActionTool.js';
import { wireSelfConfigToolRuntime } from './selfConfigWiring.js';
import { ConversationRecallTool } from '../tools/ConversationRecallTool.js';
import { KnowledgeRecallTool } from '../tools/KnowledgeRecallTool.js';
import { RememberFactTool } from '../tools/RememberFactTool.js';
import { ZavorthMacroTool } from '../tools/ZavorthMacroTool.js';
import { ZavorthPowerLockTool } from '../tools/ZavorthPowerLockTool.js';
import { ZavorthSchedulerTool } from '../tools/ZavorthSchedulerTool.js';
import { ZavorthCliToolsTool } from '../tools/ZavorthCliToolsTool.js';
import { ZavorthSelfRepairTool } from '../tools/ZavorthSelfRepairTool.js';
import { TaskPlaneService } from '../services/TaskPlaneService.js';
import { bindAutonomySchedulePlane } from '../services/AutonomySchedulePlane.js';
import { ZavorthCronSchedulerTool } from '../tools/ZavorthCronSchedulerTool.js';
import { ZavorthDelegateTool } from '../tools/ZavorthDelegateTool.js';
import { ZavorthComputerUseTool } from '../tools/ZavorthComputerUseTool.js';
import {
  SessionContinuumService,
  resolveSessionContinuumStorePath,
} from '../services/SessionContinuumService.js';
import { SessionSearchFts5Tool } from '../tools/SessionSearchFts5Tool.js';
import { ZavorthSessionSearchTool } from '../tools/ZavorthSessionSearchTool.js';
import { ZavorthMemoryGraphTool } from '../tools/ZavorthMemoryGraphTool.js';
import { AgentManagerTool } from '../tools/AgentManagerTool.js';
import { CapabilityDiscoveryTool } from '../tools/CapabilityDiscoveryTool.js';
import { AgentConsensusTool, ConsensusWithFallbackTool } from '../tools/AgentConsensusTool.js';
import { AskUserTool, ReceiptAuditTool, CapabilityUpdateTool } from '../runtime/agent/tools/InquiryAgentTools.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { SelfModificationCommandService } from '../services/SelfModificationCommandService.js';
import { registerSelfmodTools } from '../services/tools/SelfmodToolAdapter.js';
import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelMnemosProceduralBridgeService } from '../services/user-model/UserModelMnemosProceduralBridgeService.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { config as runtimeConfig } from '../config/index.js';

export function createUserModelMnemosBridge(): UserModelMnemosProceduralBridgeService {
  const projectRoot = runtimeConfig.projectRoot || process.cwd();
  const factStore = new UserModelFactStore({
    dataDir: path.join(projectRoot, 'data', 'runtime', 'user-model'),
  });
  return new UserModelMnemosProceduralBridgeService({ factStore, projectRoot });
}

export function registerCoreTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new UnifiedSearchTool());
  toolRegistry.register(new DeepSearchTool());
  toolRegistry.register(new CreateFileTool());
  toolRegistry.register(new ReadFileTool());
  toolRegistry.register(new ListDirectoryTool());
  toolRegistry.register(new WorkspaceReadTool());
  toolRegistry.register(new WorkspaceListTool());
  toolRegistry.register(new WorkspaceWriteTool());
  toolRegistry.register(new WorkspaceEditTool());
  toolRegistry.register(new WorkspaceApplyPatchTool());
  toolRegistry.register(new HashlineFileEditorTool());
  toolRegistry.register(new WorkspaceCommandProposeTool());
  toolRegistry.register(new WorkspaceCommandRunTool());
  toolRegistry.register(new WorkspaceTaskMandateProposeTool());
  toolRegistry.register(new HostCommandProposeTool());
  toolRegistry.register(new HostCommandRunTool());
  toolRegistry.register(new PtySessionProposeTool());
  toolRegistry.register(new PtyWriteTool());
  toolRegistry.register(new PtyTerminateTool());
  toolRegistry.register(new DateTimeTool());
  toolRegistry.register(new RemoteShellTool());
  toolRegistry.register(new QueryExternalAiTool());
  toolRegistry.register(new SandboxExecutionTool());
  toolRegistry.register(new AgentCodeModeTool());
  toolRegistry.register(new Mem0Tool());
  toolRegistry.register(new DesktopAutomationTool());
  toolRegistry.register(new PlanMnemosScopeTool());
  toolRegistry.register(new EnableMnemosTool());
  toolRegistry.register(new EchoHandsTool());
  toolRegistry.register(new ConfigureLlmProfileTool());
  toolRegistry.register(new ZavorthActionTool());

  wireSelfConfigToolRuntime(toolRegistry, {
    projectRoot: runtimeConfig.projectRoot || process.cwd(),
  });

  {
    const projectRoot = runtimeConfig.projectRoot || process.cwd();
    const runtimeDir = runtimeConfig.runtimeDir || path.join(projectRoot, 'data', 'runtime');
    toolRegistry.register(
      new ConversationRecallTool({
        projectRoot,
        runtimeDir,
        dbPath: runtimeConfig.dbPath || null,
      }),
    );
    toolRegistry.register(new KnowledgeRecallTool({ projectRoot }));
    toolRegistry.register(
      new RememberFactTool({ projectRoot }),
      {
        toolName: 'remember_fact',
        surface: 'native-tool',
        capabilities: ['memory'],
        defaultRisk: 'review',
        requiresConfirmation: true,
        description: 'Explicitly remembers durable facts in user model store',
      },
    );
  }

  toolRegistry.register(new ZavorthMacroTool());
  toolRegistry.register(new ZavorthPowerLockTool());
  toolRegistry.register(new ZavorthSchedulerTool());
  toolRegistry.register(new ZavorthCliToolsTool());
  toolRegistry.register(new ZavorthSelfRepairTool());

  {
    const runtimeDir =
      runtimeConfig.runtimeDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime');
    const taskPlane = new TaskPlaneService({
      storePath: path.join(runtimeDir, 'task-plane.json'),
      stateDbPath: runtimeConfig.dbPath || null,
    });
    const schedulePlane = bindAutonomySchedulePlane({
      runtimeDir,
      taskPlane,
    });
    toolRegistry.register(
      new ZavorthCronSchedulerTool({
        plane: schedulePlane,
        taskPlane,
        runtimeDir,
      }),
    );
  }

  toolRegistry.register(new ZavorthDelegateTool());
  toolRegistry.register(new ZavorthComputerUseTool());

  const sessionContinuum = new SessionContinuumService({
    storePath: resolveSessionContinuumStorePath(
      runtimeConfig.runtimeDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime'),
    ),
    stateDbPath: runtimeConfig.dbPath || null,
  });

  toolRegistry.register(new SessionSearchFts5Tool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthSessionSearchTool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthMemoryGraphTool());

  toolRegistry.register(new AgentManagerTool());
  toolRegistry.register(new CapabilityDiscoveryTool());

  const consensusLlmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
  toolRegistry.register(
    new AgentConsensusTool({
      llmRuntime: consensusLlmRuntime,
      projectRoot: runtimeConfig.projectRoot || process.cwd(),
    }),
  );
  toolRegistry.register(
    new ConsensusWithFallbackTool({
      llmRuntime: consensusLlmRuntime,
      projectRoot: runtimeConfig.projectRoot || process.cwd(),
    }),
  );

  toolRegistry.register(new AskUserTool(), undefined);
  toolRegistry.register(new ReceiptAuditTool(), undefined);
  toolRegistry.register(new CapabilityUpdateTool(), undefined);

  if (!ServiceRegistry.has(ServiceTokens.SelfModificationCommandService)) {
    ServiceRegistry.registerFactory(
      ServiceTokens.SelfModificationCommandService,
      () => new SelfModificationCommandService(),
    );
  }
  registerSelfmodTools(toolRegistry, {
    commandService: () => ServiceRegistry.get(ServiceTokens.SelfModificationCommandService),
  });
}
