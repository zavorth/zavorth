/**
 * Core tool registry - vital system tooling of the tool runtime.
 *
 * Category slice of the bootstrapToolRuntime decomposition:
 *   - core family tools (workspace, environment, recall, automation, session,
 *     agent, selfmod, control) via `registerCoreToolCategory`;
 *   - universal command-backed tools and capability tools via
 *     `registerCoreCommandAndCapabilityTools` (must run after every other
 *     category registry so pre-registered names win collisions);
 *   - the runtime spine services (telemetry, hook pipeline, memory
 *     consolidator) via `createToolRuntimeSpineServices`;
 *   - the shared memory consolidator binding via `bindCoreMemoryConsolidator`.
 */

import path from 'node:path';
import { envString, resolveZavorthHomeDir } from '../../shared/config/index.js';
import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import { logger } from '../../logger.js';
import { CommandBackedTool, buildCommandSecurityDefinition } from '../../domain/execution/infrastructure/commands/CommandBackedTool.js';
import { initializeBuiltinCommands, bindWaveCommandMemoryConsolidator, globalCommandRegistry } from '../../domain/execution/infrastructure/commands/index.js';
import { capabilityRuntimeRegistry } from '../../shared/runtime/capability/ZavorthCapabilityRuntimeRegistry.js';
import { registerCapabilityTools } from '../../domain/ecosystem/tools/CapabilityToolFactory.js';
import { TelemetryRuntimeService } from '../../domain/governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import { ToolHookPipelineService } from '../../domain/workspace/application/ToolHookPipelineService.js';
import { ZavorthMemoryConsolidator } from '../../domain/memory/application/ZavorthMemoryConsolidator.js';
import { ServiceRegistry } from '../ServiceRegistry.js';
import { ServiceTokens } from '../ServiceTokens.js';
import { AutonomousMemoryConsolidationService } from '../../domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { getSharedKnowledgeGraphStore } from '../../domain/memory/infrastructure/graph/SharedKnowledgeGraphStore.js';
import { registerCoreTools, createUserModelMnemosBridge } from '../bootstrapToolRuntime.Core.js';
import { BoardTool } from '../../domain/ecosystem/tools/BoardTool.js';
import { DashboardPinTool } from '../../domain/ecosystem/tools/DashboardPinTool.js';
import { ZavorthSalesNegotiatorTool } from '../../domain/ecosystem/tools/ZavorthSalesNegotiatorTool.js';
import { SurfaceWidgetStore } from '../../domain/surface/widgets/SurfaceWidgetStore.js';

export { registerCoreTools, createUserModelMnemosBridge };

/**
 * Registers the agentic board, dashboard-widget, and commercial sales tools.
 *
 * The board tool lets the agent emit structured kanban boards (the
 * `kind: 'board'` surface block) instead of plain text; the dashboard pin
 * tool pins, updates and unpins universal widgets; the sales negotiator
 * tool provides governed commercial negotiation and lead evaluation.
 */
export function registerCoreBoardTools(toolRegistry: ToolRegistry): void {
  const boardWidgetStore = new SurfaceWidgetStore({});
  toolRegistry.register(new BoardTool({ widgetStore: boardWidgetStore, sessionId: 'default-session' }), undefined);
  toolRegistry.register(new DashboardPinTool(boardWidgetStore), undefined);
  toolRegistry.register(new ZavorthSalesNegotiatorTool(), undefined);
}

/** Registers the core family tools (workspace, environment, recall, automation, session, agent, selfmod, control). */
export function registerCoreToolCategory(toolRegistry: ToolRegistry): void {
  registerCoreTools(toolRegistry);
}

export interface CoreCommandCapabilityReport {
  /** Number of universal command-backed tools actually registered. */
  commandToolsRegistered: number;
}

/**
 * Registers the universal command-backed tools already present in the registry.
 *
 * `initializeBuiltinCommands` publishes the builtin wave descriptors before
 * its first `await`, so the command registry holds everything the runtime
 * needs the moment it is built. Only the CLI-bridge continuation is deferred,
 * and that failure must never take the boot down with it — a CLI command that
 * cannot be loaded is not a reason to leave the rest of the registry empty.
 */
function registerCommandBackedTools(toolRegistry: ToolRegistry): number {
  void initializeBuiltinCommands().catch((error: unknown) => {
    logger.warn(`[BOOT] deferred command catalog initialization failed: ${error instanceof Error ? error.message : String(error)}`);
  });

  let registered = 0;
  for (const descriptor of globalCommandRegistry.listAll()) {
    if (toolRegistry.getTool(descriptor.toolName)) {
      logger.warn(`[BOOT] command tool name collision, skipping: ${descriptor.toolName}`);
      continue;
    }
    toolRegistry.register(
      new CommandBackedTool(descriptor),
      buildCommandSecurityDefinition(descriptor),
    );
    registered += 1;
  }
  return registered;
}

/**
 * Registers the command-backed tools synchronously.
 *
 * A caller that hands the runtime on immediately — the composition root, and
 * every assertion that inspects the registry right after boot — needs the
 * command tools present now, not after the CLI bridge resolves.
 */
export function registerCoreCommandTools(toolRegistry: ToolRegistry): number {
  return registerCommandBackedTools(toolRegistry);
}

/**
 * Registers universal command-backed tools and capability tools.
 *
 * Must be invoked after every other category registry: pre-registered tool
 * names win over colliding command descriptors (the loop skips them).
 */
export async function registerCoreCommandAndCapabilityTools(toolRegistry: ToolRegistry): Promise<CoreCommandCapabilityReport> {
  await initializeBuiltinCommands();
  const commandToolsRegistered = registerCommandBackedTools(toolRegistry);

  {
    const capabilityRuntime = capabilityRuntimeRegistry.get();
    registerCapabilityTools(toolRegistry, capabilityRuntime, capabilityRuntime.listCapabilities());
  }

  return { commandToolsRegistered };
}

/**
 * Binds the wave-command memory consolidator shared instance.
 *
 * Mirrors the consolidator's default projectRoot resolution (`process.cwd()`).
 * Shared per-directory instance: KnowledgeGraphStore dumps the whole graph on
 * every save, so all in-process writers must share one instance.
 */
export function bindCoreMemoryConsolidator(): void {
  const memoryProjectRoot = process.cwd();
  const hasExplicitHome = Boolean(envString('ZAVORTH_HOME')?.trim());
  const memoryDir = hasExplicitHome
    ? path.join(resolveZavorthHomeDir(), 'memory')
    : path.join(memoryProjectRoot, '.zavorth', 'memory');
  bindWaveCommandMemoryConsolidator(new AutonomousMemoryConsolidationService({
    projectRoot: memoryProjectRoot,
    graphStore: getSharedKnowledgeGraphStore(memoryDir),
  }));
}

export interface ToolRuntimeSpineServices {
  telemetryRuntime: TelemetryRuntimeService;
  hookPipelineService: ToolHookPipelineService;
  memoryConsolidator: ZavorthMemoryConsolidator;
  spineDisposers: Array<() => void>;
}

/**
 * Creates the tool runtime spine services (telemetry, hook pipeline and the
 * memory consolidator) plus their ServiceRegistry disposers. The consolidator
 * is returned unregistered; the caller decides when to `register()` it after
 * the hook pipeline is published to the plugin OS surface.
 */
export function createToolRuntimeSpineServices(): ToolRuntimeSpineServices {
  const telemetryRuntime = new TelemetryRuntimeService();
  const hookPipelineService = new ToolHookPipelineService();
  const spineDisposers: Array<() => void> = [];

  if (!ServiceRegistry.has(ServiceTokens.TelemetryRuntimeService)) {
    spineDisposers.push(
      ServiceRegistry.registerDisposable(ServiceTokens.TelemetryRuntimeService, telemetryRuntime),
    );
  }
  if (!ServiceRegistry.has(ServiceTokens.ToolHookPipelineService)) {
    spineDisposers.push(
      ServiceRegistry.registerDisposable(ServiceTokens.ToolHookPipelineService, hookPipelineService),
    );
  }

  const memoryConsolidator = new ZavorthMemoryConsolidator(hookPipelineService);

  return { telemetryRuntime, hookPipelineService, memoryConsolidator, spineDisposers };
}
