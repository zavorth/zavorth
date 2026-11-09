import type { JSX } from "@solidjs/web";
import { createMemo, Errored, For, isPending, Loading, Show } from "solid-js";
import type { ChannelAccountSnapshot, ChannelsStatusSnapshot } from "../../../api/types.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { RefreshButton } from "../../../components/solid/refresh-button.tsx";
import {
  SettingsEmpty,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
} from "../../../components/solid/settings-ui.tsx";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import type { AgentContext } from "../../../lib/agents/display.ts";
import type { AgentsPanel } from "../../../lib/agents/index.ts";
import {
  resolveChannelExtras as resolveChannelExtrasFromConfig,
  type ChannelRead,
} from "../../../lib/channels/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import type { AgentsPageView } from "../../../pages/agents/agents-page-state.ts";
import { renderAgentContextSection } from "../../../pages/agents/panels-overview.tsx";

registerEnglishCatalog(registerSettingsEnglish);

function extractUniqueChannelEntries(channelSnapshot: ChannelsStatusSnapshot | null) {
  if (!channelSnapshot) {
    return [];
  }
  const aggregatedIdentifierSet = new Set([
    ...(channelSnapshot.channelOrder ?? []),
    ...(channelSnapshot.channelMeta ?? []).map((metaEntry) => metaEntry.id),
    ...Object.keys(channelSnapshot.channelAccounts ?? {}),
  ]);
  return Array.from(aggregatedIdentifierSet, (channelId) => ({
    id: channelId,
    label:
      channelSnapshot.channelMeta?.find((metaEntry) => metaEntry.id === channelId)?.label ||
      (channelSnapshot.channelLabels?.[channelId] ?? channelId),
    accounts: channelSnapshot.channelAccounts?.[channelId] ?? [],
  }));
}

const SUPPORTED_CHANNEL_EXTRA_KEYS = ["groupPolicy", "streamMode", "dmPolicy"] as const;

function calculateChannelAccountsSummary(accountsList: ChannelAccountSnapshot[]) {
  let activeConnectedCount = 0;
  let activeConfiguredCount = 0;
  let activeEnabledCount = 0;

  for (const singleAccount of accountsList) {
    const isProbeSuccessful =
      singleAccount.probe &&
      typeof singleAccount.probe === "object" &&
      "ok" in singleAccount.probe
        ? Boolean(singleAccount.probe.ok)
        : false;

    const hasExplicitRuntimeStatus =
      typeof singleAccount.connected === "boolean" || typeof singleAccount.running === "boolean";

    const isAccountActive =
      singleAccount.connected === true ||
      singleAccount.running === true ||
      (!hasExplicitRuntimeStatus && isProbeSuccessful);

    if (isAccountActive) {
      activeConnectedCount += 1;
    }
    if (singleAccount.configured) {
      activeConfiguredCount += 1;
    }
    if (singleAccount.enabled) {
      activeEnabledCount += 1;
    }
  }

  return {
    total: accountsList.length,
    connected: activeConnectedCount,
    configured: activeConfiguredCount,
    enabled: activeEnabledCount,
  };
}

function ChannelReceiptStatusBoundary(props: {
  read: ChannelRead | null;
  retainedError: string | null;
  children: (isReadPending: boolean, resolvedError: string | null) => JSX.Element;
}) {
  return (
    <Show when={props.read} keyed fallback={props.children(false, props.retainedError)}>
      {(activeReceipt) => {
        const asyncCompletionMemo = createMemo(async () => {
          const failureString = await activeReceipt.completion;
          if (failureString) {
            throw new Error(failureString);
          }
          return null;
        });
        return (
          <Errored fallback={(err) => props.children(false, formatUiError(err()))}>
            <Loading fallback={props.children(true, props.retainedError)}>
              {props.children(
                isPending(() => asyncCompletionMemo()),
                asyncCompletionMemo(),
              )}
            </Loading>
          </Errored>
        );
      }}
    </Show>
  );
}

export function AgentChannelsPanelComponent(
  props: AgentsPageView["channels"] & {
    context: AgentContext;
    configForm: Record<string, unknown> | null;
    readState: AgentsPageView["readChannels"];
    onSelectPanel: (panel: AgentsPanel) => void;
  },
) {
  const dynamicChannelEntries = createMemo(() =>
    extractUniqueChannelEntries(props.readState().channelsSnapshot),
  );

  return (
    <>
      {renderAgentContextSection(
        props.context,
        t("agents.context.configurationSubtitle"),
        props.onSelectPanel,
      )}
      <ChannelReceiptStatusBoundary
        read={props.readState().channelsRead}
        retainedError={props.readState().channelsError}
      >
        {(_pending, errorMessage) =>
          errorMessage ? <InlineAlert tone="danger">{errorMessage}</InlineAlert> : undefined
        }
      </ChannelReceiptStatusBoundary>
      {!props.readState().channelsSnapshot ? (
        <InlineAlert tone="info">{t("agents.channels.loadHint")}</InlineAlert>
      ) : undefined}
      <SettingsSection
        title={t("agents.channels.title")}
        description={t("agents.channels.subtitle")}
        actions={
          <ChannelReceiptStatusBoundary
            read={props.readState().channelsRead}
            retainedError={props.readState().channelsError}
          >
            {(busyIndicator) => (
              <RefreshButton
                label={t("common.refresh")}
                busy={busyIndicator}
                onClick={props.onRefresh}
              />
            )}
          </ChannelReceiptStatusBoundary>
        }
      >
        <For
          each={dynamicChannelEntries()}
          keyed={(channelEntry) => channelEntry.id}
          fallback={<SettingsEmpty message={t("agents.channels.empty")} />}
        >
          {(channelItem) => {
            const metricsSummary = createMemo(() =>
              calculateChannelAccountsSummary(channelItem().accounts),
            );
            const statusLabelText = () =>
              metricsSummary().total
                ? t("agents.channels.connectedCount", {
                    connected: String(metricsSummary().connected),
                    total: String(metricsSummary().total),
                  })
                : t("agents.channels.noAccounts");

            const configurationLabelText = () =>
              metricsSummary().configured
                ? t("agents.channels.configuredCount", { count: String(metricsSummary().configured) })
                : t("agents.channels.notConfigured");

            const enablementLabelText = () =>
              metricsSummary().total
                ? t("agents.channels.enabledCount", { count: String(metricsSummary().enabled) })
                : t("common.disabled");

            const customConfigExtras = createMemo(() =>
              resolveChannelExtrasFromConfig({
                configForm: props.configForm,
                channelId: channelItem().id,
                fields: SUPPORTED_CHANNEL_EXTRA_KEYS,
              }),
            );

            const compositeMetadataParts = () => [
              channelItem().id,
              configurationLabelText(),
              enablementLabelText(),
              ...customConfigExtras().map((extraItem) => `${extraItem.label}: ${extraItem.value}`),
            ];

            return (
              <SettingsRow
                title={channelItem().label}
                description={compositeMetadataParts().join(" · ")}
                control={
                  <>
                    {metricsSummary().configured === 0 ? (
                      <a
                        class="settings-row__value"
                        href="https://docs.zavorth.ai/channels"
                        target="_blank"
                        rel="noopener"
                      >
                        {t("agents.channels.setupGuide")}
                      </a>
                    ) : undefined}
                    <SettingsStatus
                      kind={
                        metricsSummary().connected > 0
                          ? "ok"
                          : metricsSummary().total
                            ? "warn"
                            : "muted"
                      }
                      label={statusLabelText()}
                    />
                  </>
                }
              />
            );
          }}
        </For>
      </SettingsSection>
    </>
  );
}

export const AgentChannels = AgentChannelsPanelComponent;

