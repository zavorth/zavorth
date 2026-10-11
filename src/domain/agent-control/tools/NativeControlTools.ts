/**
 * NativeControlTools — convenience assembly for the native agent-control
 * tools (Fase W4+ trio): builds the three IZavorthTool instances with the
 * default canonical wiring (barrier admission, canonical containment,
 * durable journal) so runners can inject them without coupling to the
 * internal construction details.
 */

import type { AgentTurnControl } from '../AgentTurnControl.js';
import type { SqliteEventJournal } from '../SqliteEventJournal.js';
import type { PhysicalProcessPreemptor } from '../../../infrastructure/execution/PhysicalProcessPreemptor.js';
import type { WorkspaceBoundTerminalRuntime } from '../../../infrastructure/execution/WorkspaceBoundTerminalRuntime.js';
import type { WorkspaceRegistry } from '../../workspace/index.js';
import { SandboxedPathEnforcer } from '../../workspace/index.js';
import { WorkspaceCommandBarrierAdmitter } from '../../ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';
import { ProcessControlTool } from './ProcessControlTool.js';
import { TerminalSessionTool } from './TerminalSessionTool.js';
import { ActionAuditTool } from './ActionAuditTool.js';

export interface NativeControlToolsOptions {
  /** Turn control supplying the shared barrier and the escape admitter. */
  control: AgentTurnControl;
  /** Session bindings for the enforcer and the jailed runtime. */
  registry: WorkspaceRegistry;
  preemptor: PhysicalProcessPreemptor;
  runtime: WorkspaceBoundTerminalRuntime;
  /** Durable journal backing the audit tool. */
  journal: SqliteEventJournal;
  /** Optional pre-built enforcer; defaults to one bound to the control's barrier admitter. */
  enforcer?: SandboxedPathEnforcer;
}

export interface NativeControlTools {
  enforcer: SandboxedPathEnforcer;
  processControlTool: ProcessControlTool;
  terminalSessionTool: TerminalSessionTool;
  actionAuditTool: ActionAuditTool;
}

/** Assembles the native control tool trio with the default canonical wiring. */
export function createNativeControlTools(options: NativeControlToolsOptions): NativeControlTools {
  const enforcer = options.enforcer ?? new SandboxedPathEnforcer({
    registry: options.registry,
    escapeAdmitter: new WorkspaceCommandBarrierAdmitter(options.control),
  });
  return {
    enforcer,
    processControlTool: new ProcessControlTool({
      barrier: options.control.barrier,
      preemptor: options.preemptor,
    }),
    terminalSessionTool: new TerminalSessionTool({
      enforcer,
      runtime: options.runtime,
      preemptor: options.preemptor,
    }),
    actionAuditTool: new ActionAuditTool({ journal: options.journal }),
  };
}
