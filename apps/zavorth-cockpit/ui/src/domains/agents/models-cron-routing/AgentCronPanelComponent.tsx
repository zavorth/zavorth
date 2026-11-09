import type { JSX } from "@solidjs/web";
import {
  action,
  createMemo,
  createOptimistic,
  Errored,
  For,
  isPending,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import { pathForRoute } from "../../../app-route-paths.ts";
import { CronJobsPagination } from "../../../components/cron-jobs-pagination.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { RefreshButton } from "../../../components/solid/refresh-button.tsx";
import {
  SettingsEmpty,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
  SettingsValue,
} from "../../../components/solid/settings-ui.tsx";
import { registerCronEnglish } from "../../../i18n/locales/en-cron.ts";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import type { AgentContext } from "../../../lib/agents/display.ts";
import type { AgentsPanel } from "../../../lib/agents/index.ts";
import type { CronState } from "../../../lib/cron/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import {
  formatCronPayload,
  formatCronSchedule,
  formatCronState,
  formatNextRun,
} from "../../../lib/presenter.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import { renderAgentContextSection } from "../../../pages/agents/panels-overview.tsx";
import type { AgentCronRead } from "./AgentCronPresenterService.ts";
import { AgentPanelAction } from "./AgentPanelUiComponents.tsx";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerCronEnglish);

export interface AgentCronBoundaryProps {
  read: AgentCronRead | null;
  reportError?: boolean;
  errorRole?: "alert";
  children: (pending: boolean, message?: string) => JSX.Element;
}

export function SovereignCronReadBoundary(props: AgentCronBoundaryProps): JSX.Element {
  return (
    <Show when={props.read} keyed fallback={props.children(false)}>
      {(activeReceipt) => {
        const completedOutcome = createMemo(() =>
          activeReceipt.completion.then((msg) => ({ message: msg })),
        );

        return (
          <Errored
            fallback={(caughtErr) =>
              props.reportError ? (
                <InlineAlert tone="danger" role={props.errorRole}>
                  {formatUiError(caughtErr())}
                </InlineAlert>
              ) : (
                props.children(false)
              )
            }
          >
            <Loading fallback={props.children(true)}>
              {props.children(
                isPending(() => completedOutcome()),
                completedOutcome().message ?? undefined,
              )}
            </Loading>
          </Errored>
        );
      }}
    </Show>
  );
}

export interface AgentCronPanelProps {
  read: () => {
    summary: AgentCronRead | null;
    jobs: AgentCronRead | null;
    refresh: AgentCronRead | null;
    command: AgentCronRead | null;
  };
  onRefresh: () => void;
  onLoadMore: () => void;
  onRunNow: (jobId: string) => AgentCronRead | undefined;
  basePath: string;
  context: AgentContext;
  readState: () => CronState;
  canRunNow: boolean;
  onSelectPanel: (panel: AgentsPanel) => void;
}

export function AgentCronPanelComponent(props: AgentCronPanelProps): JSX.Element {
  const [activeRunningState, setRunningScope] = createOptimistic<CronState | null>(null);

  const triggerExecution = action(function* (receipt: AgentCronRead) {
    setRunningScope(receipt.scope);
    yield receipt.completion;
  });

  const handleImmediateExecution = (targetJobIdentifier: string) => {
    const admittedReceipt = props.onRunNow(targetJobIdentifier);
    if (admittedReceipt) {
      onSettled(() => void triggerExecution(admittedReceipt).catch(() => {}));
    }
  };

  return (
    <>
      {renderAgentContextSection(
        props.context,
        t("agents.context.schedulingSubtitle"),
        props.onSelectPanel,
      )}

      <SovereignCronReadBoundary read={props.read().summary} reportError>
        {() => undefined}
      </SovereignCronReadBoundary>

      <SovereignCronReadBoundary read={props.read().command} reportError>
        {(_isPending, errorMsg) =>
          errorMsg ? <InlineAlert tone="danger">{errorMsg}</InlineAlert> : undefined
        }
      </SovereignCronReadBoundary>

      <Show when={props.read().command && props.readState().cronNotice}>
        {(statusMessage) => (
          <div class="callout" role="status">
            {statusMessage()}
          </div>
        )}
      </Show>

      <SettingsSection
        title={t("agents.cronPanel.schedulerTitle")}
        description={t("agents.cronPanel.schedulerSubtitle")}
        actions={
          <SovereignCronReadBoundary read={props.read().refresh}>
            {(isBusy) => (
              <RefreshButton
                label={t("common.refresh")}
                busy={isBusy}
                onClick={props.onRefresh}
              />
            )}
          </SovereignCronReadBoundary>
        }
      >
        <For
          each={
            [
              [
                t("common.enabled"),
                props.readState().cronStatus
                  ? props.readState().cronStatus?.enabled
                    ? t("common.yes")
                    : t("common.no")
                  : t("common.na"),
              ],
              [t("agents.cronPanel.jobs"), props.readState().cronScopedTotal ?? t("common.na")],
              [
                t("agents.cronPanel.nextWake"),
                formatNextRun(
                  props.readState().cronStatus?.enabled === false
                    ? null
                    : props.readState().cronScopedNextWakeAtMs,
                ),
              ],
            ] as const
          }
        >
          {([caption, statValue]) => (
            <SettingsRow title={caption} control={<SettingsValue value={statValue} />} />
          )}
        </For>
      </SettingsSection>

      <SettingsSection
        title={t("agents.cronPanel.agentJobsTitle")}
        description={t("agents.cronPanel.agentJobsSubtitle")}
      >
        <SovereignCronReadBoundary read={props.read().jobs} reportError errorRole="alert">
          {() => undefined}
        </SovereignCronReadBoundary>

        {props.readState().cronJobs.length === 0 ? (
          <SettingsEmpty message={t("agents.cronPanel.noJobs")} />
        ) : (
          <>
            <For each={props.readState().cronJobs} keyed={(item) => item.id}>
              {(jobSignal) => {
                const compositeDescription = createMemo(() =>
                  [
                    jobSignal().description,
                    formatCronSchedule(jobSignal()),
                    jobSignal().sessionTarget,
                    formatCronState(jobSignal()),
                    formatCronPayload(jobSignal()),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                );

                return (
                  <SettingsRow
                    title={jobSignal().name}
                    description={compositeDescription()}
                    control={
                      <>
                        <SettingsStatus
                          kind={jobSignal().enabled ? "ok" : "warn"}
                          label={jobSignal().enabled ? t("common.enabled") : t("common.disabled")}
                        />
                        <a
                          class="btn btn--sm"
                          href={`${pathForRoute("cron", props.basePath)}?job=${encodeURIComponent(jobSignal().id)}`}
                          aria-label={t("agents.cronPanel.editJob", { name: jobSignal().name })}
                        >
                          {t("agents.cronPanel.edit")}
                        </a>
                        <AgentPanelAction
                          label={t("agents.cronPanel.runNow")}
                          disabled={!props.canRunNow || activeRunningState() === props.readState()}
                          onClick={() => handleImmediateExecution(jobSignal().id)}
                        />
                      </>
                    }
                  />
                );
              }}
            </For>

            <SovereignCronReadBoundary read={props.read().jobs}>
              {(isBusyLoading) => (
                <CronJobsPagination
                  jobsShown={props.readState().cronJobs.length}
                  jobsTotal={props.readState().cronJobsTotal}
                  hasMore={props.readState().cronJobsHasMore}
                  loading={isBusyLoading && !props.read().jobs?.append}
                  loadingMore={isBusyLoading && props.read().jobs?.append === true}
                  onLoadMore={props.onLoadMore}
                />
              )}
            </SovereignCronReadBoundary>
          </>
        )}
      </SettingsSection>
    </>
  );
}

export const AgentCron = AgentCronPanelComponent;
