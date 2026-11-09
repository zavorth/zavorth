import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { SkillStatusReport } from "../../../api/types.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { t } from "../../../i18n/index.ts";
import type { RuntimeConfigCapability } from "../../../lib/config/runtime-config-capability.ts";
import { loadSkillStatusReport } from "../../../lib/skills/status-report.ts";
import type { AgentSkillsReadRecord, AgentSkillsState } from "./AgentToolsSkillsContracts.ts";

export function createAgentSkillsReader(reactiveSkillsState: AgentSkillsState) {
  let activeReadPromise: AgentSkillsReadRecord["result"] | null = null;

  return {
    refresh(targetAgentId: string) {
      if (!reactiveSkillsState.client || !reactiveSkillsState.connected || activeReadPromise) {
        return;
      }
      const ongoingReportPromise = readAgentSkills(reactiveSkillsState, targetAgentId);
      activeReadPromise = ongoingReportPromise;
      reactiveSkillsState.agentSkillsRead = { agentId: targetAgentId, result: ongoingReportPromise };

      void ongoingReportPromise
        .finally(() => {
          if (activeReadPromise === ongoingReportPromise) {
            activeReadPromise = null;
          }
        })
        .catch(() => {});
    },
    reset() {
      activeReadPromise = null;
      reactiveSkillsState.agentSkillsRead = null;
    },
  };
}

export async function readAgentSkills(
  reactiveSkillsState: AgentSkillsState,
  targetAgentId: string,
): Promise<SkillStatusReport | undefined> {
  const currentBrowserClient = reactiveSkillsState.client;
  if (!currentBrowserClient || !reactiveSkillsState.connected) {
    return undefined;
  }
  const baselineRequestGeneration = reactiveSkillsState.requestGeneration;
  const isRequestStillCurrent = () =>
    reactiveSkillsState.client === currentBrowserClient &&
    reactiveSkillsState.connected &&
    reactiveSkillsState.requestGeneration === baselineRequestGeneration;

  const acquiredReport = await loadSkillStatusReport(currentBrowserClient, targetAgentId);
  if (!isRequestStillCurrent()) {
    return undefined;
  }

  if (acquiredReport) {
    reactiveSkillsState.agentSkillsReport = acquiredReport;
    reactiveSkillsState.agentSkillsAgentId = targetAgentId;
  }
  return acquiredReport;
}

export async function clearAgentSkillFilter(
  runtimeConfigManager: RuntimeConfigCapability,
  targetAgentId: string,
  canDispatchOperation: () => boolean = () => true,
): Promise<boolean> {
  const targetEntryDescriptor = runtimeConfigManager.agentEntry(targetAgentId);
  if (!targetEntryDescriptor || !Array.isArray(targetEntryDescriptor.entry.skills) || !canDispatchOperation()) {
    return false;
  }
  const configEntryKey = targetEntryDescriptor.path[2];
  if (typeof configEntryKey !== "string") {
    return false;
  }
  return runtimeConfigManager.patch({
    raw: {
      agents: {
        entries: {
          [configEntryKey]: { skills: null },
        },
      },
    },
    note: "Reset agent skills to inherited defaults",
    replacePaths: [`agents.entries.${configEntryKey}.skills`],
    canDispatch: canDispatchOperation,
  });
}

export function createAgentSkillsReset(resetOptions: {
  state: AgentSkillsState;
  context: Pick<ApplicationContext, "agents" | "runtimeConfig">;
  canReset: () => boolean;
  isCurrent: (
    client: GatewayBrowserClient,
    generation: number,
    agentId: string,
    agents: ApplicationContext["agents"],
  ) => boolean;
  onUpdated: (agentId: string) => void;
  retired: () => Promise<void>;
}) {
  return {
    clear(targetAgentId: string) {
      if (!resetOptions.canReset()) {
        return undefined;
      }
      const { state: skillsState, context: applicationContext } = resetOptions;
      const gatewayClient = skillsState.client;
      const currentGenerationIndex = skillsState.requestGeneration;
      const agentsAuthority = applicationContext.agents;
      const runtimeConfigManager = applicationContext.runtimeConfig;

      if (!gatewayClient) {
        return undefined;
      }

      const verifyDispatchPermitted = () =>
        applicationContext.runtimeConfig === runtimeConfigManager &&
        resetOptions.isCurrent(gatewayClient, currentGenerationIndex, targetAgentId, agentsAuthority) &&
        resetOptions.canReset();

      if (!verifyDispatchPermitted()) {
        return undefined;
      }

      const retirementSignalPromise = resetOptions.retired();
      const patchOperationPromise = clearAgentSkillFilter(
        runtimeConfigManager,
        targetAgentId,
        verifyDispatchPermitted,
      ).then((hasUpdatedSuccessfully) => {
        if (!verifyDispatchPermitted()) {
          return;
        }
        if (!hasUpdatedSuccessfully) {
          throw new Error(runtimeConfigManager.state.lastError ?? t("agents.skillsPanel.updateError"));
        }
        resetOptions.onUpdated(targetAgentId);
      });

      return Promise.race([patchOperationPromise, retirementSignalPromise]);
    },
  };
}
