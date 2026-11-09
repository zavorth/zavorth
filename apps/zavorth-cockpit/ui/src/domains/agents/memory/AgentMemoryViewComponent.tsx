import { parseDateStringTimestampMs } from "@zavorth/normalization-core/number-coercion";
import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For, Show } from "solid-js";
import { IconButton } from "../../../components/solid/icon-button.tsx";
import { Icon } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { MarkdownHtml } from "../../../components/solid/markdown-html.tsx";
import { Menu, type MenuEntry } from "../../../components/solid/menu.tsx";
import { RefreshButton } from "../../../components/solid/refresh-button.tsx";
import { SettingsSelect } from "../../../components/solid/settings-select.tsx";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsLoadingSkeleton,
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsStatus,
  SettingsToggleRow,
} from "../../../components/solid/settings-ui.tsx";
import { registerDreamingEnglish } from "../../../i18n/locales/en-dreaming.ts";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import "../../../styles/dreams.css";
import { t } from "../../../lib/reactive/i18n.ts";
import type {
  DreamingEntryEntity,
  DreamingReviewPanelIdentifier,
  DreamingViewPersistenceState,
} from "./AgentDreamingService.ts";
import { AgentMemoryDreamSceneComponent } from "./AgentMemoryDreamSceneComponent.tsx";
import {
  AgentDiaryEmptyState,
  AgentMemoryReadBoundary,
  formatCompactTimestamp,
} from "./AgentMemorySharedComponents.tsx";
import type { DreamingViewProperties } from "./AgentMemoryViewContracts.ts";
import {
  AgentMemoryImportedInsightsComponent,
  AgentMemoryWikiOverviewComponent,
  AgentMemoryWikiPreviewOverlayComponent,
} from "./AgentMemoryWikiComponent.tsx";

const COGNITIVE_PHASE_SEQUENCE = ["light", "rem", "deep"] as const;

const AGENT_MEMORY_MAINTENANCE_COMMANDS = [
  ["dedupeDiary", "onDedupeDreamDiary", "canDedupeDreamDiary"],
  ["repairCache", "onRepairDreamingArtifacts", "canRepairDreamingArtifacts"],
  ["backfill", "onBackfillDiary", "canBackfillDiary"],
  ["reset", "onResetDiary", "canResetDiary"],
] as const;

function formatSourcePathRange(filePath: string, fromLine: number, toLine: number): string {
  return fromLine === toLine ? `${filePath}:${fromLine}` : `${filePath}:${fromLine}-${toLine}`;
}

function sortWaitingItemsByRecency(left: DreamingEntryEntity, right: DreamingEntryEntity): number {
  const leftTimestampMs = parseDateStringTimestampMs(left.lastRecalledAt) ?? Number.NEGATIVE_INFINITY;
  const rightTimestampMs = parseDateStringTimestampMs(right.lastRecalledAt) ?? Number.NEGATIVE_INFINITY;
  if (rightTimestampMs !== leftTimestampMs) {
    return rightTimestampMs - leftTimestampMs;
  }
  if (right.totalSignalCount !== left.totalSignalCount) {
    return right.totalSignalCount - left.totalSignalCount;
  }
  return left.path.localeCompare(right.path);
}

function sortWaitingItemsBySignalDensity(
  left: DreamingEntryEntity,
  right: DreamingEntryEntity,
): number {
  if (right.totalSignalCount !== left.totalSignalCount) {
    return right.totalSignalCount - left.totalSignalCount;
  }
  if (right.phaseHitCount !== left.phaseHitCount) {
    return right.phaseHitCount - left.phaseHitCount;
  }
  return sortWaitingItemsByRecency(left, right);
}

function resolveItemProvenanceDescription(entry: DreamingEntryEntity): string {
  if (entry.groundedCount > 0) {
    return t(
      entry.recallCount > 0 || entry.dailyCount > 0
        ? "dreaming.advanced.originMixed"
        : "dreaming.advanced.originDailyLog",
    );
  }
  return t("dreaming.advanced.originLive");
}

function AgentMemoryControlsSection(props: DreamingViewProperties) {
  const statusSnapshot = () => props.readStatusData();

  const descriptiveSummary = () => {
    if (props.header.configuredDreaming.engineOff) {
      return t("dreaming.header.engineOff");
    }
    const defaultScopeNotice = t("dreaming.toggleConfirmation.subtitle");
    if (!props.active) {
      return defaultScopeNotice;
    }
    const segments = [
      statusSnapshot().nextCycle
        ? `${t("dreaming.status.nextSweepPrefix")} ${statusSnapshot().nextCycle}`
        : null,
      statusSnapshot().timezone,
      statusSnapshot().promotedCount > 0
        ? `${statusSnapshot().promotedCount} ${t("dreaming.status.promotedSuffix")}`
        : null,
    ].filter(Boolean);

    return segments.join(" · ") || defaultScopeNotice;
  };

  return (
    <SettingsGroup>
      <SettingsToggleRow
        title={t("dreaming.header.toggle")}
        description={
          <span class="dreams-controls__status">
            <AgentMemoryReadBoundary on={props.selectedAgentId}>
              {descriptiveSummary()}
            </AgentMemoryReadBoundary>
          </span>
        }
        checked={props.active}
        disabled={!props.header.canUpdateConfig || props.header.configuredDreaming.engineOff}
        saving={props.header.loading}
        onChange={(wantsEnabled) => {
          props.onSetEnabled(wantsEnabled);
          return false;
        }}
        actions={
          <RefreshButton
            label={t("dreaming.header.refresh")}
            busy={props.header.refreshLoading}
            disabled={props.header.loading || props.dreamDiaryLoading}
            onClick={() => props.onRefresh()}
          />
        }
      />
      <div class="settings-row dreams-controls__phases-row">
        <div class="settings-row__text">
          <span class="settings-row__title">{t("dreaming.phase.title")}</span>
        </div>
        <div class="settings-row__control dreams-controls__phases">
          <For each={COGNITIVE_PHASE_SEQUENCE}>
            {(phaseKey) => (
              <AgentMemoryReadBoundary on={props.selectedAgentId}>
                <span
                  class={[
                    "dreams-controls__phase",
                    {
                      "dreams-controls__phase--off":
                        statusSnapshot().phases?.[phaseKey]?.enabled === false,
                    },
                  ]}
                >
                  <SettingsStatus
                    kind={statusSnapshot().phases?.[phaseKey]?.enabled === true ? "ok" : "muted"}
                    label={t(`dreaming.phase.${phaseKey}`)}
                  />
                </span>
              </AgentMemoryReadBoundary>
            )}
          </For>
        </div>
      </div>
      <AgentMemoryReadBoundary
        read={props.readStatus}
        on={props.selectedAgentId}
        errorClass="dreams__controls-error"
      />
      {props.statusError ? (
        <div class="dreams__controls-error">{props.statusError}</div>
      ) : undefined}
    </SettingsGroup>
  );
}

type ParsedDiarySection = {
  date: string;
  body: string;
};

const MARKER_DIARY_BEGIN = /<!--\s*zavorth:dreaming:diary:start\s*-->/;
const MARKER_DIARY_FINISH = /<!--\s*zavorth:dreaming:diary:end\s*-->/;

function parseRawDiaryDocument(rawDocument: string): ParsedDiarySection[] {
  let activePayload = rawDocument;
  const beginMatch = MARKER_DIARY_BEGIN.exec(rawDocument);
  const finishMatch = MARKER_DIARY_FINISH.exec(rawDocument);

  if (beginMatch && finishMatch && finishMatch.index > beginMatch.index) {
    activePayload = rawDocument.slice(beginMatch.index + beginMatch[0].length, finishMatch.index);
  }

  const collectedSections: ParsedDiarySection[] = [];
  const rawSubSections = activePayload.split(/\n---\n/);

  for (const block of rawSubSections) {
    const lines = block.trim().split("\n");
    let recordedDate = "";
    const contentLines: string[] = [];

    for (const rawLine of lines) {
      const trimmedLine = rawLine.trim();
      if (!recordedDate && trimmedLine.startsWith("*") && trimmedLine.endsWith("*") && trimmedLine.length > 2) {
        recordedDate = trimmedLine.slice(1, -1);
        continue;
      }
      if (trimmedLine.startsWith("#") || trimmedLine.startsWith("<!--")) {
        continue;
      }
      if (trimmedLine.length > 0) {
        contentLines.push(trimmedLine);
      }
    }

    if (contentLines.length > 0) {
      collectedSections.push({ date: recordedDate, body: contentLines.join("\n") });
    }
  }

  return collectedSections;
}

function sanitizeDiaryParagraphs(unfilteredBody: string): string[] {
  return unfilteredBody
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        line !== "What Happened" &&
        line !== "Reflections" &&
        line !== "Candidates" &&
        line !== "Possible Lasting Updates",
    )
    .map((line) =>
      line
        .replace(/\s*\[memory\/[^\]]+\]/g, "")
        .replace(/^(?:\d+\.\s+|-\s+(?:\[[^\]]+\]\s+)?(?:[a-z_]+:\s+)?)/i, "")
        .replace(/^(?:likely_durable|likely_situational|unclear):\s+/i, "")
        .trim(),
    )
    .filter((line) => line.length > 0);
}

function DiaryDatePaginationBar(props: {
  entries: ParsedDiarySection[];
  selectedPage: number;
  onSelect: (targetIndex: number) => void;
}) {
  const activeRecord = () => props.entries[props.selectedPage];

  return (
    <div class="dreams-diary__pager">
      <Show
        when={props.entries.length > 1}
        fallback={
          <Show when={activeRecord()?.date}>
            {(dateStr) => <time class="dreams-diary__date">{dateStr()}</time>}
          </Show>
        }
      >
        <SettingsSelect
          class="dreams-diary__dates"
          aria-label={t("dreaming.diary.title")}
          value={String(props.selectedPage)}
          options={props.entries.map((item, index) => ({
            value: String(index),
            label: item.date ? formatShortenedDiaryDate(item.date) : String(props.entries.length - index),
          }))}
          onChange={(evt) => props.onSelect(Number(evt.currentTarget.value))}
        />
        <span class="dreams-diary__steps">
          <IconButton
            icon="chevronLeft"
            label={t("dreaming.diary.older")}
            disabled={props.selectedPage >= props.entries.length - 1}
            onClick={() => props.onSelect(props.selectedPage + 1)}
          />
          <IconButton
            icon="chevronRight"
            label={t("dreaming.diary.newer")}
            disabled={props.selectedPage <= 0}
            onClick={() => props.onSelect(props.selectedPage - 1)}
          />
        </span>
      </Show>
    </div>
  );
}

function formatShortenedDiaryDate(dateString: string): string {
  const parsedTimestamp = parseDateStringTimestampMs(dateString);
  if (parsedTimestamp === undefined) {
    return dateString;
  }
  const dateInstance = new Date(parsedTimestamp);
  const isCurrentYear = dateInstance.getFullYear() === new Date().getFullYear();

  return dateInstance.toLocaleString([], {
    month: "short",
    day: "numeric",
    ...(isCurrentYear ? {} : { year: "numeric" as const }),
    hour: "numeric",
    minute: "2-digit",
  });
}

function DreamDiaryEntryCard(props: {
  entries: ParsedDiarySection[];
  selectedPage: number;
  missing: boolean;
  onSelect: (index: number) => void;
}) {
  const currentEntry = createMemo(() => props.entries[props.selectedPage]);

  return (
    <Show
      when={currentEntry()}
      fallback={
        <AgentDiaryEmptyState
          message={t(props.missing ? "dreaming.diary.noDreamsYet" : "dreaming.diary.waitingTitle")}
          hint={t(props.missing ? "dreaming.diary.noDreamsHint" : "dreaming.diary.waitingHint")}
        />
      }
    >
      <article class="dreams-diary__entry">
        <DiaryDatePaginationBar
          entries={props.entries}
          selectedPage={props.selectedPage}
          onSelect={props.onSelect}
        />
        <Show when={currentEntry()} keyed>
          {(entryData) => (
            <div class="dreams-diary__prose">
              <For each={sanitizeDiaryParagraphs(entryData.body)} keyed={false}>
                {(paragraphText, index) => (
                  <MarkdownHtml
                    as="p"
                    class="dreams-diary__para"
                    style={{ "animation-delay": `${0.1 + index * 0.15}s` }}
                    markdown={paragraphText()}
                  />
                )}
              </For>
            </div>
          )}
        </Show>
      </article>
    </Show>
  );
}

function AgentMemoryDiaryPresentationSection(props: DreamingViewProperties) {
  const viewStore = () => props.viewState;
  const isInitialLoadPending = createMemo(
    () => props.dreamDiaryContent === null && props.dreamDiaryLoading,
  );

  return (
    <section class="dreams-diary">
      <SettingsSection title={t("dreaming.diary.title")}>
        <AgentMemoryReadBoundary
          on={[props.selectedAgentId, isInitialLoadPending()]}
          errorClass="dreams-diary__error"
          fallback={<AgentDiaryEmptyState message={t("dreaming.diary.reloading")} />}
        >
          {(() => {
            const parsedList = createMemo(() =>
              parseRawDiaryDocument(props.readDiary() ?? "").toReversed(),
            );
            return (
              <DreamDiaryEntryCard
                entries={parsedList()}
                selectedPage={Math.max(0, Math.min(viewStore().diaryPage, parsedList().length - 1))}
                missing={props.readDiary() === null}
                onSelect={(pageIndex) => {
                  props.onViewStateChange((draft) => {
                    draft.diaryPage = pageIndex;
                  });
                }}
              />
            );
          })()}
        </AgentMemoryReadBoundary>
      </SettingsSection>
    </section>
  );
}

function ReviewFolderAccordionRow(props: {
  owner: DreamingViewProperties;
  panel: DreamingReviewPanelIdentifier;
  title: string;
  description: string;
  count?: number;
  children?: JSX.Element;
}) {
  const isExpanded = () => props.owner.viewState.openReviewPanel === props.panel;
  const panelHtmlId = () => `dreams-review-${props.panel}`;

  return (
    <>
      <button
        type="button"
        class="settings-row settings-row--nav dreams-review__row"
        aria-expanded={isExpanded() ? "true" : "false"}
        aria-controls={panelHtmlId()}
        onClick={() => {
          props.owner.onViewStateChange((draft) => {
            draft.openReviewPanel = isExpanded() ? null : props.panel;
          });
        }}
      >
        <span class="settings-row__text">
          <span class="settings-row__title">{props.title}</span>
          <span class="settings-row__desc">{props.description}</span>
        </span>
        <span class="settings-row__control">
          <Show when={props.count}>
            <span class="settings-row__value">{props.count}</span>
          </Show>
          <span class="settings-row__chevron">
            <Icon name="chevronRight" />
          </span>
        </span>
      </button>
      <Show when={isExpanded()}>
        <div id={panelHtmlId()} class="dreams-review__panel">
          {props.children}
        </div>
      </Show>
    </>
  );
}

function RenderedReviewItemCollection(props: {
  entries: DreamingEntryEntity[];
  emptyKey: string;
  meta: (item: DreamingEntryEntity) => string[];
}) {
  return (
    <Show when={props.entries.length > 0} fallback={<SettingsEmpty message={t(props.emptyKey)} />}>
      <For each={props.entries} keyed={(item) => item.key}>
        {(entry) => (
          <article class="dreams-review__entry" data-entry-key={entry().key}>
            <p class="dreams-review__snippet">{entry().snippet}</p>
            <p class="dreams-review__meta">
              <code>{formatSourcePathRange(entry().path, entry().startLine, entry().endLine)}</code>
              {props
                .meta(entry())
                .filter((token) => token.length > 0)
                .map((token) => ` · ${token}`)
                .join("")}
            </p>
          </article>
        )}
      </For>
    </Show>
  );
}

function AgentMemoryMaintenanceActionMenu(props: DreamingViewProperties) {
  const menuIdentifier = createUniqueId();
  const availableEntries = (): MenuEntry[] =>
    AGENT_MEMORY_MAINTENANCE_COMMANDS.map(([actionKey, , requiredPermission]) => ({
      id: actionKey,
      label: t(`dreaming.scene.${actionKey}`),
      disabled:
        !props.access[requiredPermission] || props.modeSaving || props.dreamDiaryActionLoading,
    }));

  return (
    <Menu
      id={menuIdentifier}
      lazy
      class="dreams-review__menu"
      label={t("browser.moreActions")}
      placement="bottom-end"
      pointerFocus="trigger"
      triggerClass="zc-icon-button"
      trigger={<Icon name="moreHorizontal" />}
      items={availableEntries()}
      onSelect={(selectedItem) => {
        const targetCommand = AGENT_MEMORY_MAINTENANCE_COMMANDS.find(
          ([label]) => label === selectedItem.id,
        );
        if (targetCommand) {
          props[targetCommand[1]]();
        }
      }}
    />
  );
}

function AgentMemoryInspectionReviewPanel(props: DreamingViewProperties) {
  const currentView = () => props.viewState;
  const statusInfo = () => props.readStatusData();

  const groundedEntriesList = createMemo(() =>
    statusInfo().shortTermEntries.filter((item) => item.groundedCount > 0),
  );

  const waitingEntriesSorted = createMemo(() =>
    statusInfo().shortTermEntries.toSorted(
      currentView().advancedWaitingSort === "signals"
        ? sortWaitingItemsBySignalDensity
        : sortWaitingItemsByRecency,
    ),
  );

  return (
    <SettingsSection
      title={t("dreaming.advanced.eyebrow")}
      actions={
        <>
          <Show when={props.dreamDiaryActionLoading}>
            <SettingsStatus kind="running" label={t("dreaming.scene.working")} />
          </Show>
          <AgentMemoryMaintenanceActionMenu {...props} />
        </>
      }
      notice={
        <Show when={props.dreamDiaryActionMessage}>
          {(notice) => (
            <InlineAlert tone={notice().kind === "success" ? "success" : "danger"} role="status">
              <div class="row wrap items-center gap-2">
                <span>{notice().text}</span>
                {props.dreamDiaryActionArchivePath ? (
                  <button
                    class="btn btn--subtle btn--sm"
                    disabled={props.dreamDiaryActionLoading}
                    onClick={() => props.onCopyDreamingArchivePath()}
                  >
                    {t("dreaming.wiki.copyArchivePath")}
                  </button>
                ) : undefined}
              </div>
            </InlineAlert>
          )}
        </Show>
      }
    >
      <AgentMemoryReadBoundary
        on={props.selectedAgentId}
        fallback={<SettingsLoadingSkeleton rows={3} />}
      >
        <ReviewFolderAccordionRow
          owner={props}
          panel="waiting"
          title={t("dreaming.advanced.shortTermTitle")}
          description={t("dreaming.advanced.shortTermDescription")}
          count={statusInfo().shortTermCount}
        >
          <Show when={waitingEntriesSorted().length > 1}>
            <div class="dreams-review__tools">
              <SettingsSegmented<DreamingViewPersistenceState["advancedWaitingSort"]>
                value={currentView().advancedWaitingSort}
                ariaLabel={t("dreaming.advanced.shortTermTitle")}
                options={[
                  { value: "recent", label: t("dreaming.advanced.sortRecent") },
                  { value: "signals", label: t("dreaming.advanced.sortSignals") },
                ]}
                onChange={(mode) => {
                  props.onViewStateChange((draft) => {
                    draft.advancedWaitingSort = mode;
                  });
                }}
              />
            </div>
          </Show>
          <RenderedReviewItemCollection
            entries={waitingEntriesSorted()}
            emptyKey="dreaming.advanced.emptyShortTerm"
            meta={(item) => [
              resolveItemProvenanceDescription(item),
              `${item.totalSignalCount} ${t("dreaming.stats.signals").toLowerCase()}`,
              item.recallCount > 0 ? `${item.recallCount} recall` : "",
              item.dailyCount > 0 ? `${item.dailyCount} daily` : "",
              item.groundedCount > 0
                ? `${item.groundedCount} ${t("dreaming.stats.grounded").toLowerCase()}`
                : "",
              item.phaseHitCount > 0 ? `${item.phaseHitCount} phase hit` : "",
            ]}
          />
        </ReviewFolderAccordionRow>
        <ReviewFolderAccordionRow
          owner={props}
          panel="promotions"
          title={t("dreaming.advanced.promotedTitle")}
          description={t("dreaming.advanced.promotedDescription")}
          count={statusInfo().promotedEntries.length}
        >
          <RenderedReviewItemCollection
            entries={statusInfo().promotedEntries}
            emptyKey="dreaming.advanced.emptyPromoted"
            meta={(item) => [
              resolveItemProvenanceDescription(item),
              item.promotedAt
                ? `${t("dreaming.advanced.updatedPrefix")} ${formatCompactTimestamp(item.promotedAt)}`
                : "",
              item.groundedCount > 0
                ? `${item.groundedCount} ${t("dreaming.stats.grounded").toLowerCase()}`
                : "",
              item.totalSignalCount > 0
                ? `${item.totalSignalCount} ${t("dreaming.stats.signals").toLowerCase()}`
                : "",
            ]}
          />
        </ReviewFolderAccordionRow>
        <ReviewFolderAccordionRow
          owner={props}
          panel="dailyLog"
          title={t("dreaming.advanced.stagedTitle")}
          description={t("dreaming.advanced.stagedDescription")}
          count={groundedEntriesList().length}
        >
          <Show when={groundedEntriesList().length > 0}>
            <div class="dreams-review__tools">
              <button
                class="btn btn--sm"
                disabled={
                  !props.access.canResetGroundedShortTerm ||
                  props.modeSaving ||
                  props.dreamDiaryActionLoading
                }
                onClick={() => props.onResetGroundedShortTerm()}
              >
                {t("dreaming.scene.clearGrounded")}
              </button>
            </div>
          </Show>
          <RenderedReviewItemCollection
            entries={groundedEntriesList()}
            emptyKey="dreaming.advanced.emptyGrounded"
            meta={(item) => [
              t("dreaming.advanced.originDailyLog"),
              item.groundedCount > 0
                ? `${item.groundedCount} ${t("dreaming.stats.grounded").toLowerCase()}`
                : "",
              item.recallCount > 0 ? `${item.recallCount} recall` : "",
              item.dailyCount > 0 ? `${item.dailyCount} daily` : "",
            ]}
          />
        </ReviewFolderAccordionRow>
      </AgentMemoryReadBoundary>
      <Show
        when={props.memoryWikiEnabled}
        fallback={
          <SettingsRow
            title={t("dreaming.wiki.unavailable")}
            description={
              <>
                {t("dreaming.wiki.unavailablePluginPrefix")} <code>memory-wiki</code>{" "}
                {t("dreaming.wiki.unavailablePluginSuffix")} {t("dreaming.wiki.enablePrefix")}{" "}
                <code>plugins.entries.memory-wiki.enabled = true</code>
                {t("dreaming.wiki.enableSuffix")}
              </>
            }
            control={
              <button
                class="btn btn--sm"
                disabled={props.configOpening || !props.access.canOpenConfig}
                aria-busy={props.configOpening ? "true" : undefined}
                onClick={() => void props.onOpenConfig()}
              >
                {t(props.configOpening ? "common.loading" : "dreaming.wiki.openConfig")}
              </button>
            }
          />
        }
      >
        <ReviewFolderAccordionRow
          owner={props}
          panel="insights"
          title={t("dreaming.wiki.insightsTab")}
          description={t("dreaming.wiki.insightsExplainer")}
        >
          <AgentMemoryReadBoundary
            on={[
              props.selectedAgentId,
              props.wikiImportInsights === null && props.wikiImportInsightsLoading,
            ]}
            errorClass="dreams-diary__error"
            fallback={<AgentDiaryEmptyState message={t("dreaming.wiki.loadingInsights")} />}
          >
            <AgentMemoryImportedInsightsComponent owner={props} data={props.readImports()} />
          </AgentMemoryReadBoundary>
        </ReviewFolderAccordionRow>
        <ReviewFolderAccordionRow
          owner={props}
          panel="wiki"
          title={t("dreaming.wiki.wikiTab")}
          description={t("dreaming.wiki.wikiExplainer")}
        >
          <AgentMemoryReadBoundary
            on={[props.selectedAgentId, props.wikiOverview === null && props.wikiOverviewLoading]}
            errorClass="dreams-diary__error"
            fallback={<AgentDiaryEmptyState message={t("dreaming.wiki.loadingWiki")} />}
          >
            <AgentMemoryWikiOverviewComponent owner={props} data={props.readOverview()} />
          </AgentMemoryReadBoundary>
        </ReviewFolderAccordionRow>
      </Show>
    </SettingsSection>
  );
}

registerSettingsEnglish();
registerDreamingEnglish();

export function AgentMemoryViewComponent(props: DreamingViewProperties) {
  return (
    <div class="settings-page dreams-page">
      <div class="dreams-page__stage">
        <AgentMemoryDreamSceneComponent {...props} />
        <AgentMemoryControlsSection {...props} />
      </div>
      <AgentMemoryDiaryPresentationSection {...props} />
      <AgentMemoryInspectionReviewPanel {...props} />
      <AgentMemoryWikiPreviewOverlayComponent {...props} />
    </div>
  );
}
