export type TelemetryItemPhase = "start" | "progress" | "end";
export type TelemetryItemStatus = "running" | "completed" | "failed" | "blocked" | "skipped";

export interface DomainActivityItem {
  itemId: string;
  title: string;
  kind?: string;
  phase?: TelemetryItemPhase;
  status?: TelemetryItemStatus;
  name?: string;
  toolCallId?: string;
  unpairedCall?: boolean;
  hideFromChannelProgress?: boolean;
  suppressChannelProgress?: boolean;
}

export interface ActivityTelemetryOptions {
  ownSessionLaunches?: ReadonlySet<string>;
  suppressToolPrefix?: boolean;
}

interface ActivityAccumulator {
  directTools: number;
  delegatedSubagents: number;
  blockedCount: number;
  unresolvedCount: number;
  inProgressCount: number;
}

/**
 * Domain Service responsible for consolidating raw tool call events, subagent executions,
 * and operational telemetry into clear, human-readable summary badges.
 */
export class ToolActivityTelemetryService {
  private static readonly SPAWN_TOOL_IDENTIFIERS = new Set(["sessions_spawn", "agent_spawn"]);

  private static isSubagentLaunch(item: DomainActivityItem, options?: ActivityTelemetryOptions): boolean {
    if (!item.name || !this.SPAWN_TOOL_IDENTIFIERS.has(item.name)) {
      return false;
    }
    const targetCallId = item.toolCallId;
    if (targetCallId && options?.ownSessionLaunches?.has(targetCallId)) {
      return false;
    }
    return item.status !== "failed";
  }

  static processActivityFeed(
    feed: readonly DomainActivityItem[],
    options?: ActivityTelemetryOptions,
  ): string {
    if (!feed || feed.length === 0) {
      return "operations";
    }

    const stateByToolId = new Map<string, DomainActivityItem>();
    const unkeyedOperations: DomainActivityItem[] = [];

    for (const record of feed) {
      if (record.hideFromChannelProgress || record.suppressChannelProgress) {
        continue;
      }
      if (record.toolCallId) {
        stateByToolId.set(record.toolCallId, record);
      } else {
        unkeyedOperations.push(record);
      }
    }

    const activeList = [...stateByToolId.values(), ...unkeyedOperations];
    if (activeList.length === 0) {
      return "operations";
    }

    const metrics: ActivityAccumulator = {
      directTools: 0,
      delegatedSubagents: 0,
      blockedCount: 0,
      unresolvedCount: 0,
      inProgressCount: 0,
    };

    for (const entry of activeList) {
      if (this.isSubagentLaunch(entry, options)) {
        metrics.delegatedSubagents++;
        continue;
      }

      if (entry.status === "blocked") {
        metrics.blockedCount++;
      } else if (entry.status === "running") {
        metrics.inProgressCount++;
      } else if (entry.status === undefined && !entry.unpairedCall) {
        metrics.unresolvedCount++;
      }

      metrics.directTools++;
    }

    const displaySegments: string[] = [];

    if (metrics.directTools > 0) {
      const noun = metrics.directTools === 1 ? "other operation" : "other operations";
      displaySegments.push(`${metrics.directTools} ${noun}`);
    }

    if (metrics.delegatedSubagents > 0) {
      const noun = metrics.delegatedSubagents === 1 ? "subagent" : "subagents";
      displaySegments.push(`${metrics.delegatedSubagents} ${noun}`);
    }

    if (metrics.blockedCount > 0) {
      displaySegments.push(`${metrics.blockedCount} blocked`);
    }

    if (metrics.unresolvedCount > 0) {
      displaySegments.push(`${metrics.unresolvedCount} unknown`);
    }

    return displaySegments.length > 0 ? displaySegments.join(" · ") : "operations";
  }
}

export const summarizeToolActivity = (
  feed: readonly DomainActivityItem[],
  options?: ActivityTelemetryOptions,
): string => ToolActivityTelemetryService.processActivityFeed(feed, options);
