import type { AgentsListResult as AgentsListContract } from "../../api/types.ts";
import type { WorkboardCard as CardContract, WorkboardUiState as UiStateContract } from "../../lib/workboard/types.ts";
import * as AgentDomain from "../../../../../ui/src/domains/workboard/filtering/WorkboardAgentFilterCoordinator.ts";

export type WorkboardAgentsList = AgentDomain.WorkboardAgentsList;
export type WorkboardAgentRow = AgentDomain.WorkboardAgentRow;

export const agentDisplayName = (agent: AgentDomain.WorkboardAgentRow | undefined, fallback: string): string =>
  AgentDomain.WorkboardAgentFilterCoordinator.resolveAgentDisplayName(agent, fallback);

export const findCardAgent = (card: CardContract, agentsList: AgentDomain.WorkboardAgentsList | null) =>
  AgentDomain.WorkboardAgentFilterCoordinator.locateCardAgent(card, agentsList);

export const cardAgentLabel = (card: CardContract, agentsList: AgentDomain.WorkboardAgentsList | null): string =>
  AgentDomain.WorkboardAgentFilterCoordinator.resolveCardAgentLabel(card, agentsList);

export const matchesAgentFilter = (card: CardContract, filter: UiStateContract["agentFilter"]): boolean =>
  AgentDomain.WorkboardAgentFilterCoordinator.matchesAgentFilter(card, filter);

export const matchesAgentScope = (
  card: Pick<CardContract, "agentId">,
  defaultAgentIdentifier: string | null | undefined,
  targetAgentIdentifier: string | null | undefined,
): boolean => AgentDomain.WorkboardAgentFilterCoordinator.matchesAgentScope(card, defaultAgentIdentifier, targetAgentIdentifier);

export const buildAgentFilterOptions = (agentsList: AgentDomain.WorkboardAgentsList | null, cards: readonly CardContract[]) =>
  AgentDomain.WorkboardAgentFilterCoordinator.assembleAgentFilterOptions(agentsList, cards);

export const buildAssignableAgentPickerOptions = (
  agentsList: AgentDomain.WorkboardAgentsList | null,
  activeSelectedAgentId: string,
  configuredDefaultId = agentsList?.defaultId ?? "",
) => AgentDomain.WorkboardAgentFilterCoordinator.assembleAssignableAgentPickerOptions(agentsList, activeSelectedAgentId, configuredDefaultId);

export const normalizeActiveAgentFilter = (
  options: readonly AgentDomain.SovereignAgentFilterOption[],
  filter: UiStateContract["agentFilter"],
): UiStateContract["agentFilter"] => AgentDomain.WorkboardAgentFilterCoordinator.sanitizeActiveAgentFilter(options, filter);
