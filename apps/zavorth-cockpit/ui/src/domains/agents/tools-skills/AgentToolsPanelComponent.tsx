import type { JSX } from "@solidjs/web";
import {
  Errored,
  For,
  Loading,
  Show,
  createMemo,
  createSignal,
  isPending,
  onSettled,
} from "solid-js";
import {
  createRuntimeToolMatcher,
  createToolPolicyMatcher,
} from "../../../../../src/agents/tool-policy-match.ts";
import {
  normalizeToolList,
  normalizeToolPolicyName,
  resolveToolProfilePolicy,
} from "../../../../../src/agents/tool-policy-shared.ts";
import type { ToolsCatalogResult } from "../../../api/types.ts";
import { Icon } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import {
  SettingsSection,
  SettingsRow,
  SettingsSegmented,
  SettingsToggle,
  SettingsLoadingSkeleton,
} from "../../../components/solid/settings-ui.tsx";
import { GitHubIdentity } from "../../../features/github-connections/github-identity-view.tsx";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { resolveAgentConfig } from "../../../lib/agents/display.ts";
import {
  resolveToolProfileOptions,
  resolveToolSections,
  type AgentToolEntry,
} from "../../../lib/agents/tool-catalog.ts";
import { resolveAgentConfigEntryTarget } from "../../../lib/config/config-state-model.ts";
import { i18nRevision, t } from "../../../lib/reactive/i18n.ts";
import { resolveScrollBehavior } from "../../../lib/scroll-behavior.ts";
import type { AgentsPageView } from "../../../pages/agents/agents-page-state.ts";
import { AgentPanelAction, renderAgentPanelFacts, type AgentConfigState } from "../../../pages/agents/panel-ui.tsx";
import {
  buildToolPresentation,
  renderToolMetaBadges,
  resolvePreviewTools,
  toToolAnchorId,
  ToolListed,
  ToolPreview,
  ToolRuntime,
} from "./AgentToolPreviewComponent.tsx";
import type { EffectivePreviewState } from "./AgentToolsSkillsContracts.ts";

registerSettingsEnglish();

export type AgentToolsProps = AgentConfigState &
  AgentsPageView["tools"] &
  Pick<AgentsPageView, "readData"> & {
    agentId: string;
    configForm: Record<string, unknown> | null;
  };

export function AgentToolsPanelComponent(componentParameters: AgentToolsProps) {
  const registeredToolGroups = new Map<
    HTMLDetailsElement,
    { readonly tools: AgentToolEntry[]; open: () => void }
  >();

  const registeredToolTargets = new Map<
    HTMLElement,
    {
      anchorId: () => string;
      details: HTMLDetailsElement;
      summary: HTMLElement;
      group: HTMLDetailsElement;
    }
  >();

  const navigateToToolAnchor = (mouseClickEvent: Event, targetAnchorIdentifier: string) => {
    const matchingGroupEntry = Array.from(registeredToolGroups).find(
      ([groupElement, entryDetails]) =>
        groupElement.isConnected &&
        entryDetails.tools.some((tItem) => toToolAnchorId(tItem.id) === targetAnchorIdentifier),
    );
    if (!matchingGroupEntry) {
      return;
    }
    mouseClickEvent.preventDefault();
    matchingGroupEntry[1].open();

    const destinationUrl = new URL(window.location.href);
    destinationUrl.hash = targetAnchorIdentifier;
    window.history.replaceState(null, "", destinationUrl);

    onSettled(() => {
      const targetElementDescriptor = Array.from(registeredToolTargets.values()).find(
        (targetItem) =>
          targetItem.anchorId() === targetAnchorIdentifier && targetItem.group === matchingGroupEntry[0],
      );
      if (targetElementDescriptor?.details.isConnected) {
        targetElementDescriptor.details.open = true;
        targetElementDescriptor.details.scrollIntoView?.({ block: "center", behavior: resolveScrollBehavior() });
        targetElementDescriptor.summary.focus();
      }
    });
  };

  const currentAgentConfiguration = createMemo(() =>
    resolveAgentConfig(componentParameters.configForm, componentParameters.agentId),
  );

  const localAgentToolsSection = () => currentAgentConfiguration().entry?.tools ?? {};
  const rootGlobalToolsSection = () => currentAgentConfiguration().globalTools ?? {};
  const currentEffectiveProfile = () =>
    localAgentToolsSection().profile ?? rootGlobalToolsSection().profile ?? "full";

  const resolvedProfileSourceNotice = () =>
    localAgentToolsSection().profile
      ? t("agentTools.profileSourceAgent")
      : rootGlobalToolsSection().profile
        ? t("agentTools.profileSourceGlobal")
        : t("agentTools.profileSourceDefault");

  const isAgentAllowlistPresent = () => {
    const declaredTools = localAgentToolsSection();
    return Array.isArray(declaredTools.allow) && declaredTools.allow.length > 0;
  };

  const isGlobalAllowlistPresent = () => {
    const declaredTools = rootGlobalToolsSection();
    return Array.isArray(declaredTools.allow) && declaredTools.allow.length > 0;
  };

  const isToolConfigurationModifiable = () =>
    componentParameters.canUpdateConfig &&
    Boolean(componentParameters.configForm) &&
    !componentParameters.configLoading &&
    !componentParameters.configSaving &&
    !isAgentAllowlistPresent();

  const additionalAllowedTools = createMemo(() => {
    const declaredTools = localAgentToolsSection();
    return isAgentAllowlistPresent() ? [] : Array.isArray(declaredTools.alsoAllow) ? declaredTools.alsoAllow : [];
  });

  const explicitlyDenylistedTools = createMemo(() => {
    const declaredTools = localAgentToolsSection();
    return Array.isArray(declaredTools.deny) ? declaredTools.deny : [];
  });

  const activeDenylistedList = () => (isAgentAllowlistPresent() ? [] : explicitlyDenylistedTools());

  const baselineAccessPolicy = createMemo(() =>
    isAgentAllowlistPresent()
      ? { allow: localAgentToolsSection().allow ?? [], deny: explicitlyDenylistedTools() }
      : resolveToolProfilePolicy(currentEffectiveProfile()),
  );

  const checkMatchesBaseProfile = createMemo(() => createToolPolicyMatcher(baselineAccessPolicy()));
  const checkMatchesAlsoAllow = createMemo(() => createRuntimeToolMatcher(additionalAllowedTools()));
  const checkMatchesDenyList = createMemo(() => createRuntimeToolMatcher(activeDenylistedList(), false));

  const evaluateToolPermissionState = (toolIdentifier: string) => {
    const isBasePermitted = checkMatchesBaseProfile()(toolIdentifier);
    const isSupplementalPermitted = checkMatchesAlsoAllow()(toolIdentifier);
    const isExplicitlyDenied = checkMatchesDenyList()(toolIdentifier);
    const isAllowedOverall = (isBasePermitted || isSupplementalPermitted) && !isExplicitlyDenied;
    return {
      allowed: isAllowedOverall,
      baseAllowed: isBasePermitted,
      denied: isExplicitlyDenied,
    };
  };

  const effectiveToolsFactSet = createMemo(() => resolvePreviewTools(componentParameters.readEffective()));

  function EffectiveToolsBoundaryView(props: { children: (preview: EffectivePreviewState) => JSX.Element }) {
    const assembleReadyState = (): EffectivePreviewState => {
      const activeResult = componentParameters.readEffective();
      if (isPending(() => componentParameters.readEffective())) {
        return { result: null, status: "previewLoading", empty: "loadingPreview" };
      }
      return {
        result: activeResult,
        facts: effectiveToolsFactSet(),
        status: activeResult ? null : "previewNotLoaded",
        empty: activeResult ? null : "previewNotLoaded",
      };
    };

    return (
      <Show
        when={componentParameters.runtimeSessionMatchesSelectedAgent}
        fallback={props.children({ status: "otherAgent", empty: "switchAgent", result: null })}
      >
        <Show when={componentParameters.effectiveRequest ?? componentParameters.agentId} keyed>
          <Errored
            fallback={(_err) =>
              props.children({
                status: "previewUnavailable",
                empty: "previewError",
                result: null,
              })
            }
          >
            <Loading
              on={componentParameters.effectiveRequest}
              fallback={props.children({
                status: "previewLoading",
                empty: "loadingPreview",
                result: null,
              })}
            >
              {props.children(assembleReadyState())}
            </Loading>
          </Errored>
        </Show>
      </Show>
    );
  }

  const dispatchToolTogglesUpdate = (targetToolIds: string[], nextStateEnabled: boolean) => {
    const updatedAllowSet = new Set(normalizeToolList(additionalAllowedTools()));
    const updatedDenySet = new Set(normalizeToolList(activeDenylistedList()));

    for (const toolId of targetToolIds) {
      const basePermitted = evaluateToolPermissionState(toolId).baseAllowed;
      const normalizedName = normalizeToolPolicyName(toolId);
      if (nextStateEnabled) {
        updatedDenySet.delete(normalizedName);
        if (!basePermitted) {
          updatedAllowSet.add(normalizedName);
        }
      } else {
        updatedAllowSet.delete(normalizedName);
        updatedDenySet.add(normalizedName);
      }
    }
    componentParameters.onOverridesChange(componentParameters.agentId, [...updatedAllowSet], [...updatedDenySet]);
  };

  function ToolProfileConfigurationSection(props: {
    catalog: ToolsCatalogResult | null;
    pending?: boolean;
    failed?: boolean;
  }) {
    const availableProfileOptions = createMemo(() => {
      i18nRevision();
      return resolveToolProfileOptions(props.catalog);
    });

    const aggregatedToolIds = createMemo(() =>
      resolveToolSections(props.catalog).flatMap((sectionItem) => sectionItem.tools.map((tItem) => tItem.id)),
    );

    const totalPermittedCount = createMemo(
      () => aggregatedToolIds().filter((tId) => evaluateToolPermissionState(tId).allowed).length,
    );

    return (
      <>
        <For
          each={
            [
              [!componentParameters.configForm, "agentTools.loadConfig", undefined],
              [
                isAgentAllowlistPresent(),
                "agentTools.explicitAllowlist",
                resolveAgentConfigEntryTarget(componentParameters.configForm, componentParameters.agentId)
                  ?.path.concat("tools", "allow")
                  .join("."),
              ],
              [isGlobalAllowlistPresent(), "agentTools.globalAllowlist", "tools.allow"],
              [props.failed, "agentTools.catalogFallback", undefined],
            ] as const
          }
        >
          {(noticeEntry) =>
            noticeEntry[0] ? (
              <InlineAlert tone="info">
                {t(noticeEntry[1])}
                {noticeEntry[2] ? (
                  <>
                    {" "}
                    <code>{noticeEntry[2]}</code>
                  </>
                ) : undefined}
              </InlineAlert>
            ) : undefined
          }
        </For>
        <SettingsSection
          title={t("agentTools.title")}
          description={
            <>
              {t("agentTools.subtitle")}{" "}
              <span class="mono">
                {t("agentTools.enabledSummary", {
                  enabled: String(totalPermittedCount()),
                  total: String(aggregatedToolIds().length),
                })}
              </span>
            </>
          }
          actions={
            <>
              <Show when={props.failed}>
                <AgentPanelAction
                  label={t("common.retry")}
                  disabled={false}
                  onClick={() => componentParameters.onRetryCatalog()}
                />
              </Show>
              <For each={[true, false]}>
                {(shouldEnableAll) => (
                  <AgentPanelAction
                    label={t(shouldEnableAll ? "agentTools.enableAll" : "agentTools.disableAll")}
                    disabled={!isToolConfigurationModifiable() || (props.pending ?? false)}
                    onClick={() => dispatchToolTogglesUpdate(aggregatedToolIds(), shouldEnableAll)}
                  />
                )}
              </For>
            </>
          }
        >
          {renderAgentPanelFacts([
            ["agentTools.profile", <code>{currentEffectiveProfile()}</code>],
            ["agentTools.source", resolvedProfileSourceNotice()],
            [
              "agentTools.enabled",
              <code>
                {totalPermittedCount()}/{aggregatedToolIds().length}
              </code>,
            ],
            [
              "agentTools.listed",
              <EffectiveToolsBoundaryView>
                {(preview) => <ToolListed preview={preview} />}
              </EffectiveToolsBoundaryView>,
            ],
          ])}
          <SettingsRow
            title={t("agentTools.quickPresets")}
            stackedOnNarrow
            control={
              <div class="agent-tools-buttons">
                <SettingsSegmented
                  mode="buttons"
                  ariaLabel={t("agentTools.quickPresets")}
                  value={currentEffectiveProfile()}
                  options={availableProfileOptions().map((opt) => ({
                    value: opt.id,
                    label: opt.label,
                  }))}
                  disabled={!isToolConfigurationModifiable() || props.pending}
                  onChange={(selectedId) => componentParameters.onProfileChange(componentParameters.agentId, selectedId, true)}
                  onReselect={(selectedId) => componentParameters.onProfileChange(componentParameters.agentId, selectedId, true)}
                />
                <AgentPanelAction
                  label={t("agentTools.inherit")}
                  disabled={!isToolConfigurationModifiable() || (props.pending ?? false)}
                  onClick={() => componentParameters.onProfileChange(componentParameters.agentId, null, false)}
                />
              </div>
            }
          />
        </SettingsSection>
      </>
    );
  }

  function CatalogDisplaySection(props: { catalog: ToolsCatalogResult | null }) {
    const declaredToolSections = createMemo(() => {
      i18nRevision();
      return resolveToolSections(props.catalog);
    });

    return (
      <SettingsSection title={t("agentTools.catalogTitle")}>
        <div class="agents-panel-body agent-tools-grid">
          <For each={declaredToolSections()} keyed={(section) => section.id}>
            {(sectionItem) => {
              let groupContainerElement!: HTMLDetailsElement;
              const [isSectionOpen, setSectionOpen] = createSignal(false);
              const trackedToolDetailsNodes = new Set<HTMLDetailsElement>();

              const handleGroupToggle = () => {
                setSectionOpen(groupContainerElement.open);
                if (!groupContainerElement.open) {
                  for (const detailsNode of trackedToolDetailsNodes) {
                    detailsNode.open = false;
                  }
                }
              };

              onSettled(() => {
                registeredToolGroups.set(groupContainerElement, {
                  get tools() {
                    return sectionItem().tools;
                  },
                  open() {
                    groupContainerElement.open = true;
                    setSectionOpen(true);
                  },
                });
                return () => registeredToolGroups.delete(groupContainerElement);
              });

              const alphabeticallySortedTools = createMemo(() =>
                sectionItem().tools.toSorted((leftTool, rightTool) => leftTool.label.localeCompare(rightTool.label)),
              );

              const permittedCountForSection = createMemo(
                () => sectionItem().tools.filter((tItem) => evaluateToolPermissionState(tItem.id).allowed).length,
              );

              const previewChipsSubset = createMemo(() => alphabeticallySortedTools().slice(0, 4));
              const remainingChipsCount = () => alphabeticallySortedTools().length - previewChipsSubset().length;

              return (
                <details
                  ref={(elem) => (groupContainerElement = elem)}
                  class="agent-tools-group"
                  onToggle={handleGroupToggle}
                >
                  <summary class="agent-tools-group__summary">
                    <Icon name="chevronRight" class="agent-tools-chevron" />
                    <span class="agent-tools-group__summary-main">
                      <span class="agent-tools-group__title">
                        {sectionItem().label}
                        <Show when={sectionItem().source === "plugin" && sectionItem().pluginId} keyed>
                          {(pluginId) => (
                            <span class="settings-row__value">
                              {t("agentTools.plugin", { id: pluginId })}
                            </span>
                          )}
                        </Show>
                      </span>
                      <span class="agent-tools-group__preview" aria-label={t("agentTools.toolPreview")}>
                        <For each={previewChipsSubset()}>
                          {(previewTool) => (
                            <span class="mono" translate="no" title={previewTool.label}>
                              {previewTool.label}
                            </span>
                          )}
                        </For>
                        {remainingChipsCount() > 0 ? (
                          <span>
                            {t("agentTools.more", { count: String(remainingChipsCount()) })}
                          </span>
                        ) : undefined}
                      </span>
                    </span>
                    <span class="agent-tools-group__counts">
                      <span
                        title={t("agentTools.enabledSummary", {
                          enabled: String(permittedCountForSection()),
                          total: String(sectionItem().tools.length),
                        })}
                      >
                        {permittedCountForSection()}/{sectionItem().tools.length}
                      </span>
                    </span>
                  </summary>
                  <Show when={isSectionOpen()}>
                    <div class="agent-tools-list">
                      <For each={alphabeticallySortedTools()} keyed={(tool) => tool.id}>
                        {(singleTool) => {
                          let toolDetailsElement!: HTMLDetailsElement;
                          let toolSummaryElement!: HTMLElement;

                          onSettled(() => {
                            trackedToolDetailsNodes.add(toolDetailsElement);
                            return () => {
                              trackedToolDetailsNodes.delete(toolDetailsElement);
                              registeredToolTargets.delete(toolSummaryElement);
                            };
                          });

                          const bindSummaryReference = (summaryNode: HTMLElement) => {
                            toolSummaryElement = summaryNode;
                            registeredToolTargets.set(toolSummaryElement, {
                              anchorId: computeToolAnchorId,
                              details: toolDetailsElement,
                              summary: toolSummaryElement,
                              group: groupContainerElement,
                            });
                          };

                          const computeToolAnchorId = () => toToolAnchorId(singleTool().id);
                          const evaluatedState = createMemo(() => evaluateToolPermissionState(singleTool().id));
                          const profilePresets = () => singleTool().defaultProfiles ?? [];
                          const toolSourceBadge = () => buildToolPresentation(sectionItem(), singleTool()).sourceLabel;

                          const policyStatusText = createMemo(() => {
                            const currentEval = evaluatedState();
                            return t(
                              currentEval.denied
                                ? "agentTools.disabledByOverride"
                                : currentEval.allowed
                                  ? currentEval.baseAllowed
                                    ? "agentTools.enabledByProfile"
                                    : "agentTools.enabledByOverride"
                                  : "agentTools.notIncluded",
                            );
                          });

                          function DynamicPreviewSnippet(partProps: { part: "details" | "policy" }) {
                            return (
                              <EffectiveToolsBoundaryView>
                                {(preview) => (
                                  <ToolPreview
                                    preview={preview}
                                    tool={singleTool()}
                                    configDirty={componentParameters.configDirty}
                                    part={partProps.part}
                                  />
                                )}
                              </EffectiveToolsBoundaryView>
                            );
                          }

                          return (
                            <details
                              ref={(el) => (toolDetailsElement = el)}
                              class="agent-tool-card"
                              id={computeToolAnchorId()}
                            >
                              <summary ref={bindSummaryReference} class="agent-tool-summary">
                                <Icon name="chevronRight" class="agent-tools-chevron" />
                                <div class="agent-tool-summary__main">
                                  <span class="agent-tool-title mono" translate="no">
                                    {singleTool().label}
                                  </span>
                                  <div class="agent-tool-sub" title={singleTool().description}>
                                    {singleTool().description}
                                  </div>
                                </div>
                                <span
                                  class="agent-tool-toggle"
                                  onClick={(ev: Event) => ev.stopPropagation()}
                                  onKeyDown={(ev: KeyboardEvent) => ev.stopPropagation()}
                                >
                                  <SettingsToggle
                                    checked={evaluatedState().allowed}
                                    disabled={!isToolConfigurationModifiable()}
                                    ariaLabel={t(
                                      evaluatedState().allowed
                                        ? "agentTools.disableNamed"
                                        : "agentTools.enableNamed",
                                      { name: singleTool().label },
                                    )}
                                    onChange={(checkedState) => dispatchToolTogglesUpdate([singleTool().id], checkedState)}
                                  />
                                </span>
                              </summary>
                              <div class="agent-tool-details">
                                {renderAgentPanelFacts([
                                  ["agentTools.access", policyStatusText()],
                                  [
                                    "agentTools.source",
                                    singleTool().optional
                                      ? `${toolSourceBadge()} · ${t("agentTools.optional")}`
                                      : toolSourceBadge(),
                                  ],
                                  profilePresets().length > 0
                                    ? [
                                        "agentTools.defaultPresets",
                                        renderToolMetaBadges(profilePresets()),
                                      ]
                                    : null,
                                  ["agentTools.previewTitle", <DynamicPreviewSnippet part="details" />],
                                ])}
                                <DynamicPreviewSnippet part="policy" />
                                <a class="agent-tool-jump" href={`#${computeToolAnchorId()}`}>
                                  {t("agentTools.linkTool")}
                                </a>
                              </div>
                            </details>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </details>
              );
            }}
          </For>
        </div>
      </SettingsSection>
    );
  }

  return (
    <>
      <Show when={componentParameters.catalogRequest ?? componentParameters.agentId} keyed>
        <Errored fallback={(_err) => <ToolProfileConfigurationSection catalog={null} failed />}>
          <Loading fallback={<ToolProfileConfigurationSection catalog={null} pending />}>
            <ToolProfileConfigurationSection catalog={componentParameters.readCatalog()} />
          </Loading>
        </Errored>
      </Show>
      <EffectiveToolsBoundaryView>
        {(preview) => (
          <ToolRuntime
            preview={preview}
            sessionKey={componentParameters.runtimeSessionKey}
            onJump={navigateToToolAnchor}
          />
        )}
      </EffectiveToolsBoundaryView>
      <GitHubIdentity
        identity={componentParameters.githubIdentity}
        onOpenConnections={componentParameters.onOpenGitHubConnections}
      />
      <Show when={componentParameters.catalogRequest ?? componentParameters.agentId} keyed>
        <Errored fallback={(_err) => <CatalogDisplaySection catalog={null} />}>
          <Loading
            fallback={
              <SettingsSection title={t("agentTools.catalogTitle")}>
                <SettingsLoadingSkeleton label={t("agentTools.loadingCatalog")} />
              </SettingsSection>
            }
          >
            <CatalogDisplaySection catalog={componentParameters.readCatalog()} />
          </Loading>
        </Errored>
      </Show>
    </>
  );
}

export const AgentTools = AgentToolsPanelComponent;
