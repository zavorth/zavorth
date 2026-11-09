import { asNullableRecord } from "@zavorth/normalization-core/record-coerce";
import { normalizeStringEntries } from "@zavorth/normalization-core/string-normalization";
import type { SkillStatusReport } from "../../../api/types.ts";
import { resolveAgentSkillsFilter } from "../../../lib/agents/display.ts";
import {
  currentConfigObject,
  type AgentConfigEntryTarget,
} from "../../../lib/config/config-state-model.ts";
import type { RuntimeConfigCapability } from "../../../lib/config/runtime-config-capability.ts";
import { isWorkshopSkill } from "../../../lib/skills-shared.ts";

export interface AgentConfigActionParams {
  getRuntimeConfig: () => RuntimeConfigCapability;
  getReport: () => SkillStatusReport | null;
  canUpdate: (agentId: string) => boolean;
  onPrimaryChanged: () => void;
}

export class SovereignAgentConfigActionsEngine {
  public constructor(private readonly actionDependencies: AgentConfigActionParams) {}

  private mutateEntry(
    agentIdentifier: string,
    ensureTargetExists: boolean,
    mutationFn: (configHandle: RuntimeConfigCapability, targetEntry: AgentConfigEntryTarget) => void,
  ): boolean {
    if (!this.actionDependencies.canUpdate(agentIdentifier)) {
      return false;
    }

    const currentConfig = this.actionDependencies.getRuntimeConfig();
    const configTarget = currentConfig.agentEntry(agentIdentifier, { ensure: ensureTargetExists });
    if (configTarget) {
      mutationFn(currentConfig, configTarget);
    }
    return true;
  }

  private stageToolsSetting(
    agentIdentifier: string,
    toolSettingsRecord: Record<string, unknown>,
    mustEnsure: boolean,
  ): void {
    this.mutateEntry(agentIdentifier, mustEnsure, (config, target) => {
      for (const [key, val] of Object.entries(toolSettingsRecord)) {
        this.writeConfigValue(config, [...target.path, "tools", key], val);
      }
    });
  }

  private writeConfigValue(
    configHandle: RuntimeConfigCapability,
    pathElements: Array<string | number>,
    assignedValue: unknown,
  ): void {
    if (assignedValue === undefined) {
      configHandle.removeFormValue(pathElements);
    } else {
      configHandle.patchForm(pathElements, assignedValue);
    }
  }

  private constructModelDescriptor(
    primaryModel: string | null,
    fallbackList: unknown[] | null,
  ): unknown {
    if (!primaryModel && !fallbackList) {
      return undefined;
    }
    if (primaryModel && fallbackList) {
      return { primary: primaryModel, fallbacks: fallbackList };
    }
    return primaryModel || { fallbacks: fallbackList };
  }

  private extractExistingModelParts(rawModelConfig: unknown): {
    primary: string | null;
    fallbacks: unknown[] | null;
  } {
    if (typeof rawModelConfig === "string") {
      return { primary: rawModelConfig.trim() || null, fallbacks: null };
    }
    const record = asNullableRecord(rawModelConfig);
    return {
      primary: typeof record?.primary === "string" ? record.primary.trim() || null : null,
      fallbacks: Array.isArray(record?.fallbacks) ? record.fallbacks : null,
    };
  }

  public get models() {
    return {
      onModelChange: (agentId: string, modelId: string | null) => {
        const wasAllowed = this.mutateEntry(agentId, Boolean(modelId), (config, target) => {
          const parts = this.extractExistingModelParts(target.entry.model);
          const computedModel = this.constructModelDescriptor(modelId, parts.fallbacks);
          this.writeConfigValue(config, [...target.path, "model"], computedModel);
        });
        if (wasAllowed) {
          this.actionDependencies.onPrimaryChanged();
        }
      },
      onDecisionModelChange: (agentId: string, modelId: string | null) => {
        this.mutateEntry(agentId, modelId !== null, (config, target) => {
          this.writeConfigValue(
            config,
            [...target.path, "decisionModel"],
            modelId ?? undefined,
          );
        });
      },
      onModelFallbacksChange: (agentId: string, fallbacks: string[]) => {
        this.mutateEntry(agentId, true, (config, target) => {
          const parts = this.extractExistingModelParts(target.entry.model);
          const normalized = normalizeStringEntries(fallbacks);
          const computedModel = this.constructModelDescriptor(parts.primary, normalized);
          this.writeConfigValue(config, [...target.path, "model"], computedModel);
        });
      },
    };
  }

  public get tools() {
    return {
      onProfileChange: (agentId: string, profile: string | null, clearAllow: boolean) => {
        this.stageToolsSetting(
          agentId,
          {
            profile: profile || undefined,
            ...(clearAllow ? { allow: undefined } : {})
          },
          Boolean(profile || clearAllow),
        );
      },
      onOverridesChange: (agentId: string, alsoAllow: string[], deny: string[]) => {
        this.stageToolsSetting(
          agentId,
          {
            alsoAllow: alsoAllow.length ? alsoAllow : undefined,
            deny: deny.length ? deny : undefined,
          },
          alsoAllow.length > 0 || deny.length > 0,
        );
      },
    };
  }

  public get skills() {
    return {
      onToggle: (agentId: string, skillName: string, enabled: boolean) => {
        this.mutateEntry(agentId, true, (config, target) => {
          const trimmedSkill = skillName.trim();
          if (!trimmedSkill) {
            return;
          }

          const targetSkillsPath = [...target.path, "skills"];
          const currentFilter = resolveAgentSkillsFilter(
            currentConfigObject(config.state),
            agentId,
          );
          const statusReport = this.actionDependencies.getReport();

          const activeSkillsSet = new Set(
            currentFilter ??
              statusReport?.agentSkillFilter ??
              statusReport?.skills
                .filter((candidate) => candidate.name && !isWorkshopSkill(candidate))
                .map((candidate) => candidate.name) ??
              [],
          );

          if (enabled) {
            activeSkillsSet.add(trimmedSkill);
          } else {
            activeSkillsSet.delete(trimmedSkill);
          }

          this.writeConfigValue(config, targetSkillsPath, [...activeSkillsSet]);
        });
      },
      onDisableAll: (agentId: string) => {
        this.mutateEntry(agentId, true, (config, target) => {
          this.writeConfigValue(config, [...target.path, "skills"], []);
        });
      },
    };
  }
}

export function createAgentConfigActions(
  params: AgentConfigActionParams,
): SovereignAgentConfigActionsEngine {
  return new SovereignAgentConfigActionsEngine(params);
}
