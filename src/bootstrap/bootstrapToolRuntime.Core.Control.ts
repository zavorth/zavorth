/**
 * Core.Control bootstrap slice — production wiring for the native
 * agent-control tool trio (process.control / terminal.session / action.audit).
 *
 * Builds the agent-control chain once per process (lazy singleton): turn
 * control (boot-scoped SQLite), the workspace registry (fail-closed until a
 * session is bound), the physical preemptor, the event bus with its durable
 * WAL journal under data/runtime/agent-control, and the jailed terminal
 * runtime. The trio is registered through ZavorthToolAdapter; security
 * metadata resolves explicitly from the native tool security catalog by
 * tool name (process.control / terminal.session require confirmation;
 * action.audit is read-only).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthToolAdapter } from '../domain/ecosystem/tools/ZavorthToolAdapter.js';
import { AgentTurnControl } from '../domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../domain/agent-control/SqliteTurnControlStore.js';
import { AgentControlEventBus } from '../domain/agent-control/AgentControlEventBus.js';
import { SqliteEventJournal } from '../domain/agent-control/SqliteEventJournal.js';
import { WorkspaceRegistry } from '../domain/workspace/index.js';
import { createNativeControlTools } from '../domain/agent-control/index.js';
import { PhysicalProcessPreemptor } from '../infrastructure/execution/PhysicalProcessPreemptor.js';
import { RuntimeEventBusBridge } from '../infrastructure/execution/RuntimeEventBusBridge.js';
import { WorkspaceBoundTerminalRuntime } from '../infrastructure/execution/WorkspaceBoundTerminalRuntime.js';
import { WorkspaceCommandBarrierAdmitter } from '../domain/ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';
import { config as runtimeConfig } from '../config/index.js';
import { BoardTool } from '../domain/ecosystem/tools/BoardTool.js';
import { DashboardPinTool } from '../domain/ecosystem/tools/DashboardPinTool.js';
import { SurfaceWidgetStore } from '../domain/surface/widgets/SurfaceWidgetStore.js';

export interface CoreControlToolChain {
  control: AgentTurnControl;
  registry: WorkspaceRegistry;
  preemptor: PhysicalProcessPreemptor;
  eventBus: AgentControlEventBus;
  journal: SqliteEventJournal;
  runtime: WorkspaceBoundTerminalRuntime;
}

let controlChain: CoreControlToolChain | null = null;

/** Builds (once) the agent-control execution chain backing the native tools. */
export function getCoreControlToolChain(): CoreControlToolChain {
  if (controlChain) {
    return controlChain;
  }
  const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
  const control = new AgentTurnControl(store);
  const registry = new WorkspaceRegistry();
  const preemptor = new PhysicalProcessPreemptor();

  const eventBus = new AgentControlEventBus();
  const dataDir = path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime', 'agent-control');
  fs.mkdirSync(dataDir, { recursive: true });
  const journal = new SqliteEventJournal({ dbPath: path.join(dataDir, 'events.db') });
  eventBus.attachJournal(journal);
  const bridge = new RuntimeEventBusBridge({ bus: eventBus });

  const runtime = new WorkspaceBoundTerminalRuntime({
    registry,
    barrier: control.barrier,
    preemptor,
    events: bridge,
    escapeAdmitter: new WorkspaceCommandBarrierAdmitter(control),
  });

  controlChain = { control, registry, preemptor, eventBus, journal, runtime };
  return controlChain;
}

/** Resets the cached chain (test isolation helper; production never calls this). */
export function resetCoreControlToolChainForTests(): void {
  controlChain = null;
}

/**
 * Registers the native agent-control trio into the canonical tool registry.
 * Security metadata (requiresConfirmation, defaultRisk, capabilities)
 * resolves explicitly from the native tool security catalog by tool name.
 */
export function registerCoreControlTools(toolRegistry: ToolRegistry): void {
  const chain = getCoreControlToolChain();
  const tools = createNativeControlTools({
    control: chain.control,
    registry: chain.registry,
    preemptor: chain.preemptor,
    runtime: chain.runtime,
    journal: chain.journal,
  });

  toolRegistry.register(new ZavorthToolAdapter(tools.processControlTool));
  toolRegistry.register(new ZavorthToolAdapter(tools.terminalSessionTool));
  toolRegistry.register(new ZavorthToolAdapter(tools.actionAuditTool));

  // Board and dashboard widget tools: the agent's universal board and
  // pinned-widget capabilities, backed by the shared surface widget store.
  const boardWidgetStore = new SurfaceWidgetStore({});
  toolRegistry.register(new BoardTool({ widgetStore: boardWidgetStore, sessionId: 'default-session' }), undefined);
  toolRegistry.register(new DashboardPinTool(boardWidgetStore), undefined);
}
