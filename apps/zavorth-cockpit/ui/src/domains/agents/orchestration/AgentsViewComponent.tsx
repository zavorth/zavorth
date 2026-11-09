import type { JSX } from "@solidjs/web";
import {
  action,
  createMemo,
  createOptimistic,
  Errored,
  lazy,
  Loading,
  Match,
  onSettled,
  Show,
  Switch,
} from "solid-js";
import { subtitleForRoute, titleForRoute } from "../../../app-navigation.ts";
import { ConfigError } from "../../../components/config-error.tsx";
import { FloatingHeaderActions } from "../../../components/solid/floating-header-actions.tsx";
import { HubTabs } from "../../../components/solid/hub-tabs.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { RefreshButton } from "../../../components/solid/refresh-button.tsx";
import {
  LearnMoreLink,
  RetryAction,
  SettingsEmpty,
  SettingsLoadingSkeleton,
  SettingsNavRow,
  SettingsPage,
  SettingsPageHeader,
  SettingsSection,
} from "../../../components/solid/settings-ui.tsx";
import { SettingsWorkspace } from "../../../components/solid/settings-workspace.tsx";
import { registerPluginManagementEnglish } from "../../../i18n/locales/en-plugin-management.ts";
import { registerRouteSubtitlesEnglish } from "../../../i18n/locales/en-route-subtitles.ts";
import "../../../styles/agents.css";
import "../../../styles/sidebar-markdown.css";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { buildAgentContext } from "../../../lib/agents/display.ts";
import { currentConfigObject } from "../../../lib/config/config-state-model.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import { createMediaQuery } from "../../../lib/reactive/platform.ts";
import { ReasonedDisabledControl } from "../../../pages/plugins/reasoned-disabled-control.tsx";
import { AgentFilesPanelComponent as AgentFiles } from "../files/AgentFilesPanelComponent.tsx";
import { AgentMenuComponent as AgentsPageMenu } from "./AgentMenuComponent.tsx";
import { AgentOverview } from "./AgentOverviewPanelComponent.tsx";
import type { AgentsPageView } from "./AgentPageStateService.ts";
import { AgentReadNotice, createAgentReadPending } from "./AgentReadStatusComponent.tsx";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

const MOBILE_PHONE_MEDIA_QUERY = "(max-width: 640px)";
const AGENT_SYSTEM_DOCS_URL = "https://docs.zavorth.ai/concepts/multi-agent";

const SovereignAgentMemoryPanel = lazy(
  () => import("../memory/AgentMemoryPanelComponent.tsx").then((m) => ({ default: m.AgentMemoryPanelComponent })),
);
const SovereignAgentCron = lazy(
  () => import("../models-cron-routing/AgentCronPanelComponent.tsx").then((m) => ({ default: m.AgentCronPanelComponent })),
);
const SovereignAgentSkills = lazy(
  () => import("../tools-skills/AgentSkillsPanelComponent.tsx").then((m) => ({ default: m.AgentSkillsPanelComponent })),
);
const SovereignAgentChannels = lazy(
  () => import("../files/AgentChannelsPanelComponent.tsx").then((m) => ({ default: m.AgentChannelsPanelComponent })),
);
const SovereignAgentTools = lazy(
  () => import("../tools-skills/AgentToolsPanelComponent.tsx").then((m) => ({ default: m.AgentToolsPanelComponent })),
);

export type SovereignAgentsProps = Omit<
  AgentsPageView,
  "config" | "overview" | "onOpenMemoryImport" | "onOpenMemorySettings"
> & {
  config: Pick<
    AgentsPageView["config"],
    | "configForm"
    | "configSnapshot"
    | "configLoading"
    | "configSaving"
    | "configFormDirty"
    | "configAutoSaveStatus"
    | "lastError"
  >;
  overview: Omit<AgentsPageView["overview"], "modelSelectionPolicy" | "modelCatalogRetired"> &
    Partial<Pick<AgentsPageView["overview"], "modelSelectionPolicy" | "modelCatalogRetired">>;
  onOpenMemoryImport?: AgentsPageView["onOpenMemoryImport"];
  onOpenMemorySettings?: AgentsPageView["onOpenMemorySettings"];
};

export function AgentsViewComponent(props: SovereignAgentsProps): JSX.Element {
  const panel = createMemo(() => props.readData().agentsPanel);
  const [defaultPending, setSettingDefault] = createOptimistic(false);
  const settingDefault = () => defaultPending() || props.config.configSaving;

  const defaultAction = action(function* (completion: Promise<void>, retired: Promise<void>) {
    if (retired === props.presentationRetired()) {
      setSettingDefault(true);
    }
    yield Promise.race([completion, retired]);
  });

  const setDefault = (agentId: string) => {
    const retired = props.presentationRetired();
    const completion = props.onSetDefault(agentId);
    onSettled(() => {
      void defaultAction(completion, retired);
    });
  };

  const rosterPending = createAgentReadPending(() => props.listRead);
  const config = () => currentConfigObject(props.config);
  const defaultId = () =>
    props.readData().agentsList?.selectionRequired
      ? null
      : (props.readData().agentsList?.defaultId ?? null);

  const selectedAgent = createMemo(
    () =>
      props
        .readData()
        .agentsList?.agents.find(
          (agent) => agent.kind !== "system" && agent.id === props.selectedAgentId,
        ) ?? null,
  );

  const configActions = () => ({
    configForm: config(),
    configLoading: props.config.configLoading,
    configSaving: props.config.configSaving,
    configDirty: props.config.configFormDirty,
    canUpdateConfig: props.access.canUpdateConfig,
  });

  const context = () =>
    buildAgentContext(
      selectedAgent()!,
      config(),
      props.readData().agentFilesList,
      defaultId(),
      props.agentIdentityById[props.selectedAgentId!] ?? null,
    );

  const phone = createMediaQuery(
    MOBILE_PHONE_MEDIA_QUERY,
    globalThis.matchMedia?.(MOBILE_PHONE_MEDIA_QUERY).matches ?? false,
  );

  const pageMenu = () => (
    <AgentsPageMenu
      agentId={selectedAgent()?.id ?? null}
      defaultLabel={
        settingDefault()
          ? t("common.saving")
          : selectedAgent()?.id === defaultId()
            ? t("agents.default")
            : t("agents.setDefault")
      }
      defaultDisabled={
        !props.access.canUpdateConfig || settingDefault() || selectedAgent()?.id === defaultId()
      }
      pinLabel={t(
        props.pinnedAgentIds.includes(selectedAgent()?.id ?? "")
          ? "agents.unpinFromSwitcher"
          : "agents.pinToSwitcher",
      )}
      deleteDisabled={!props.access.canDeleteAgent}
      onDelete={props.onDeleteAgent}
      showPhoneActions={phone()}
      createLabel={t("custodian.newAgent")}
      createDisabled={rosterPending() || !props.access.canCreateAgent}
      createDisabledReason={
        !props.access.canCreateAgent ? t("custodian.adminAccessRequired") : undefined
      }
      onCreate={props.onCreateAgent}
      refreshLabel={t(rosterPending() ? "common.loading" : "common.refresh")}
      refreshDisabled={rosterPending()}
      onSetDefault={setDefault}
      onTogglePinned={props.onTogglePinnedAgent}
      onRefresh={props.onRefresh}
    />
  );

  const pageActions = () => (
    <div class="agents-toolbar-actions">
      <RefreshButton
        class="agents-refresh-btn"
        label={t("common.refresh")}
        busy={rosterPending()}
        onClick={() => props.onRefresh()}
      />
      <Show when={!phone()}>
        <ReasonedDisabledControl
          reason={!props.access.canCreateAgent ? t("custodian.adminAccessRequired") : undefined}
        >
          <button
            class="btn btn--sm agents-create-btn"
            disabled={rosterPending() || !props.access.canCreateAgent}
            title={!props.access.canCreateAgent ? t("custodian.adminAccessRequired") : undefined}
            onClick={() => props.onCreateAgent()}
            type="button"
          >
            {t("custodian.newAgent")}
          </button>
        </ReasonedDisabledControl>
      </Show>
      <Show when={selectedAgent() || phone()}>
        <FloatingHeaderActions fallback={pageMenu()}>{pageMenu()}</FloatingHeaderActions>
      </Show>
    </div>
  );

  const agentDefaultsRow = () => (
    <div class="settings-group">
      <SettingsNavRow
        title={t("agents.defaults.title")}
        description={t("agents.defaults.description")}
        onClick={props.onOpenAgentDefaults}
      />
    </div>
  );

  return (
    <>
      <SettingsPageHeader
        title={titleForRoute("agents")}
        subtitle={
          <>
            {subtitleForRoute("agents")} <LearnMoreLink url={AGENT_SYSTEM_DOCS_URL} />
          </>
        }
        actions={pageActions()}
      />
      <SettingsWorkspace>
        <SettingsPage wide>
          <div class="agents-layout">
            <AgentReadNotice request={props.listRead} />
            <section class="agents-main">
              <Show
                when={selectedAgent()}
                fallback={
                  <>
                    <SettingsSection title={t("agents.selectTitle")}>
                      <SettingsEmpty message={t("agents.selectSubtitle")} />
                    </SettingsSection>
                    {agentDefaultsRow()}
                  </>
                }
              >
                {(agent) => (
                  <>
                    <HubTabs
                      {...{
                        id: "agents",
                        active: props.readData().agentsPanel,
                        tabs: (
                          [
                            ["overview", "agents.tabs.overview"],
                            ["files", "agents.tabs.files"],
                            ["tools", "agents.tabs.tools"],
                            ["skills", "agents.tabs.skills"],
                            ["channels", "agents.tabs.channels"],
                            ["cron", "agents.tabs.cronJobs"],
                            ["memory", "agents.tabs.memory"],
                          ] as const
                        ).map(([val, key]) => ({
                          value: val,
                          label: t(key),
                        })),
                        ariaLabel: t("tabs.agents"),
                        panelId: "agent-panel",
                        onSelect: props.onSelectPanel,
                      }}
                    />
                    <div
                      id="agent-panel"
                      class="settings-stack"
                      role="tabpanel"
                      aria-labelledby={`agents-tab-${props.readData().agentsPanel}`}
                    >
                      <Show
                        when={
                          !props.config.configSaving &&
                          !["error", "rejected", "conflict"].includes(
                            props.config.configAutoSaveStatus,
                          )
                        }
                      >
                        <ConfigError message={props.config.lastError}>
                          {(errorMsg) => (
                            <InlineAlert tone="danger" class="agent-config-error" role="alert">
                              {errorMsg}
                              <Show when={!props.config.configSnapshot}>
                                <RetryAction
                                  disabled={props.config.configLoading}
                                  onRetry={props.onConfigRetry}
                                />
                              </Show>
                            </InlineAlert>
                          )}
                        </ConfigError>
                      </Show>
                      <Loading on={panel()} fallback={<SettingsLoadingSkeleton />}>
                        <Errored
                          fallback={(err, resetAction) => (
                            <InlineAlert tone="danger" role="alert">
                              {formatUiError(err())}
                              <button class="btn" onClick={() => resetAction()} type="button">
                                {t("common.retry")}
                              </button>
                            </InlineAlert>
                          )}
                        >
                          <Switch>
                            <Match when={props.readData().agentsPanel === "overview"}>
                              <Show when={agent().id} keyed>
                                {(currentAgentId) => (
                                  <AgentOverview
                                    {...props.overview}
                                    readData={props.readData}
                                    {...configActions()}
                                    agent={agent()}
                                    defaultId={defaultId()}
                                    agentFilesList={props.readData().agentFilesList}
                                    agentIdentity={props.agentIdentityById[currentAgentId] ?? null}
                                    canUpdateIdentity={props.access.canUpdateIdentity}
                                    onSelectPanel={props.onSelectPanel}
                                  />
                                )}
                              </Show>
                              {agentDefaultsRow()}
                            </Match>
                            <Match when={props.readData().agentsPanel === "files"}>
                              <AgentFiles
                                {...props.agentFiles}
                                readData={props.readData}
                                presentationRetired={props.presentationRetired}
                                agentId={agent().id}
                                canWrite={props.access.canWriteFiles}
                              />
                            </Match>
                            <Match when={props.readData().agentsPanel === "tools"}>
                              <SovereignAgentTools
                                {...props.tools}
                                {...configActions()}
                                readData={props.readData}
                                agentId={agent().id}
                              />
                            </Match>
                            <Match when={props.readData().agentsPanel === "skills"}>
                              <SovereignAgentSkills
                                {...props.agentSkills}
                                readData={props.readData}
                                {...configActions()}
                                agentId={agent().id}
                                canPatchConfig={props.access.canPatchConfig}
                              />
                            </Match>
                            <Match when={props.readData().agentsPanel === "channels"}>
                              <SovereignAgentChannels
                                {...props.channels}
                                readState={props.readChannels}
                                context={context()}
                                configForm={config()}
                                onSelectPanel={props.onSelectPanel}
                              />
                            </Match>
                            <Match when={props.readData().agentsPanel === "cron"}>
                              <SovereignAgentCron
                                {...props.cron}
                                readState={() => props.readData().cron}
                                basePath={props.basePath}
                                context={context()}
                                canRunNow={props.access.canRunCron}
                                onSelectPanel={props.onSelectPanel}
                              />
                            </Match>
                            <Match when={props.readData().agentsPanel === "memory"}>
                              <div class="settings-group agent-memory-import-row">
                                <SettingsNavRow
                                  title={t("tabs.memory")}
                                  description={t("subtitles.memory")}
                                  onClick={() => props.onOpenMemorySettings?.()}
                                />
                                <SettingsNavRow
                                  title={t("tabs.memoryImport")}
                                  description={t("subtitles.memoryImport")}
                                  onClick={() => props.onOpenMemoryImport?.()}
                                />
                              </div>
                              <SovereignAgentMemoryPanel initialAgentTarget={props.memoryTarget} />
                            </Match>
                          </Switch>
                        </Errored>
                      </Loading>
                    </div>
                  </>
                )}
              </Show>
            </section>
          </div>
        </SettingsPage>
      </SettingsWorkspace>
    </>
  );
}

export const Agents = AgentsViewComponent;
export type AgentsProps = SovereignAgentsProps;
