import type { JSX } from "@solidjs/web";
import { createMemo, Errored, For, Loading, Show } from "solid-js";
import "../../../components/modal-dialog.tsx";
import { Icon } from "../../../components/solid/icon.tsx";
import { SettingsStatus } from "../../../components/solid/settings-ui.tsx";
import { i18n } from "../../../i18n/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { pathDisplayName } from "../../../lib/path-display.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import type {
  WikiImportInsightsModel,
  WikiInsightCardItem,
  WikiOverviewModel,
  WikiOverviewRecord,
} from "./AgentDreamingService.ts";
import { AgentDiaryEmptyState, formatCompactTimestamp } from "./AgentMemorySharedComponents.tsx";
import type { DreamingViewProperties } from "./AgentMemoryViewContracts.ts";

function translateWikiEntityCount(
  countType: "page" | "claimRow" | "openQuestion" | "contradiction",
  quantity: number,
): string {
  const pluralSuffix = quantity === 1 ? "One" : "s";
  return t(`dreaming.wiki.counts.${countType}${pluralSuffix}`, { count: String(quantity) });
}

function translateImportQuantity(category: "chat" | "signal", quantity: number): string {
  const pluralSuffix = quantity === 1 ? "One" : "s";
  return t(`dreaming.wiki.counts.${category}${pluralSuffix}`, { count: String(quantity) });
}

function generateClusterHeadingSummary(cluster: WikiOverviewModel["clusters"][number]): string {
  const details = [
    t("dreaming.wiki.sectionPageSummary", {
      label: cluster.label,
      count: translateWikiEntityCount("page", cluster.itemCount),
    }),
  ];
  if (cluster.claimCount > 0) {
    details.push(translateWikiEntityCount("claimRow", cluster.claimCount));
  }
  if (cluster.questionCount > 0) {
    const pagesWithInquiries = cluster.items.filter((item) => item.questionCount > 0).length;
    const inquiryCountText = translateWikiEntityCount("openQuestion", cluster.questionCount);
    details.push(
      pagesWithInquiries > 0
        ? t("dreaming.wiki.questionCountOnPages", {
            questionCount: inquiryCountText,
            pageCount: translateWikiEntityCount("page", pagesWithInquiries),
          })
        : inquiryCountText,
    );
  }
  if (cluster.contradictionCount > 0) {
    details.push(translateWikiEntityCount("contradiction", cluster.contradictionCount));
  }
  return details.join(" · ");
}

export function AgentMemoryWikiPreviewOverlayComponent(props: DreamingViewProperties) {
  const previewState = createMemo(() => props.wikiPreview?.request);

  return (
    <Show when={previewState()} keyed>
      {(activeRequest) => {
        const resolveActiveTarget = () => props.wikiPreview ?? activeRequest;
        const activeReadHandle = createMemo(() => props.wikiPreview?.readKey);
        const modificationBadge = () => {
          const timestamp = resolveActiveTarget().page.updatedAt;
          return timestamp ? ` · ${formatCompactTimestamp(timestamp)}` : "";
        };

        return (
          <zavorth-modal-dialog
            label={resolveActiveTarget().page.title || t("dreaming.wiki.previewFallbackTitle")}
            style="--zavorth-modal-width: 1120px"
            onModal-cancel={() => props.onCloseWikiPreview()}
          >
            <div class="dreams-diary__preview-panel">
              <div class="dreams-diary__preview-header">
                <div>
                  <div class="dreams-diary__preview-title">
                    {resolveActiveTarget().page.title || t("dreaming.wiki.previewFallbackTitle")}
                  </div>
                  <div class="dreams-diary__preview-meta">
                    {resolveActiveTarget().page.path} {modificationBadge()}
                  </div>
                </div>
              </div>
              <div class="dreams-diary__preview-body">
                <Errored
                  fallback={(failureReason) => (
                    <div class="dreams-diary__error">{formatUiError(failureReason())}</div>
                  )}
                >
                  <Loading
                    on={activeReadHandle()}
                    fallback={
                      <div class="dreams-diary__empty-text">{t("dreaming.wiki.loadingPage")}</div>
                    }
                  >
                    <Show when={props.wikiPreview?.readPage()}>
                      {(pageData) => (
                        <>
                          {pageData().truncated === true ? (
                            <div class="dreams-diary__preview-hint">
                              {pageData().totalLines != null
                                ? t("dreaming.wiki.previewTruncatedWithTotal", {
                                    count: String(pageData().totalLines),
                                  })
                                : t("dreaming.wiki.previewTruncated")}
                            </div>
                          ) : undefined}
                          <pre class="dreams-diary__preview-pre">{pageData().content}</pre>
                        </>
                      )}
                    </Show>
                  </Loading>
                </Errored>
              </div>
              <zavorth-modal-actions class="dreams-diary__preview-footer">
                <button
                  type="button"
                  class="btn btn--subtle btn--sm"
                  onClick={() => props.onCloseWikiPreview()}
                >
                  {t("dreaming.wiki.close")}
                </button>
              </zavorth-modal-actions>
            </div>
          </zavorth-modal-dialog>
        );
      }}
    </Show>
  );
}

type InsightCardVariant =
  | { kind: "import"; item: WikiInsightCardItem }
  | { kind: "wiki"; item: WikiOverviewRecord };

function renderBulletEntries(sectionHeadingKey: string, bulletItems: string[]) {
  return bulletItems.length > 0 ? (
    <div class="dreams-review__wiki-list">
      <strong>{t(sectionHeadingKey)}</strong>
      <ul>
        <For each={bulletItems} keyed={false}>
          {(bulletText) => <li>{bulletText()}</li>}
        </For>
      </ul>
    </div>
  ) : undefined;
}

function renderKeyValueItem(itemLabelKey: string, itemValue: string | undefined) {
  return itemValue ? (
    <p class="dreams-review__wiki-line">
      <strong>{t(itemLabelKey)}</strong> {itemValue}
    </p>
  ) : undefined;
}

function renderInsightDetailedContent(cardData: InsightCardVariant) {
  if (cardData.kind === "import") {
    const importCard = cardData.item;
    return (
      <>
        {renderBulletEntries("dreaming.wiki.candidateSignals", importCard.candidateSignals)}
        {renderBulletEntries("dreaming.wiki.corrections", importCard.correctionSignals)}
        {importCard.preferenceSignals.length > 0 ? (
          <p class="dreams-review__wiki-line">{importCard.preferenceSignals.join(" · ")}</p>
        ) : undefined}
        <div class="dreams-review__wiki-list">
          <strong>{t("dreaming.wiki.importDetails")}</strong>
          {renderKeyValueItem("dreaming.wiki.startedWith", importCard.firstUserLine)}
          {renderKeyValueItem(
            "dreaming.wiki.endedOn",
            importCard.lastUserLine !== importCard.firstUserLine
              ? importCard.lastUserLine
              : undefined,
          )}
          {renderKeyValueItem(
            "dreaming.wiki.messages",
            `${t("dreaming.wiki.counts.userMessages", {
              count: String(importCard.userMessageCount),
            })} · ${t("dreaming.wiki.counts.assistantMessages", {
              count: String(importCard.assistantMessageCount),
            })}`,
          )}
          {renderKeyValueItem("dreaming.wiki.riskReasons", importCard.riskReasons.join(", "))}
          {renderKeyValueItem("dreaming.wiki.labels", importCard.labels.join(", "))}
        </div>
      </>
    );
  }

  const wikiCard = cardData.item;
  return (
    <>
      {renderBulletEntries("dreaming.wiki.claims", wikiCard.claims)}
      {renderBulletEntries("dreaming.wiki.openQuestions", wikiCard.questions)}
      {renderBulletEntries("dreaming.wiki.contradictions", wikiCard.contradictions)}
      <div class="dreams-review__wiki-list">
        <strong>{t("dreaming.wiki.pageDetails")}</strong>
        {renderKeyValueItem("dreaming.wiki.wikiPage", wikiCard.pagePath)}
        {renderKeyValueItem("dreaming.wiki.id", wikiCard.id)}
      </div>
    </>
  );
}

function AgentMemoryWikiInsightRowComponent(props: {
  owner: DreamingViewProperties;
  card: InsightCardVariant;
}) {
  const ownerContext = () => props.owner;
  const itemData = () => props.card.item;
  const storageGroupKey = () =>
    props.card.kind === "import" ? "expandedInsightCards" : "expandedWikiCards";

  const isRowExpanded = createMemo(
    () => ownerContext().viewState[storageGroupKey()][itemData().pagePath] === true,
  );
  const isDirectNavigationTarget = () =>
    props.card.kind === "wiki" && props.card.item.kind === "report";

  const synopsisText = () => {
    const targetCard = props.card;
    return targetCard.kind === "import" ? targetCard.item.summary : targetCard.item.snippet;
  };

  const statusToneDescriptor = () => {
    const activeCard = props.card;
    if (activeCard.kind !== "import") {
      return null;
    }
    return activeCard.item.digestStatus === "withheld"
      ? { kind: "warn" as const, key: "dreaming.wiki.risk.needsReview" }
      : activeCard.item.riskLevel === "high"
        ? { kind: "danger" as const, key: "dreaming.wiki.risk.high" }
        : { kind: "muted" as const, key: `dreaming.wiki.risk.${activeCard.item.riskLevel}` };
  };

  const metaInformation = () => {
    const cardInstance = props.card;
    return [
      itemData().updatedAt
        ? formatCompactTimestamp(itemData().updatedAt!)
        : pathDisplayName(itemData().pagePath),
      cardInstance.kind === "import" && cardInstance.item.activeBranchMessages > 0
        ? t("dreaming.wiki.counts.messages", {
            count: String(cardInstance.item.activeBranchMessages),
          })
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <article
      class="dreams-review__wiki-item"
      data-import-page={props.card.kind === "import" ? itemData().pagePath : undefined}
      data-wiki-page={props.card.kind === "wiki" ? itemData().pagePath : undefined}
    >
      <button
        type="button"
        class="settings-row settings-row--nav dreams-review__row"
        aria-expanded={isDirectNavigationTarget() ? undefined : isRowExpanded() ? "true" : "false"}
        onClick={() => {
          if (isDirectNavigationTarget()) {
            void ownerContext().onOpenWikiPage(itemData().pagePath);
            return;
          }
          const group = storageGroupKey();
          const targetPath = itemData().pagePath;
          ownerContext().onViewStateChange((draftState) => {
            draftState[group][targetPath] = !draftState[group][targetPath];
          });
        }}
      >
        <span class="settings-row__text">
          <span class="settings-row__title">{itemData().title}</span>
          <Show when={synopsisText()}>
            <span class={["settings-row__desc", { "dreams-review__gist": !isRowExpanded() }]}>
              {synopsisText()}
            </span>
          </Show>
        </span>
        <span class="settings-row__control">
          <Show when={statusToneDescriptor()}>
            {(indicator) => <SettingsStatus kind={indicator().kind} label={t(indicator().key)} />}
          </Show>
          <span class="settings-row__chevron">
            <Icon name="chevronRight" />
          </span>
        </span>
      </button>
      <Show when={isRowExpanded() && !isDirectNavigationTarget()}>
        <div class="dreams-review__wiki-detail">
          <p class="dreams-review__meta">{metaInformation()}</p>
          {renderInsightDetailedContent(props.card)}
          <div>
            <button
              type="button"
              class="btn btn--sm"
              onClick={() => void ownerContext().onOpenWikiPage(itemData().pagePath)}
            >
              {t(
                props.card.kind === "import"
                  ? "dreaming.wiki.openSourcePage"
                  : "dreaming.wiki.openWikiPage",
              )}
            </button>
          </div>
        </div>
      </Show>
    </article>
  );
}

function AgentMemoryWikiClusterSection(props: {
  heading: string;
  note?: string;
  children: JSX.Element;
}) {
  return (
    <section class="dreams-review__cluster">
      <h3 class="dreams-review__cluster-heading">{props.heading}</h3>
      <Show when={props.note}>
        <p class="dreams-review__meta">{props.note}</p>
      </Show>
      {props.children}
    </section>
  );
}

function BoundedItemsThresholdNotice(props: {
  truncated: boolean;
  returned: number;
  total: number;
}) {
  return (
    <Show when={props.truncated}>
      <p class="dreams-review__meta dreams-review__bounded">
        {t("dreaming.wiki.boundedResults", {
          returned: props.returned.toLocaleString(i18n.getLocale()),
          total: props.total.toLocaleString(i18n.getLocale()),
        })}
      </p>
    </Show>
  );
}

export function AgentMemoryImportedInsightsComponent(props: {
  owner: DreamingViewProperties;
  data: WikiImportInsightsModel | null;
}) {
  const insightClusters = () => props.data?.clusters ?? [];
  const totalItemSum = createMemo(() =>
    insightClusters().reduce((sum, cluster) => sum + cluster.itemCount, 0),
  );

  const formatClusterTitle = (clusterItem: WikiImportInsightsModel["clusters"][number]) =>
    [
      clusterItem.label,
      translateImportQuantity("chat", clusterItem.itemCount),
      ...(clusterItem.highRiskCount > 0
        ? [t("dreaming.wiki.counts.sensitive", { count: String(clusterItem.highRiskCount) })]
        : []),
      ...(clusterItem.preferenceSignalCount > 0
        ? [translateImportQuantity("signal", clusterItem.preferenceSignalCount)]
        : []),
    ].join(" · ");

  const formatClusterNote = (clusterItem: WikiImportInsightsModel["clusters"][number]) =>
    clusterItem.withheldCount > 0
      ? t(
          clusterItem.withheldCount === 1
            ? "dreaming.wiki.withheldDigestOne"
            : "dreaming.wiki.withheldDigests",
          { count: String(clusterItem.withheldCount) },
        )
      : undefined;

  return (
    <Show
      when={insightClusters().length > 0}
      fallback={
        <AgentDiaryEmptyState
          message={t("dreaming.wiki.noInsights")}
          hint={t("dreaming.wiki.noInsightsHint")}
        />
      }
    >
      <BoundedItemsThresholdNotice
        truncated={props.data?.truncated ?? false}
        returned={totalItemSum()}
        total={props.data?.totalItems ?? 0}
      />
      <For each={insightClusters()} keyed={(c) => c.key}>
        {(cluster) => (
          <AgentMemoryWikiClusterSection
            heading={formatClusterTitle(cluster())}
            note={formatClusterNote(cluster())}
          >
            <For each={cluster().items} keyed={(i) => i.pagePath}>
              {(childItem) => (
                <AgentMemoryWikiInsightRowComponent
                  owner={props.owner}
                  card={{ kind: "import", item: childItem() }}
                />
              )}
            </For>
          </AgentMemoryWikiClusterSection>
        )}
      </For>
    </Show>
  );
}

export function AgentMemoryWikiOverviewComponent(props: {
  owner: DreamingViewProperties;
  data: WikiOverviewModel | null;
}) {
  const overviewClusters = () => props.data?.clusters ?? [];
  const aggregatedCount = createMemo(() =>
    overviewClusters().reduce((sum, cluster) => sum + cluster.itemCount, 0),
  );

  const aggregateSummaryLine = () =>
    (
      [
        ["page", props.data?.totalPages ?? 0],
        ["claimRow", props.data?.totalClaims ?? 0],
        ["openQuestion", props.data?.totalQuestions ?? 0],
        ["contradiction", props.data?.totalContradictions ?? 0],
      ] as const
    )
      .filter(([metricType, total]) => metricType === "page" || total > 0)
      .map(([metricType, total]) => translateWikiEntityCount(metricType, total))
      .join(" · ");

  return (
    <Show
      when={overviewClusters().length > 0}
      fallback={
        <AgentDiaryEmptyState
          message={t("dreaming.wiki.emptyWiki")}
          hint={t("dreaming.wiki.emptyWikiHint")}
        />
      }
    >
      <p class="dreams-review__meta dreams-review__bounded">{aggregateSummaryLine()}</p>
      <BoundedItemsThresholdNotice
        truncated={props.data?.truncated ?? false}
        returned={aggregatedCount()}
        total={props.data?.totalItems ?? 0}
      />
      <For each={overviewClusters()} keyed={(c) => c.key}>
        {(cluster) => (
          <AgentMemoryWikiClusterSection heading={generateClusterHeadingSummary(cluster())}>
            <For each={cluster().items} keyed={(i) => i.pagePath}>
              {(childItem) => (
                <AgentMemoryWikiInsightRowComponent
                  owner={props.owner}
                  card={{ kind: "wiki", item: childItem() }}
                />
              )}
            </For>
          </AgentMemoryWikiClusterSection>
        )}
      </For>
    </Show>
  );
}
