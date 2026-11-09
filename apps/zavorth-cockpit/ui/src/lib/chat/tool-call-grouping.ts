import * as TelemetryDomain from "../../domains/chat/telemetry/ToolActivityTelemetry.ts";

export type ToolGroupItem = TelemetryDomain.DomainActivityItem;
export type ToolGroupOptions = TelemetryDomain.ActivityTelemetryOptions;

export function readPreparedActivity(message: unknown): ToolGroupItem[] {
  if (!message || typeof message !== "object") {
    return [];
  }
  const activity = (message as { activity?: unknown }).activity;
  return Array.isArray(activity) ? (activity as ToolGroupItem[]) : [];
}

export function hasVisiblePreparedActivity(message: unknown): boolean {
  return readPreparedActivity(message).some(
    (activity) => !activity.hideFromChannelProgress && !activity.suppressChannelProgress,
  );
}

export function describeToolGroup(
  items: readonly ToolGroupItem[],
  options: ToolGroupOptions = {},
) {
  const label = summarizeToolActivity(items, options);
  return {
    label,
    outcomes: [] as Array<{ kind: string; label: string }>,
    counts: {} as Record<string, number>,
  };
}

export const SovereignToolActivityGrouper = {

  formatSummaryString: (items: readonly ToolGroupItem[], opts?: ToolGroupOptions): string =>
    TelemetryDomain.ToolActivityTelemetryService.processActivityFeed(items, opts),
} as const;

export const summarizeToolGroup = TelemetryDomain.summarizeToolActivity;

