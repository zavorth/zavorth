import { normalizeOptionalString } from "zavorth/plugin-sdk/string-coerce-runtime";
import type { AgentsListResult } from "../../../../../extensions/workboard/browser/api/types.ts";
import { t } from "../../../../../extensions/workboard/browser/i18n/index.ts";
import { listSelectableAgents } from "../../../../../extensions/workboard/browser/lib/agents/display.ts";
import type { WorkboardCard, WorkboardUiState } from "../../../../../extensions/workboard/browser/lib/workboard/types.ts";

export type WorkboardAgentsList = Pick<AgentsListResult, "defaultId" | "agents">;
export type WorkboardAgentRow = AgentsListResult["agents"][number];
export interface SovereignConfiguredAgentOption {
  readonly id: string;
  readonly label: string;
  readonly isDefault: boolean;
}
export interface SovereignAgentFilterOption {
  readonly id: WorkboardUiState["agentFilter"];
  readonly label: string;
  readonly description?: string;
}

export class WorkboardAgentFilterCoordinator {
  public static resolveAgentDisplayName(agentRecord: WorkboardAgentRow | undefined, fallbackLabel: string): string {
    return agentRecord?.name ?? agentRecord?.identity?.name ?? agentRecord?.id ?? fallbackLabel;
  }

  public static locateCardAgent(cardEntity: WorkboardCard, registry: WorkboardAgentsList | null): WorkboardAgentRow | undefined {
    const extractedIdentifier = cardEntity.agentId?.trim() || registry?.defaultId || "";
    return extractedIdentifier ? registry?.agents.find((candidate) => candidate.id === extractedIdentifier) : undefined;
  }

  public static resolveCardAgentLabel(cardEntity: WorkboardCard, registry: WorkboardAgentsList | null): string {
    const fallbackText = cardEntity.agentId?.trim() || t("workboard.defaultAgent");
    return this.resolveAgentDisplayName(this.locateCardAgent(cardEntity, registry), fallbackText);
  }

  public static matchesAgentFilter(cardEntity: WorkboardCard, targetFilter: WorkboardUiState["agentFilter"]): boolean {
    if (targetFilter === "all") {
      return true;
    }
    const explicitId = cardEntity.agentId?.trim();
    if (targetFilter === "default") {
      return !explicitId;
    }
    return explicitId === targetFilter;
  }

  public static matchesAgentScope(
    cardEntity: Pick<WorkboardCard, "agentId">,
    fallbackDefaultAgentId: string | null | undefined,
    filteredAgentId: string | null | undefined,
  ): boolean {
    if (!filteredAgentId) {
      return true;
    }
    const explicitId = cardEntity.agentId?.trim();
    return explicitId === filteredAgentId || (!explicitId && fallbackDefaultAgentId === filteredAgentId);
  }

  public static assembleConfiguredAgentOptions(registry: WorkboardAgentsList | null): SovereignConfiguredAgentOption[] {
    const registeredUniqueIds = new Set<string>();
    const activeDefaultIdentifier = normalizeOptionalString(registry?.defaultId) ?? "";
    const optionsResult: SovereignConfiguredAgentOption[] = [];

    for (const record of registry?.agents ?? []) {
      const sanitizedId = normalizeOptionalString(record.id) ?? "";
      if (!sanitizedId || registeredUniqueIds.has(sanitizedId)) {
        continue;
      }
      registeredUniqueIds.add(sanitizedId);
      optionsResult.push({
        id: sanitizedId,
        label: this.resolveAgentDisplayName(record, sanitizedId),
        isDefault: Boolean(activeDefaultIdentifier && sanitizedId === activeDefaultIdentifier),
      });
    }
    return optionsResult;
  }

  public static assembleAgentFilterOptions(
    registry: WorkboardAgentsList | null,
    activeCards: readonly WorkboardCard[],
  ): SovereignAgentFilterOption[] {
    const configuredAgentList = this.assembleConfiguredAgentOptions(registry);
    const knownConfiguredIdSet = new Set(configuredAgentList.map((a) => a.id));
    const dynamicUnconfiguredCardAgentIds = [
      ...new Set(
        activeCards
          .map((card) => normalizeOptionalString(card.agentId) ?? "")
          .filter((id) => id && !knownConfiguredIdSet.has(id)),
      ),
    ].toSorted((a, b) => a.localeCompare(b));

    const defaultAgentLabelResolved =
      configuredAgentList.find((agent) => agent.isDefault)?.label ?? t("workboard.defaultAgent");

    const optionItems: SovereignAgentFilterOption[] = [
      { id: "all", label: t("workboard.allAgents") },
      {
        id: "default",
        label: t("workboard.agentFilterUnassigned", { agent: defaultAgentLabelResolved }),
        description: t("workboard.agentFilterUnassignedHelp"),
      },
    ];

    for (const item of configuredAgentList) {
      optionItems.push({
        id: item.id,
        label: item.isDefault ? t("workboard.agentFilterConfiguredDefault", { agent: item.label }) : item.label,
        ...(item.isDefault ? { description: t("workboard.agentFilterConfiguredDefaultHelp") } : {}),
      });
    }

    for (const dynamicId of dynamicUnconfiguredCardAgentIds) {
      optionItems.push({ id: dynamicId, label: t("workboard.agentCurrentUnconfigured", { agent: dynamicId }) });
    }

    return optionItems;
  }

  public static assembleAssignableAgentPickerOptions(
    registry: WorkboardAgentsList | null,
    currentAssignedAgentId: string,
    defaultAgentId = registry?.defaultId ?? "",
  ) {
    const eligibleAgentsList = registry ? { ...registry, agents: listSelectableAgents(registry.agents) } : null;
    const configuredAgentList = this.assembleConfiguredAgentOptions(eligibleAgentsList);
    const sanitizedCurrentId = normalizeOptionalString(currentAssignedAgentId) ?? "";
    const isCurrentSystemDesignated = registry?.agents.some(
      (agent) => agent.id === sanitizedCurrentId && agent.kind === "system",
    );
    const isCurrentPresentInOptions = sanitizedCurrentId
      ? configuredAgentList.some((agent) => agent.id === sanitizedCurrentId) || isCurrentSystemDesignated
      : true;

    const defaultAgentLabelResolved =
      configuredAgentList.find((agent) => agent.isDefault)?.label ?? t("workboard.defaultAgent");

    const baseEntries = [
      { id: "", label: t("workboard.agentFilterUnassigned", { agent: defaultAgentLabelResolved }) },
      ...configuredAgentList.map((agent) => ({
        id: agent.id,
        label: agent.isDefault ? t("workboard.agentFilterConfiguredDefault", { agent: agent.label }) : agent.label,
      })),
      ...(isCurrentPresentInOptions
        ? []
        : [{ id: sanitizedCurrentId, label: t("workboard.agentCurrentUnconfigured", { agent: sanitizedCurrentId }) }]),
    ];

    return baseEntries.map((entry) => {
      const targetId = entry.id || defaultAgentId;
      const agentObject = registry?.agents.find((candidate) => candidate.id === targetId);
      return {
        value: entry.id,
        label: this.resolveAgentDisplayName(agentObject, entry.id ? entry.label : defaultAgentId || entry.label),
        badge: !entry.id && defaultAgentId ? t("workboard.defaultAgentBadge") : undefined,
        agent: targetId ? (agentObject ?? { id: targetId }) : undefined,
        icon: targetId ? undefined : ("bot" as const),
      };
    });
  }

  public static sanitizeActiveAgentFilter(
    selectableOptions: readonly SovereignAgentFilterOption[],
    candidateFilter: WorkboardUiState["agentFilter"],
  ): WorkboardUiState["agentFilter"] {
    return selectableOptions.some((opt) => opt.id === candidateFilter) ? candidateFilter : "all";
  }
}
