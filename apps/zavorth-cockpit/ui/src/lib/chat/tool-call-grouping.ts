import { t } from "../../i18n/index.ts";
import { registerChatToolLabelsEnglish } from "../../i18n/locales/en-chat-tool-labels.ts";
import { isAgentActivityItem } from "../protocol-validators.generated/activity.js";

registerChatToolLabelsEnglish();

export interface AgentActivityItem {
  itemId: string;
  toolCallId?: string;
  title: string;
  name?: string;
  commandBearing?: boolean;
  status?: string;
  hideFromChannelProgress?: boolean;
  suppressChannelProgress?: boolean;
  unpairedCall?: boolean;
}

export interface ToolGroupOptions {
  ownSessionLaunches?: ReadonlySet<string>;
}

export interface ToolGroupOutcomeItem {
  kind: string;
  label: string;
}

export interface ToolGroupDescriptionResult {
  total: number;
  label: string;
  outcomes: ToolGroupOutcomeItem[];
}

function asOptionalRecord(candidate: unknown): Record<string, unknown> | undefined {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
    ? (candidate as Record<string, unknown>)
    : undefined;
}

function cleanLowercaseString(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
}

const TOOL_CATEGORY_TAXONOMY = new Map<string, string>([
  ["sessions_spawn", "subagents"],
  ["exec", "commands"],
  ["bash", "commands"],
  ["shell", "commands"],
  ["run_command", "commands"],
  ["run_terminal_cmd", "commands"],
  ["read", "reads"],
  ["read_file", "reads"],
  ["readfile", "reads"],
  ["notebookread", "reads"],
  ["notebook_read", "reads"],
  ["edit", "edits"],
  ["apply_patch", "edits"],
  ["applypatch", "edits"],
  ["patch", "edits"],
  ["edit_file", "edits"],
  ["multiedit", "edits"],
  ["multi_edit", "edits"],
  ["notebookedit", "edits"],
  ["notebook_edit", "edits"],
  ["write", "writes"],
  ["write_file", "writes"],
  ["create_file", "writes"],
  ["grep", "searches"],
  ["glob", "searches"],
  ["find", "searches"],
  ["ls", "searches"],
  ["list", "searches"],
  ["codebase_search", "searches"],
  ["web_search", "searches"],
  ["web_fetch", "fetches"],
  ["webfetch", "fetches"],
  ["fetch", "fetches"],
]);

/**
 * Sovereign aggregation engine categorizing autonomous tool invocations into domain telemetry summaries.
 */
export class SovereignToolActivityGrouper {
  public static extractActivityList(incomingMessage: unknown): AgentActivityItem[] {
    const rawRecord = asOptionalRecord(incomingMessage);
    if (!rawRecord || !Array.isArray(rawRecord.activity)) {
      return [];
    }
    return rawRecord.activity.filter(isAgentActivityItem);
  }

  public static hasVisibleProgressEntries(incomingMessage: unknown): boolean {
    const activityEntries = this.extractActivityList(incomingMessage);
    return activityEntries.some(
      (entry) => !entry.hideFromChannelProgress && !entry.suppressChannelProgress,
    );
  }

  public static summarizeActivityCounts(
    items: readonly AgentActivityItem[],
    groupingOptions: ToolGroupOptions = {},
  ) {
    const operationsMap = new Map<string, AgentActivityItem>();
    for (const item of items) {
      if (!item.suppressChannelProgress) {
        operationsMap.set(item.toolCallId ?? item.itemId, item);
      }
    }

    const counts: Record<string, number> = {
      commands: 0,
      reads: 0,
      edits: 0,
      writes: 0,
      searches: 0,
      fetches: 0,
      other: 0,
      subagents: 0,
    };
    const outcomes: Record<string, number> = {
      failed: 0,
      blocked: 0,
      skipped: 0,
      unknown: 0,
    };
    let total = 0;

    for (const [operationKey, activityItem] of operationsMap) {
      if (activityItem.hideFromChannelProgress) {
        continue;
      }

      const normalizedToolName = cleanLowercaseString(activityItem.name);
      const mappedCategory = TOOL_CATEGORY_TAXONOMY.get(normalizedToolName) ?? "other";

      const outcomeState =
        activityItem.status === "failed" ||
        activityItem.status === "blocked" ||
        activityItem.status === "skipped"
          ? activityItem.status
          : undefined;

      const finalCategory = activityItem.commandBearing
        ? "commands"
        : mappedCategory === "subagents" &&
            (outcomeState || groupingOptions.ownSessionLaunches?.has(operationKey))
          ? "other"
          : mappedCategory;

      counts[finalCategory] = (counts[finalCategory] ?? 0) + 1;
      total += 1;

      if (outcomeState) {
        outcomes[outcomeState] = (outcomes[outcomeState] ?? 0) + 1;
      } else if (!activityItem.status && !activityItem.unpairedCall) {
        outcomes.unknown = (outcomes.unknown ?? 0) + 1;
      }
    }

    return { total, counts, outcomes };
  }

  public static generateGroupDescription(
    activityEntries: readonly AgentActivityItem[],
    groupingOptions: ToolGroupOptions = {},
  ): ToolGroupDescriptionResult {
    const activitySummary = this.summarizeActivityCounts(activityEntries, groupingOptions);

    const localizedCountsList: string[] = [];
    for (const [actionKind, totalCount] of Object.entries(activitySummary.counts)) {
      if (totalCount > 0) {
        const pluralSuffix = totalCount === 1 ? "One" : "Many";
        const translationKey = `chat.toolCards.activity.${actionKind}${pluralSuffix}`;
        localizedCountsList.push(t(translationKey, { count: String(totalCount) }));
      }
    }

    const localizedOutcomesList: ToolGroupOutcomeItem[] = [];
    for (const [outcomeKind, outcomeCount] of Object.entries(activitySummary.outcomes)) {
      if (outcomeCount > 0) {
        const outcomeKey =
          outcomeKind === "skipped"
            ? "chat.toolCards.skippedCount"
            : `chat.toolCards.activity.${outcomeKind}`;
        localizedOutcomesList.push({
          kind: outcomeKind,
          label: t(outcomeKey, { count: String(outcomeCount) }),
        });
      }
    }

    return {
      total: activitySummary.total,
      label: localizedCountsList.join(" · "),
      outcomes: localizedOutcomesList,
    };
  }

  public static formatSummaryString(
    activityEntries: readonly AgentActivityItem[],
    groupingOptions: ToolGroupOptions = {},
  ): string {
    const description = this.generateGroupDescription(activityEntries, groupingOptions);
    const nonFailureOutcomes = description.outcomes
      .filter((o) => o.kind !== "failed" && o.kind !== "skipped")
      .map((o) => o.label);

    const mergedBadges = [description.label, ...nonFailureOutcomes].filter(Boolean);
    return mergedBadges.length > 0 ? mergedBadges.join(" · ") : t("chat.toolCards.rawDetails");
  }
}

export function readPreparedActivity(message: unknown): AgentActivityItem[] {
  return SovereignToolActivityGrouper.extractActivityList(message);
}

export function hasVisiblePreparedActivity(message: unknown): boolean {
  return SovereignToolActivityGrouper.hasVisibleProgressEntries(message);
}

export function describeToolGroup(
  items: readonly AgentActivityItem[],
  options: ToolGroupOptions = {},
): ToolGroupDescriptionResult {
  return SovereignToolActivityGrouper.generateGroupDescription(items, options);
}

export function summarizeToolGroup(
  items: readonly AgentActivityItem[],
  options: ToolGroupOptions = {},
): string {
  return SovereignToolActivityGrouper.formatSummaryString(items, options);
}
