import type { AgentExecutionTask } from './AgentExecutionTask';
import type { OrbSkin } from '../../../../../../packages/mascot-engine/src/index';

export type PillKind = 'agent' | 'subagent' | 'tool';

export interface PillAction {
  type: 'focus-task';
  taskId: string;
}

export interface PillSpec {
  /** Stable identity: encodes origin (task/step/agent) so caches can diff. */
  id: string;
  label: string;
  kind: PillKind;
  /** Explicit color override; omit to inherit the skin deck family. */
  color?: string;
  /** Optional icon path data; falls back to the kind's default glyph. */
  icon?: string;
  action?: PillAction;
}

export interface EcosystemAgentDescriptor {
  id: string;
  label: string;
}

/** Resolves a pill's accent: explicit spec color wins, else the deck glow. */
export function resolvePillColor(spec: PillSpec, skinDeck: OrbSkin): string {
  return spec.color ?? skinDeck.glow;
}

/**
 * Declarative session pill catalog.
 *
 * Three families, in order: real subagents (identity pills, one per task),
 * tools in execution (one pill per running task's active step), and ecosystem
 * agent placeholders (Gateway/MCP) when the caller has data for them.
 */
export function buildSessionPillCatalog(
  tasks: readonly AgentExecutionTask[],
  focusedTaskId: string,
  ecosystemAgents: readonly EcosystemAgentDescriptor[] = [],
): PillSpec[] {
  const subagentPills: PillSpec[] = tasks
    .filter((task) => task.id !== focusedTaskId)
    .map((task) => ({
      id: `task:${task.id}`,
      label: task.name,
      kind: 'subagent',
      color: task.color,
      action: { type: 'focus-task', taskId: task.id },
    }));

  const toolPills: PillSpec[] = tasks
    .filter((task) => task.isActive() && task.steps.length > 0)
    .map((task) => ({
      id: `step:${task.id}:${task.steps.length}`,
      label: task.steps[task.steps.length - 1],
      kind: 'tool',
      action: { type: 'focus-task', taskId: task.id },
    }));

  const ecosystemPills: PillSpec[] = ecosystemAgents.map((agent) => ({
    id: `agent:${agent.id}`,
    label: agent.label,
    kind: 'agent',
  }));

  return [...subagentPills, ...toolPills, ...ecosystemPills];
}
