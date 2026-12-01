import { createHash } from "node:crypto";

// mock-isolation: Tool schema publication is outside the system-prompt lineage contract.
jest.mock(
  "../../../apps/zavorth-cockpit/packages/ai/src/providers/tool-schema-json-projection.js",
  () => ({ getPublishedRuntimeToolInputSchema: () => undefined }),
);

import { buildSystemPromptReport } from "../../../apps/zavorth-cockpit/src/agents/system-prompt-report.js";
import {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
  normalizeSessionSystemPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/system-prompt-composition.js";

const ENTRY_INPUT = {
  sourceId: "workspace.source.0",
  layer: "workspace" as const,
  stage: "source" as const,
  cacheRegion: "stable" as const,
  disposition: "injected" as const,
  generatedAt: 1_000,
  chars: 12,
};

const STAGE_INPUT = {
  stage: "render" as const,
  cacheRegion: "stable" as const,
  chars: 5,
  hash: "a".repeat(64),
  scope: "system-prompt" as const,
  generatedAt: 1_000,
  submission: "none" as const,
};

describe("system prompt report lineage contract", () => {
  it("round-trips composition data and appends entries and stages with one immutable sequence", () => {
    const empty = createSystemPromptComposition();
    expect(empty).toEqual({
      version: 1,
      nextSequence: 1,
      entries: [],
      stages: [],
      omittedEntries: 0,
      omittedStages: 0,
    });

    const withEntry = appendSystemPromptCompositionEntry(empty, ENTRY_INPUT);
    const withStage = appendSystemPromptCompositionStage(withEntry, STAGE_INPUT);

    expect(withEntry.entries).toHaveLength(1);
    expect(withEntry.entries[0]?.sequence).toBe(1);
    expect(withEntry.nextSequence).toBe(2);
    expect(withStage.entries).toEqual(withEntry.entries);
    expect(withStage.stages).toHaveLength(1);
    expect(withStage.stages[0]?.sequence).toBe(2);
    expect(withStage.nextSequence).toBe(3);

    expect(empty.entries).toEqual([]);
    expect(empty.stages).toEqual([]);
    expect(empty.nextSequence).toBe(1);
    expect(withEntry.entries).not.toBe(withStage.entries);
    expect(withEntry.stages).not.toBe(withStage.stages);

    const roundTrip = normalizeSessionSystemPromptComposition(
      JSON.parse(JSON.stringify(withStage)) as unknown,
    );
    expect(roundTrip).toEqual(withStage);
  });

  it("caps entries and stages at 256 while consuming sequence for omitted observations", () => {
    let entries = createSystemPromptComposition();
    for (let index = 0; index < 257; index += 1) {
      entries = appendSystemPromptCompositionEntry(entries, {
        ...ENTRY_INPUT,
        sourceId: `workspace.source.${index}`,
      });
    }

    expect(entries.entries).toHaveLength(256);
    expect(entries.entries.at(-1)?.sequence).toBe(256);
    expect(entries.omittedEntries).toBe(1);
    expect(entries.nextSequence).toBe(258);

    const stageAfterOmission = appendSystemPromptCompositionStage(entries, STAGE_INPUT);
    expect(stageAfterOmission.stages[0]?.sequence).toBe(258);
    expect(stageAfterOmission.nextSequence).toBe(259);

    let stages = createSystemPromptComposition();
    for (let index = 0; index < 257; index += 1) {
      stages = appendSystemPromptCompositionStage(stages, STAGE_INPUT);
    }
    expect(stages.stages).toHaveLength(256);
    expect(stages.stages.at(-1)?.sequence).toBe(256);
    expect(stages.omittedStages).toBe(1);
    expect(stages.nextSequence).toBe(258);
  });

  it("accepts 160-character source/conflict identities and rejects oversized identities", () => {
    const sourceId = "s".repeat(160);
    const conflictKey = "k".repeat(160);
    const composition = appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
      ...ENTRY_INPUT,
      sourceId,
      conflict: {
        key: conflictKey,
        outcome: "winner",
        winnerSourceId: sourceId,
      },
    });

    expect(composition.entries[0]?.sourceId).toBe(sourceId);
    expect(composition.entries[0]?.conflict).toEqual({
      key: conflictKey,
      outcome: "winner",
      winnerSourceId: sourceId,
    });

    expect(() =>
      appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
        ...ENTRY_INPUT,
        sourceId: "x".repeat(161),
      }),
    ).toThrow(/sourceId/i);
    expect(() =>
      appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
        ...ENTRY_INPUT,
        conflict: { key: "x".repeat(161), outcome: "unknown" },
      }),
    ).toThrow(/key/i);
  });

  it("normalizes absent, malformed, unsupported, and invalid-fact compositions to unknown", () => {
    expect(normalizeSessionSystemPromptComposition(undefined)).toBeUndefined();
    expect(normalizeSessionSystemPromptComposition(null)).toBeUndefined();
    expect(
      normalizeSessionSystemPromptComposition({
        version: 2,
        nextSequence: 1,
        entries: [],
        stages: [],
        omittedEntries: 0,
        omittedStages: 0,
      }),
    ).toBeUndefined();
    expect(
      normalizeSessionSystemPromptComposition({
        version: 1,
        nextSequence: 99,
        entries: [],
        stages: [],
        omittedEntries: 0,
        omittedStages: 0,
      }),
    ).toBeUndefined();

    const withEntry = appendSystemPromptCompositionEntry(createSystemPromptComposition(), ENTRY_INPUT);
    const withStage = appendSystemPromptCompositionStage(withEntry, STAGE_INPUT);
    expect(
      normalizeSessionSystemPromptComposition({
        ...withEntry,
        entries: [{ ...withEntry.entries[0], sourceId: "x".repeat(161) }],
      }),
    ).toBeUndefined();
    expect(
      normalizeSessionSystemPromptComposition({
        ...withStage,
        stages: [{ ...withStage.stages[0], hash: "A".repeat(64) }],
      }),
    ).toBeUndefined();

    const futureDisposition = {
      ...withEntry,
      entries: [{ ...withEntry.entries[0], disposition: "future-disposition" }],
    } as unknown;
    const normalized = normalizeSessionSystemPromptComposition(futureDisposition);
    expect(normalized?.entries[0]?.disposition).toBe("unknown");
    expect(normalized?.entries[0]?.disposition).not.toBe("injected");
  });

  it("rejects recorded sequences that would collide with the next append", () => {
    const withEntry = appendSystemPromptCompositionEntry(createSystemPromptComposition(), ENTRY_INPUT);

    for (const sequence of [2, 3]) {
      const invalid = {
        ...withEntry,
        entries: [{ ...withEntry.entries[0], sequence }],
      };
      expect(normalizeSessionSystemPromptComposition(invalid)).toBeUndefined();
    }
  });

  it("rejects appends over malformed or unsupported existing compositions without resetting lineage", () => {
    const invalidCompositions = [
      {
        ...createSystemPromptComposition(),
        nextSequence: 99,
      },
      {
        ...createSystemPromptComposition(),
        version: 2,
      },
    ];

    for (const invalid of invalidCompositions) {
      expect(() =>
        appendSystemPromptCompositionEntry(invalid as never, ENTRY_INPUT),
      ).toThrow(TypeError);
      expect(() =>
        appendSystemPromptCompositionStage(invalid as never, STAGE_INPUT),
      ).toThrow(TypeError);
      expect(normalizeSessionSystemPromptComposition(invalid)).toBeUndefined();
    }
  });

  it("supports every disposition without treating unknown as successful injection", () => {
    const dispositions = [
      "injected",
      "missing",
      "truncated",
      "dropped",
      "excluded",
      "unknown",
    ] as const;
    let composition = createSystemPromptComposition();
    for (const [index, disposition] of dispositions.entries()) {
      composition = appendSystemPromptCompositionEntry(composition, {
        ...ENTRY_INPUT,
        sourceId: `workspace.disposition.${index}`,
        disposition,
      });
    }

    expect(composition.entries.map((entry) => entry.disposition)).toEqual(dispositions);
    expect(composition.entries.find((entry) => entry.disposition === "unknown")?.disposition).not.toBe(
      "injected",
    );
  });
});

describe("system prompt report builder lineage", () => {
  const buildReport = (
    overrides: Record<string, unknown> = {},
  ): ReturnType<typeof buildSystemPromptReport> =>
    buildSystemPromptReport({
      source: "run",
      generatedAt: 2_000,
      bootstrapMaxChars: 4_000,
      systemPrompt: "hello prompt",
      injectedWorkspaceFiles: [],
      skillsPrompt: "",
      tools: [],
      ...overrides,
    } as Parameters<typeof buildSystemPromptReport>[0]);

  it("keeps legacy reports composition-free when no instrumentation is requested", () => {
    const report = buildReport();
    expect(report.composition).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(report, "composition")).toBe(false);
    expect(report.systemPrompt.hash).toBe(
      createHash("sha256").update("hello prompt").digest("hex"),
    );
  });

  it("records the explicit initial prompt boundary without labeling it final", () => {
    const report = buildReport({
      initialBoundary: {
        stage: "render",
        cacheRegion: "stable",
        submission: "none",
      },
    });

    expect(report.composition?.entries).toEqual([]);
    expect(report.composition?.stages).toHaveLength(1);
    expect(report.composition?.stages[0]).toEqual({
      sequence: 1,
      stage: "render",
      cacheRegion: "stable",
      chars: "hello prompt".length,
      hash: createHash("sha256").update("hello prompt").digest("hex"),
      scope: "system-prompt",
      generatedAt: 2_000,
      submission: "none",
    });
    expect(report.composition?.stages[0]).not.toHaveProperty("final");
  });

  it("derives bootstrap entries and preserves that history across refresh", () => {
    const stats = [
      {
        name: "AGENTS.md",
        path: "C:\\private\\workspace\\AGENTS.md",
        origin: { kind: "agent-workspace" as const },
        missing: false,
        rawChars: 5,
        injectedChars: 5,
        truncated: false,
      },
    ];
    const first = buildReport({
      injectedWorkspaceFiles: stats,
      initialBoundary: {
        stage: "render",
        cacheRegion: "stable",
        submission: "none",
      },
    });
    expect(first.composition?.entries).toHaveLength(1);
    expect(first.composition?.entries[0]).toMatchObject({
      sequence: 1,
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      stage: "bootstrap-budget",
      cacheRegion: "stable",
      disposition: "injected",
      chars: 5,
    });
    expect(JSON.stringify(first.composition)).not.toContain("C:\\private\\workspace");

    const refreshed = buildReport({
      injectedWorkspaceFiles: stats,
      composition: first.composition,
      initialBoundary: {
        stage: "tool-refresh",
        cacheRegion: "dynamic",
        submission: "none",
      },
    });
    expect(refreshed.composition?.entries).toEqual(first.composition?.entries);
    expect(refreshed.composition?.stages).toHaveLength(2);
    expect(refreshed.composition?.stages[0]).toEqual(first.composition?.stages[0]);
    expect(refreshed.composition?.stages[1]?.sequence).toBe(3);
  });

  it("appends declared renderer sources once and preserves them across refresh", () => {
    const sourceEntries = [
      {
        sourceId: "core.response_language",
        layer: "core" as const,
        stage: "render" as const,
        cacheRegion: "dynamic" as const,
        disposition: "injected" as const,
        generatedAt: 1_900,
        conflict: {
          key: "response-language",
          outcome: "winner" as const,
          winnerSourceId: "core.response_language",
        },
      },
      {
        sourceId: "provider.contribution.stable",
        layer: "provider" as const,
        stage: "render" as const,
        cacheRegion: "stable" as const,
        disposition: "injected" as const,
        generatedAt: 1_900,
        chars: 20,
      },
    ];
    const first = buildReport({
      sourceEntries,
      initialBoundary: {
        stage: "render",
        cacheRegion: "mixed",
        submission: "none",
      },
    });

    expect(first.composition?.entries.map((entry) => entry.sourceId)).toEqual([
      "core.response_language",
      "provider.contribution.stable",
    ]);
    expect(first.composition?.entries[0]?.conflict).toEqual(sourceEntries[0]?.conflict);

    const refreshed = buildReport({
      sourceEntries,
      composition: first.composition,
      initialBoundary: {
        stage: "tool-refresh",
        cacheRegion: "mixed",
        submission: "none",
      },
    });
    expect(refreshed.composition?.entries).toEqual(first.composition?.entries);
    expect(refreshed.composition?.stages).toHaveLength(2);
  });

  it("serializes no raw prompt fields or prompt content in composition lineage", () => {
    const report = buildReport({
      initialBoundary: {
        stage: "render",
        cacheRegion: "stable",
        submission: "none",
      },
    });
    const serialized = JSON.stringify(report.composition);

    for (const forbidden of ["text", "content", "snippet", "rawPrompt"]) {
      expect(serialized).not.toMatch(new RegExp(`"${forbidden}"\\s*:`, "u"));
    }
    expect(serialized).not.toContain("hello prompt");
  });
});
