import { describe, expect, it } from "vitest";
import {
  summarizeToolGroup,
  SovereignToolActivityGrouper,
  type ToolGroupOptions,
} from "./tool-call-grouping.ts";

type ActivityItemFixture = Parameters<typeof summarizeToolGroup>[0][number];

describe("SovereignToolActivityGrouper Test Suite", () => {
  const createMockActivityRecord = (
    activityIdentifier: string,
    actionHeadline: string,
    optionalOverrides: Partial<ActivityItemFixture> = {},
  ): ActivityItemFixture => ({
    itemId: activityIdentifier,
    title: actionHeadline,
    kind: "tool",
    phase: "end",
    status: "completed",
    ...optionalOverrides,
  });

  it("discriminates spawned autonomous subagents from generic tool invocations", () => {
    const spawnedAgents = ["story", "puzzle", "cafe"].map((agentSlug) =>
      createMockActivityRecord(`tool:${agentSlug}`, "Sub-agent", {
        name: "sessions_spawn",
        toolCallId: agentSlug,
      }),
    );

    const fullBatch = [
      createMockActivityRecord("search", "Find notes", { name: "custom_tool" }),
      ...spawnedAgents,
    ];

    expect(SovereignToolActivityGrouper.formatSummaryString(fullBatch)).toBe("1 other operation · 3 subagents");
    expect(SovereignToolActivityGrouper.formatSummaryString(spawnedAgents.slice(0, 1))).toBe("1 subagent");

    const independentSessionConfig: ToolGroupOptions = {
      ownSessionLaunches: new Set(["story"]),
    };
    expect(
      SovereignToolActivityGrouper.formatSummaryString(spawnedAgents, independentSessionConfig),
    ).toBe("1 other operation · 2 subagents");

    const failedSpawnItem = createMockActivityRecord("tool:refused", "Sub-agent", {
      name: "sessions_spawn",
      toolCallId: "refused",
      status: "failed",
    });
    expect(
      SovereignToolActivityGrouper.formatSummaryString([...spawnedAgents, failedSpawnItem]),
    ).toBe("1 other operation · 3 subagents");
  });

  it("reconciles in-flight active states without duplicating suppressed sibling channels", () => {
    const lifecycleSteps = [
      createMockActivityRecord("tool:call", "Inspect", { toolCallId: "call", status: "running", phase: "start" }),
      createMockActivityRecord("tool:call", "Inspect", { toolCallId: "call", status: "failed" }),
      createMockActivityRecord("command:call", "Command", { toolCallId: "call", suppressChannelProgress: true }),
    ];
    expect(summarizeToolGroup(lifecycleSteps)).toBe("1 other operation");
  });

  it("preserves approval blocked and unknown states while isolating terminal error rows", () => {
    const heterogeneousActivities = [
      createMockActivityRecord("quiet", "Wait", { hideFromChannelProgress: true }),
      createMockActivityRecord("failure", "Check process", { status: "failed" }),
      createMockActivityRecord("approval", "Write report", { status: "blocked" }),
      createMockActivityRecord("steering", "Read context", { status: "skipped" }),
      createMockActivityRecord("unknown", "Outcome unknown", { status: undefined }),
      createMockActivityRecord("unpaired", "Run build", { status: undefined, unpairedCall: true }),
    ];
    expect(summarizeToolGroup(heterogeneousActivities)).toBe("5 other operations · 1 blocked · 1 unknown");
  });

  it("defaults to raw details disclosure label when empty or completely suppressed", () => {
    const silentWork = [createMockActivityRecord("quiet", "Wait", { hideFromChannelProgress: true })];
    expect(summarizeToolGroup([])).toBe(summarizeToolGroup(silentWork));
    expect(summarizeToolGroup([])).not.toBe("");
  });
});
