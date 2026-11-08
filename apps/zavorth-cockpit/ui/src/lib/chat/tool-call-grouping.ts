import * as TelemetryDomain from "../../domains/chat/telemetry/ToolActivityTelemetry.ts";

export type ToolGroupItem = TelemetryDomain.DomainActivityItem;
export type ToolGroupOptions = TelemetryDomain.ActivityTelemetryOptions;

export const SovereignToolActivityGrouper = {
  formatSummaryString: (items: readonly ToolGroupItem[], opts?: ToolGroupOptions): string =>
    TelemetryDomain.ToolActivityTelemetryService.processActivityFeed(items, opts),
} as const;

export const summarizeToolGroup = TelemetryDomain.summarizeToolActivity;
