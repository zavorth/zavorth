import { describe, expect, test } from "vitest";
import {
  summarizeToolGroup as evaluateActivityGroupSummary,
  SovereignToolActivityGrouper,
  type ToolGroupOptions as ActivityGroupingConfiguration,
} from "./tool-call-grouping.ts";

type DomainActivitySample = Parameters<typeof evaluateActivityGroupSummary>[0][number];

class ActivityStreamItemBuilder {
  private payload: DomainActivitySample;

  constructor(id: string, label: string) {
    this.payload = {
      itemId: id,
      title: label,
      kind: "tool",
      phase: "end",
      status: "completed",
    };
  }

  static of(identifier: string, label = "Operation"): ActivityStreamItemBuilder {
    return new ActivityStreamItemBuilder(identifier, label);
  }

  asSessionSpawn(agentKey: string, executionStatus: DomainActivitySample["status"] = "completed"): this {
    this.payload.name = "sessions_spawn";
    this.payload.toolCallId = agentKey;
    this.payload.status = executionStatus;
    return this;
  }

  withToolName(toolName: string): this {
    this.payload.name = toolName;
    return this;
  }

  withStatus(executionStatus?: DomainActivitySample["status"]): this {
    this.payload.status = executionStatus;
    return this;
  }

  withPhase(executionPhase: DomainActivitySample["phase"]): this {
    this.payload.phase = executionPhase;
    return this;
  }

  withChannelSuppression(suppress = true): this {
    this.payload.suppressChannelProgress = suppress;
    return this;
  }

  withVisibilitySuppression(hide = true): this {
    this.payload.hideFromChannelProgress = hide;
    return this;
  }

  markUnpaired(): this {
    this.payload.unpairedCall = true;
    return this;
  }

  build(): DomainActivitySample {
    return { ...this.payload };
  }
}

describe("Activity Presentation and Telemetry Aggregator Specification", () => {
  test("correctly segregates sub-delegates from primary agent tool operations", () => {
    const delegateKeys = ["agent-alpha", "agent-beta", "agent-gamma"];
    const delegatedTasks = delegateKeys.map((key) =>
      ActivityStreamItemBuilder.of(`spawn:${key}`, "Delegate")
        .asSessionSpawn(key)
        .build(),
    );

    const primaryToolTask = ActivityStreamItemBuilder.of("op:index", "Search Records")
      .withToolName("custom_query")
      .build();

    const compositeFeed = [primaryToolTask, ...delegatedTasks];

    const aggregatePresentation = SovereignToolActivityGrouper.formatSummaryString(compositeFeed);
    expect(aggregatePresentation).toBe("1 other operation · 3 subagents");

    const singleDelegateView = SovereignToolActivityGrouper.formatSummaryString(delegatedTasks.slice(0, 1));
    expect(singleDelegateView).toBe("1 subagent");

    const launchConfig: ActivityGroupingConfiguration = {
      ownSessionLaunches: new Set(["agent-alpha"]),
    };
    const scopedPresentation = SovereignToolActivityGrouper.formatSummaryString(delegatedTasks, launchConfig);
    expect(scopedPresentation).toBe("1 other operation · 2 subagents");

    const abortedSpawn = ActivityStreamItemBuilder.of("spawn:aborted", "Delegate")
      .asSessionSpawn("aborted", "failed")
      .build();

    const combinedWithFailed = [...delegatedTasks, abortedSpawn];
    expect(SovereignToolActivityGrouper.formatSummaryString(combinedWithFailed)).toBe(
      "1 other operation · 3 subagents",
    );
  });

  test("deduplicates in-flight progression against settled operation events", () => {
    const lifecycleSequence = [
      ActivityStreamItemBuilder.of("step:main", "Diagnostics")
        .withPhase("start")
        .withStatus("running")
        .build(),
      ActivityStreamItemBuilder.of("step:main", "Diagnostics")
        .withStatus("failed")
        .build(),
      ActivityStreamItemBuilder.of("step:aux", "Auxiliary")
        .withChannelSuppression(true)
        .build(),
    ];
    lifecycleSequence[0].toolCallId = "call-1";
    lifecycleSequence[1].toolCallId = "call-1";
    lifecycleSequence[2].toolCallId = "call-1";

    expect(evaluateActivityGroupSummary(lifecycleSequence)).toBe("1 other operation");
  });

  test("isolates blocked approval constraints, terminal errors, and unmapped entries", () => {
    const edgeConditions = [
      ActivityStreamItemBuilder.of("step:silent", "Background").withVisibilitySuppression(true).build(),
      ActivityStreamItemBuilder.of("step:err", "Process").withStatus("failed").build(),
      ActivityStreamItemBuilder.of("step:gate", "Policy").withStatus("blocked").build(),
      ActivityStreamItemBuilder.of("step:skip", "Filter").withStatus("skipped").build(),
      ActivityStreamItemBuilder.of("step:void", "Unknown").withStatus(undefined).build(),
      ActivityStreamItemBuilder.of("step:orphan", "Unpaired").withStatus(undefined).markUnpaired().build(),
    ];

    const output = evaluateActivityGroupSummary(edgeConditions);
    expect(output).toBe("5 other operations · 1 blocked · 1 unknown");
  });

  test("yields fallback presentation invariant when activity stream is vacant", () => {
    const emptyCollection: DomainActivitySample[] = [];
    const suppressedItem = [
      ActivityStreamItemBuilder.of("silent", "Noop").withVisibilitySuppression(true).build(),
    ];

    const defaultRepresentation = evaluateActivityGroupSummary(emptyCollection);
    expect(defaultRepresentation).toBe(evaluateActivityGroupSummary(suppressedItem));
    expect(defaultRepresentation.length).toBeGreaterThan(0);
  });
});
