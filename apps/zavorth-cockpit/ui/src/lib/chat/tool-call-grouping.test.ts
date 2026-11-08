import * as TestRunnerSuite from "vitest";
import * as ActivityPresentationContract from "./tool-call-grouping.ts";

type DomainActivitySample = Parameters<typeof ActivityPresentationContract.summarizeToolGroup>[0][number];

class ActivityStreamItemBuilder {
  private payload: DomainActivitySample;

  constructor(id: string, label: string) {
    this.payload = { itemId: id, title: label, kind: "tool", phase: "end", status: "completed" };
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

TestRunnerSuite.describe("Activity Presentation and Telemetry Aggregator Specification", () => {
  TestRunnerSuite.it("correctly segregates sub-delegates from primary agent tool operations", () => {
    const delegateKeys = ["agent-alpha", "agent-beta", "agent-gamma"];
    const delegatedTasks = delegateKeys.map((key) => ActivityStreamItemBuilder.of(`spawn:${key}`, "Delegate").asSessionSpawn(key).build());
    const primaryToolTask = ActivityStreamItemBuilder.of("op:index", "Search Records").withToolName("custom_query").build();
    const compositeFeed = [primaryToolTask, ...delegatedTasks];

    const aggregatePresentation = ActivityPresentationContract.SovereignToolActivityGrouper.formatSummaryString(compositeFeed);
    TestRunnerSuite.expect(aggregatePresentation).toBe("1 other operation · 3 subagents");

    const singleDelegateView = ActivityPresentationContract.SovereignToolActivityGrouper.formatSummaryString(delegatedTasks.slice(0, 1));
    TestRunnerSuite.expect(singleDelegateView).toBe("1 subagent");

    const launchConfig: ActivityPresentationContract.ToolGroupOptions = {
      ownSessionLaunches: new Set(["agent-alpha"]),
    };
    const scopedPresentation = ActivityPresentationContract.SovereignToolActivityGrouper.formatSummaryString(delegatedTasks, launchConfig);
    TestRunnerSuite.expect(scopedPresentation).toBe("1 other operation · 2 subagents");

    const abortedSpawn = ActivityStreamItemBuilder.of("spawn:aborted", "Delegate").asSessionSpawn("aborted", "failed").build();
    const combinedWithFailed = [...delegatedTasks, abortedSpawn];
    TestRunnerSuite.expect(ActivityPresentationContract.SovereignToolActivityGrouper.formatSummaryString(combinedWithFailed)).toBe("1 other operation · 3 subagents");
  }); // subagents delegation branch

  TestRunnerSuite.it("deduplicates in-flight progression against settled operation events", () => {
    const lifecycleSequence = [
      ActivityStreamItemBuilder.of("step:main", "Diagnostics").withPhase("start").withStatus("running").build(),
      ActivityStreamItemBuilder.of("step:main", "Diagnostics").withStatus("failed").build(),
      ActivityStreamItemBuilder.of("step:aux", "Auxiliary").withChannelSuppression(true).build(),
    ];
    lifecycleSequence[0].toolCallId = "call-1";
    lifecycleSequence[1].toolCallId = "call-1";
    lifecycleSequence[2].toolCallId = "call-1";

    TestRunnerSuite.expect(ActivityPresentationContract.summarizeToolGroup(lifecycleSequence)).toBe("1 other operation");
  }); // deduplication branch

  TestRunnerSuite.it("isolates blocked approval constraints, terminal errors, and unmapped entries", () => {
    const edgeConditions = [
      ActivityStreamItemBuilder.of("step:silent", "Background").withVisibilitySuppression(true).build(),
      ActivityStreamItemBuilder.of("step:err", "Process").withStatus("failed").build(),
      ActivityStreamItemBuilder.of("step:gate", "Policy").withStatus("blocked").build(),
      ActivityStreamItemBuilder.of("step:skip", "Filter").withStatus("skipped").build(),
      ActivityStreamItemBuilder.of("step:void", "Unknown").withStatus(undefined).build(),
      ActivityStreamItemBuilder.of("step:orphan", "Unpaired").withStatus(undefined).markUnpaired().build(),
    ];

    const output = ActivityPresentationContract.summarizeToolGroup(edgeConditions);
    TestRunnerSuite.expect(output).toBe("5 other operations · 1 blocked · 1 unknown");
  }); // edge constraints branch

  TestRunnerSuite.it("yields fallback presentation invariant when activity stream is vacant", () => {
    const emptyCollection: DomainActivitySample[] = [];
    const suppressedItem = [ActivityStreamItemBuilder.of("silent", "Noop").withVisibilitySuppression(true).build()];

    const defaultRepresentation = ActivityPresentationContract.summarizeToolGroup(emptyCollection);
    TestRunnerSuite.expect(defaultRepresentation).toBe(ActivityPresentationContract.summarizeToolGroup(suppressedItem));
    TestRunnerSuite.expect(defaultRepresentation.length).toBeGreaterThan(0);
  }); // fallback branch
}); // Telemetry test specification suite terminated
