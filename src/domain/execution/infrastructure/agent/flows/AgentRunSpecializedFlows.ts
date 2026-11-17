import { installAgentRunPlanningFlows } from './AgentRunPlanningFlows.js';

export function installAgentRunSpecializedFlows(AgentRunServiceClass: { prototype: Record<string, any> }): void { // eslint-disable-line @typescript-eslint/no-explicit-any
  installAgentRunPlanningFlows(AgentRunServiceClass);
}
