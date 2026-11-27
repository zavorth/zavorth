import type { AgentRoleKind, TaskLifecycleState } from './types';

export interface AgentExecutionTaskProps {
  id: string;
  name: string;
  state: TaskLifecycleState;
  color: string;
  steps: string[];
  source?: 'harness' | 'subagent' | 'user';
  role?: string;
  statusText?: string;
  details?: string;
  roleKind?: AgentRoleKind;
}

export class AgentExecutionTask {
  readonly id: string;
  readonly name: string;
  readonly state: TaskLifecycleState;
  readonly color: string;
  readonly steps: readonly string[];
  readonly source: 'harness' | 'subagent' | 'user';
  readonly role?: string;
  readonly statusText?: string;
  readonly details?: string;
  readonly roleKind: AgentRoleKind;

  constructor(props: AgentExecutionTaskProps) {
    this.id = props.id;
    this.name = props.name;
    this.state = props.state;
    this.color = props.color;
    this.steps = Object.freeze([...props.steps]);
    this.source = props.source ?? 'harness';
    this.role = props.role;
    this.statusText = props.statusText;
    this.details = props.details;
    this.roleKind = props.roleKind ?? (props.source === 'subagent' ? 'subagent' : 'orchestrator');
  }

  withState(state: TaskLifecycleState, statusText?: string): AgentExecutionTask {
    return new AgentExecutionTask({
      ...this,
      steps: [...this.steps],
      state,
      statusText: statusText ?? this.statusText,
    });
  }

  withAppendedStep(step: string): AgentExecutionTask {
    return new AgentExecutionTask({
      ...this,
      steps: [...this.steps, step],
    });
  }

  withDetails(details: string): AgentExecutionTask {
    return new AgentExecutionTask({
      ...this,
      steps: [...this.steps],
      details,
    });
  }

  isActive(): boolean {
    return this.state === 'running';
  }

  isTerminal(): boolean {
    return this.state === 'finished' || this.state === 'error';
  }
}
