import type { EffortLevel } from './effort-level';
import type { ModelClass } from './model-class';

/**
 * How an effort level is routed through the runtime: which model classes do
 * the work, which orchestration features are allowed, and why.
 */
export interface EffortRouting {
  readonly workerModelClass: ModelClass;
  readonly synthesisModelClass: ModelClass;
  readonly dynamicWorkflows: boolean;
  readonly agentTeams: boolean;
  readonly subagents: boolean;
  readonly reason: string;
}

/** The routing table of every canonical effort level. */
export const EFFORT_ROUTINGS: Readonly<Record<EffortLevel, EffortRouting>> = {
  low: {
    workerModelClass: 'cheap',
    synthesisModelClass: 'standard',
    dynamicWorkflows: false,
    agentTeams: false,
    subagents: false,
    reason: 'Use low effort for short answers, summaries and cheap first passes.',
  },
  standard: {
    workerModelClass: 'cheap',
    synthesisModelClass: 'standard',
    dynamicWorkflows: false,
    agentTeams: false,
    subagents: true,
    reason: 'Use standard effort for normal daily tasks with bounded tool use.',
  },
  high: {
    workerModelClass: 'standard',
    synthesisModelClass: 'premium',
    dynamicWorkflows: false,
    agentTeams: true,
    subagents: true,
    reason: 'Use high effort for deeper review, coding and multi-step synthesis.',
  },
  'ultra-code': {
    workerModelClass: 'cheap',
    synthesisModelClass: 'premium',
    dynamicWorkflows: true,
    agentTeams: true,
    subagents: true,
    reason:
      'Use ultra-code for wide repository work: cheap fanout, governed synthesis and explicit budget.',
  },
};

/**
 * Returns the routing of an effort level.
 *
 * @param level - The canonical effort level.
 * @returns The routing table entry of that level.
 */
export function getEffortRouting(level: EffortLevel): EffortRouting {
  return EFFORT_ROUTINGS[level];
}

/** The operational summary of every canonical effort level. */
export const EFFORT_REASONING_SUMMARIES: Readonly<Record<EffortLevel, string>> = {
  low: 'Short planning, minimal tool use and cheap model routing.',
  standard: 'Balanced planning, normal tool use and bounded subagent routing.',
  high: 'Deeper planning, agent-team review and premium synthesis behind approval.',
  'ultra-code':
    'Wide parallel evidence gathering with cheap workers and governed final synthesis.',
};

/**
 * Returns the operational summary of an effort level.
 *
 * @param level - The canonical effort level.
 * @returns The one-line summary that describes how the level operates.
 */
export function getEffortReasoningSummary(level: EffortLevel): string {
  return EFFORT_REASONING_SUMMARIES[level];
}
