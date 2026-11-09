import type * as _Contracts from "../../domains/agents/tools-skills/AgentToolsSkillsContracts.ts";
import * as _Service from "../../domains/agents/tools-skills/AgentSkillsService.ts";

export type AgentSkillsState = _Contracts.AgentSkillsState;
export const createAgentSkillsReader = _Service.createAgentSkillsReader;
export const createAgentSkillsReset = _Service.createAgentSkillsReset;
