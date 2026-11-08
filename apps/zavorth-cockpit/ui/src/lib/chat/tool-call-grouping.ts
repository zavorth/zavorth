import {
  summarizeToolActivity,
  ToolActivityTelemetryService,
  type DomainActivityItem,
  type ActivityTelemetryOptions,
} from "../../domains/chat/telemetry/ToolActivityTelemetry.ts";

export type ToolGroupItem = DomainActivityItem;
export type ToolGroupOptions = ActivityTelemetryOptions;

export const SovereignToolActivityGrouper = {
  formatSummaryString: (items: readonly ToolGroupItem[], opts?: ToolGroupOptions) =>
    ToolActivityTelemetryService.processActivityFeed(items, opts),
};

export const summarizeToolGroup = summarizeToolActivity;
