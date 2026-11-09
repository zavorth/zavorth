import { normalizeLowercaseStringOrEmpty } from "@zavorth/normalization-core/string-coerce";
import { normalizeStringEntries } from "@zavorth/normalization-core/string-normalization";
import {
  Errored,
  For,
  Loading,
  Show,
  action,
  createDeferred,
  createMemo,
  createOptimistic,
  createSignal,
  isPending,
  latest,
  onSettled,
  refresh,
} from "solid-js";
import type { SkillStatusReport } from "../../../api/types.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import {
  SettingsSection,
  SettingsRow,
  SettingsToggle,
  SettingsEmpty,
} from "../../../components/solid/settings-ui.tsx";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { resolveAgentConfig } from "../../../lib/agents/display.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { groupSkills } from "../../../lib/skills-grouping.ts";
import {
  computeSkillMissing,
  computeSkillReasons,
  isWorkshopSkill,
} from "../../../lib/skills-shared.ts";
import { SkillStatusChips } from "../../../pages/skills/skill-status.tsx";
import type { AgentsPageView } from "../../../pages/agents/agents-page-state.ts";
import { AgentPanelAction, type AgentConfigState } from "../../../pages/agents/panel-ui.tsx";

registerSettingsEnglish();

export type AgentSkillsProps = AgentConfigState &
  AgentsPageView["agentSkills"] &
  Pick<AgentsPageView, "readData"> & {
    agentId: string;
    configForm: Record<string, unknown> | null;
    canPatchConfig: boolean;
  };

export function AgentSkillsPanelComponent(componentParameters: AgentSkillsProps) {
  const currentIssuedRead = createMemo(() => componentParameters.readData().agentSkillsRead);
  const currentCachedReport = createMemo(() =>
    componentParameters.readData().agentSkillsAgentId === componentParameters.agentId
      ? componentParameters.readData().agentSkillsReport
      : null,
  );
  const activeScopeIdentifier = createMemo(
    () => `${componentParameters.agentId}:${componentParameters.readData().requestGeneration}`,
  );

  return (
    <Show when={activeScopeIdentifier()} keyed>
      {(capturedScope) => {
        const deferredReportOutcome = createDeferred<
          { report: SkillStatusReport | null; error?: string } | undefined
        >(
          async () => {
            const activeRead = currentIssuedRead();
            const fallbackReport = currentCachedReport();
            try {
              return {
                report:
                  activeRead?.agentId === componentParameters.agentId
                    ? ((await activeRead.result) ?? fallbackReport)
                    : fallbackReport,
              };
            } catch (readError) {
              return { report: fallbackReport, error: formatUiError(readError) };
            }
          },
          { loadingValue: undefined },
        );

        const isReportPending = createMemo(
          () => deferredReportOutcome() === undefined || isPending(deferredReportOutcome),
        );
        const resolvedAgentConfiguration = createMemo(() =>
          resolveAgentConfig(componentParameters.configForm, componentParameters.agentId),
        );

        const [isExplicitlyConfigured, setExplicitlyConfigured] = createOptimistic(() =>
          Array.isArray(resolvedAgentConfiguration().entry?.skills),
        );
        const [isResetOperationInProgress, setResetOperationInProgress] = createOptimistic(false);
        const [activeCommandState, setActiveCommandState] = createSignal<{ completion: Promise<void> } | null>(null);

        const resolvedAllowlistEntries = createMemo(() => {
          const declaredSkills = isExplicitlyConfigured()
            ? resolvedAgentConfiguration().entry?.skills
            : resolvedAgentConfiguration().defaults?.skills;
          return Array.isArray(declaredSkills) ? normalizeStringEntries(declaredSkills) : undefined;
        });

        const resetAction = action(function* (completionPromise: Promise<void>) {
          setExplicitlyConfigured(false);
          setResetOperationInProgress(true);
          yield completionPromise;
          if (latest(activeScopeIdentifier) === capturedScope) {
            yield refresh(isExplicitlyConfigured);
          }
        });

        const handleClearAction = () => {
          const completionPromise = componentParameters.onClear(componentParameters.agentId);
          if (!completionPromise) {
            return;
          }
          setActiveCommandState({ completion: completionPromise });
          onSettled(() => {
            void resetAction(completionPromise).catch(() => undefined);
          });
        };

        return (
          <AgentSkillsContentView
            {...componentParameters}
            explicit={isExplicitlyConfigured()}
            allowlist={resolvedAllowlistEntries()}
            resetting={isResetOperationInProgress()}
            command={activeCommandState()}
            onClear={handleClearAction}
            report={deferredReportOutcome()?.report ?? currentCachedReport()}
            pending={isReportPending()}
            readError={isReportPending() ? undefined : deferredReportOutcome()?.error}
          />
        );
      }}
    </Show>
  );
}

function AgentSkillsContentView(
  contentParameters: Omit<AgentSkillsProps, "onClear"> & {
    onClear: () => void;
    explicit: boolean;
    allowlist: string[] | undefined;
    resetting: boolean;
    command: { completion: Promise<void> } | null;
    report: SkillStatusReport | null;
    pending: boolean;
    readError?: string;
  },
) {
  const isConfigurationReady = () =>
    Boolean(contentParameters.configForm) &&
    !contentParameters.configLoading &&
    !contentParameters.configSaving &&
    !contentParameters.resetting;

  const isEditable = () => contentParameters.canUpdateConfig && isConfigurationReady();
  const allowlistLookupSet = createMemo(() => new Set(contentParameters.allowlist ?? []));
  const isAllowlistFilteringActive = () => contentParameters.allowlist !== undefined;
  const rawSkillsInventory = createMemo(() => contentParameters.report?.skills ?? []);

  const indexedSearchableSkills = createMemo(() =>
    rawSkillsInventory().map((skillItem) => ({
      skill: skillItem,
      text: normalizeLowercaseStringOrEmpty(
        [skillItem.name, skillItem.description, skillItem.source].join(" "),
      ).normalize("NFC"),
    })),
  );

  const normalizedFilterToken = createMemo(() =>
    normalizeLowercaseStringOrEmpty(contentParameters.filter).normalize("NFC"),
  );

  const filteredSkillsCollection = createMemo(
    () =>
      normalizedFilterToken()
        ? indexedSearchableSkills()
            .filter((item) => item.text.includes(normalizedFilterToken()))
            .map((item) => item.skill)
        : rawSkillsInventory(),
    {
      equals: (previousList, nextList) =>
        previousList.length === nextList.length && previousList.every((item, idx) => item === nextList[idx]),
    },
  );

  const groupedSkillSections = createMemo(() => groupSkills(filteredSkillsCollection()));
  const totalEnabledSkillCount = createMemo(() =>
    isAllowlistFilteringActive()
      ? rawSkillsInventory().filter((item) => isWorkshopSkill(item) || allowlistLookupSet().has(item.name)).length
      : rawSkillsInventory().length,
  );

  const isInventoryAvailable = createMemo(
    () => !contentParameters.pending && !contentParameters.readError && Boolean(contentParameters.report),
  );

  return (
    <>
      {!contentParameters.configForm ? (
        <InlineAlert tone="info">{t("agents.skillsPanel.loadConfig")}</InlineAlert>
      ) : undefined}
      <InlineAlert tone="info">
        {t(
          isAllowlistFilteringActive()
            ? !contentParameters.explicit
              ? "agents.skillsPanel.inheritedAllowlist"
              : "agents.skillsPanel.customAllowlist"
            : "agents.skillsPanel.allEnabled",
        )}
      </InlineAlert>
      {!contentParameters.report && !contentParameters.pending ? (
        <InlineAlert tone="info">{t("agents.skillsPanel.loadAgent")}</InlineAlert>
      ) : undefined}
      {contentParameters.readError ? (
        <InlineAlert tone="danger">{contentParameters.readError}</InlineAlert>
      ) : (
        <Show when={contentParameters.command} keyed>
          {(activeCommand) => (
            <Errored
              fallback={(errorAccessor) => (
                <InlineAlert tone="danger">{formatUiError(errorAccessor())}</InlineAlert>
              )}
            >
              <AgentSkillsResetCompletion completion={activeCommand.completion} />
            </Errored>
          )}
        </Show>
      )}
      <SettingsSection
        title={t("agents.skillsPanel.title")}
        description={
          <>
            {t("agents.skillsPanel.subtitle")}{" "}
            {rawSkillsInventory().length > 0 ? (
              <span class="mono">
                {totalEnabledSkillCount()}/{rawSkillsInventory().length}
              </span>
            ) : undefined}
          </>
        }
        actions={
          <>
            <AgentPanelAction
              label={t("agentTools.disableAll")}
              disabled={!isEditable()}
              onClick={() => contentParameters.onDisableAll(contentParameters.agentId)}
            />
            <AgentPanelAction
              label={t(contentParameters.resetting ? "common.saving" : "common.reset")}
              disabled={!contentParameters.canPatchConfig || !contentParameters.explicit || !isConfigurationReady()}
              onClick={() => contentParameters.onClear()}
            />
            <AgentPanelAction
              label={contentParameters.pending ? t("common.refreshing") : t("common.refresh")}
              disabled={contentParameters.pending}
              onClick={contentParameters.onRefresh}
            />
          </>
        }
      >
        <SettingsRow
          title={t("agents.skillsPanel.filter")}
          description={
            isInventoryAvailable()
              ? t("agents.skillsPanel.shown", { count: String(filteredSkillsCollection().length) })
              : undefined
          }
          control={
            <input
              class="settings-input"
              aria-label={t("agents.skillsPanel.filter")}
              value={contentParameters.filter}
              onInput={(event) => contentParameters.onFilterChange(event.currentTarget.value)}
              placeholder={t("agents.skillsPanel.searchPlaceholder")}
              autocomplete="off"
              name="agent-skills-filter"
            />
          }
        />
        {isInventoryAvailable() && filteredSkillsCollection().length === 0 ? (
          <SettingsEmpty message={t("agents.skillsPanel.empty")} />
        ) : (
          <div class="agents-panel-body agent-skills-groups">
            <For each={groupedSkillSections()} keyed={(group) => group.id}>
              {(groupItem) => (
                <details
                  class="agent-skills-group"
                  open={
                    Boolean(normalizedFilterToken()) ||
                    (groupItem().id !== "workspace" && groupItem().id !== "built-in")
                  }
                >
                  <summary class="agent-skills-header">
                    <span>{groupItem().label}</span>
                    <span class="muted">{groupItem().skills.length}</span>
                  </summary>
                  <div class="list skills-grid">
                    <For each={groupItem().skills} keyed={(skill) => skill.name}>
                      {(targetSkill) => {
                        const isLearnedWorkshop = () => isWorkshopSkill(targetSkill());
                        const isSkillActive = () =>
                          isLearnedWorkshop() || !isAllowlistFilteringActive() || allowlistLookupSet().has(targetSkill().name);
                        return (
                          <div class="settings-row agent-skill-row">
                            <div class="settings-row__text">
                              <span class="settings-row__title">
                                {targetSkill().emoji ? `${targetSkill().emoji} ` : ""}
                                {targetSkill().name}
                              </span>
                              <span class="settings-row__desc">{targetSkill().description}</span>
                              <SkillStatusChips skill={targetSkill()} />
                              <For
                                each={
                                  [
                                    ["agents.skillsPanel.missing", computeSkillMissing(targetSkill())],
                                    ["agents.skillsPanel.reason", computeSkillReasons(targetSkill())],
                                  ] as const
                                }
                                keyed={(entry) => entry[0]}
                              >
                                {(reasonEntry) => (
                                  <Show when={reasonEntry()[1].length > 0}>
                                    <span class="settings-row__desc">
                                      {t(reasonEntry()[0], { items: reasonEntry()[1].join(", ") })}
                                    </span>
                                  </Show>
                                )}
                              </For>
                              {isLearnedWorkshop() ? (
                                <span class="settings-row__desc">
                                  {t("agents.skillsPanel.learnedAlwaysOn")}
                                </span>
                              ) : undefined}
                            </div>
                            <div class="settings-row__control">
                              <SettingsToggle
                                checked={isSkillActive()}
                                disabled={isLearnedWorkshop() || !isEditable()}
                                ariaLabel={targetSkill().name}
                                onChange={(isChecked) =>
                                  contentParameters.onToggle(contentParameters.agentId, targetSkill().name, isChecked)
                                }
                              />
                            </div>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </details>
              )}
            </For>
          </div>
        )}
      </SettingsSection>
    </>
  );
}

function AgentSkillsResetCompletion(props: { completion: Promise<void> }) {
  const settledPromiseState = createMemo(async () => {
    await props.completion;
    return null;
  });
  return <Loading fallback={null}>{settledPromiseState()}</Loading>;
}

export const AgentSkills = AgentSkillsPanelComponent;
