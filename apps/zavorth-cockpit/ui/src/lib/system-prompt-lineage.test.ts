import { expect, it } from "vitest";
import {
  buildSystemPromptLineage,
  buildSystemPromptLineageVocabulary,
} from "./system-prompt-lineage.ts";

const HASH = "0123456789abcdef".repeat(4);

function entry(overrides: Record<string, unknown> = {}) {
  return {
    sequence: 1,
    sourceId: "workspace:AGENTS.md",
    layer: "workspace",
    stage: "source",
    cacheRegion: "stable",
    disposition: "injected",
    generatedAt: 1_000,
    ...overrides,
  };
}

function stage(overrides: Record<string, unknown> = {}) {
  return {
    sequence: 2,
    stage: "prompt-build",
    cacheRegion: "mixed",
    chars: 4_096,
    hash: HASH,
    scope: "system-prompt",
    generatedAt: 2_000,
    ...overrides,
  };
}

function composition(parts: {
  entries?: unknown[];
  stages?: unknown[];
  omittedEntries?: number;
  omittedStages?: number;
  version?: number;
}) {
  const entries = parts.entries ?? [];
  const stages = parts.stages ?? [];
  const omittedEntries = parts.omittedEntries ?? 0;
  const omittedStages = parts.omittedStages ?? 0;
  return {
    version: parts.version ?? 1,
    nextSequence: entries.length + stages.length + omittedEntries + omittedStages + 1,
    entries,
    stages,
    omittedEntries,
    omittedStages,
  };
}

it("projects recorded sources and stages in sequence order", () => {
  const lineage = buildSystemPromptLineage(
    composition({
      entries: [entry({ sequence: 1 }), entry({ sequence: 3, sourceId: "provider:base" })],
      stages: [stage({ sequence: 2 })],
    }),
  );

  expect(lineage.known).toBe(true);
  expect(lineage.entries.map((row) => [row.sequence, row.sourceId])).toEqual([
    [1, "workspace:AGENTS.md"],
    [3, "provider:base"],
  ]);
  expect(lineage.stages.map((row) => row.sequence)).toEqual([2]);
});

it("keeps every recorded disposition and reads a future disposition as unknown", () => {
  const dispositions = ["injected", "missing", "truncated", "dropped", "excluded", "unknown"];
  const lineage = buildSystemPromptLineage(
    composition({
      entries: dispositions.map((disposition, index) =>
        entry({ sequence: index + 1, disposition }),
      ),
    }),
  );

  expect(lineage.entries.map((row) => row.disposition)).toEqual(dispositions);

  const future = buildSystemPromptLineage(
    composition({ entries: [entry({ disposition: "future-disposition" })] }),
  );
  expect(future.entries[0]?.disposition).toBe("unknown");
});

it("reports lineage unknown for legacy, malformed, and unsupported compositions", () => {
  for (const value of [
    undefined,
    null,
    "not-a-composition",
    { ...composition({}), version: 2 },
    { ...composition({}), entries: "not-an-array" },
    { ...composition({}), nextSequence: 99 },
    { ...composition({}), entries: [entry({ sequence: 0 })] },
  ]) {
    const lineage = buildSystemPromptLineage(value);
    expect(lineage.known).toBe(false);
    expect(lineage.entries).toEqual([]);
    expect(lineage.stages).toEqual([]);
    expect(lineage.omittedEntries).toBe(0);
    expect(lineage.omittedStages).toBe(0);
  }
});

it("keeps source sizes only when the producer measured them", () => {
  const lineage = buildSystemPromptLineage(
    composition({
      entries: [entry({ sequence: 1 }), entry({ sequence: 2, chars: 1_200 })],
    }),
  );

  expect(lineage.entries[0]?.chars).toBeNull();
  expect(lineage.entries[1]?.chars).toBe(1_200);
});

it("keeps the omitted counters when entries or stages were dropped", () => {
  const lineage = buildSystemPromptLineage(
    composition({ omittedEntries: 4, omittedStages: 2 }),
  );

  expect(lineage.omittedEntries).toBe(4);
  expect(lineage.omittedStages).toBe(2);
});

it("keeps the conflict outcome and the known winner only", () => {
  const lineage = buildSystemPromptLineage(
    composition({
      entries: [
        entry({
          sequence: 1,
          conflict: { key: "workspace-owner", outcome: "winner", winnerSourceId: "workspace:AGENTS.md" },
        }),
        entry({
          sequence: 2,
          conflict: { key: "persona-owner", outcome: "future-outcome" },
        }),
      ],
    }),
  );

  expect(lineage.entries[0]?.conflict).toEqual({
    key: "workspace-owner",
    outcome: "winner",
    winnerSourceId: "workspace:AGENTS.md",
  });
  expect(lineage.entries[1]?.conflict).toEqual({
    key: "persona-owner",
    outcome: "unknown",
    winnerSourceId: null,
  });
});

it("projects stage scope, submission, and an abbreviated hash", () => {
  const lineage = buildSystemPromptLineage(
    composition({
      stages: [
        stage({ sequence: 1, scope: "provider-wire-body", submission: "provider-api" }),
        stage({ sequence: 2, scope: "cli-system-prompt" }),
      ],
    }),
  );

  expect(lineage.stages[0]?.scope).toBe("provider-wire-body");
  expect(lineage.stages[0]?.submission).toBe("provider-api");
  expect(lineage.stages[0]?.hash).toBe("01234567");
  expect(lineage.stages[0]?.hash).not.toContain(HASH);
  expect(lineage.stages[1]?.submission).toBeNull();
});

it("never projects prompt text, snippets, or raw paths", () => {
  const lineage = buildSystemPromptLineage(
    composition({ entries: [entry({ sourceId: "workspace:AGENTS.md" })] }),
  );

  expect(Object.keys(lineage.entries[0] ?? {}).toSorted()).toEqual([
    "chars",
    "conflict",
    "disposition",
    "layer",
    "sequence",
    "sourceId",
    "stage",
  ]);
  expect(lineage.entries[0]?.sourceId).toBe("workspace:AGENTS.md");

  const absolutePath = buildSystemPromptLineage(
    composition({ entries: [entry({ sourceId: "/private/workspace/AGENTS.md" })] }),
  );
  expect(absolutePath.known).toBe(false);
});

it("reads one operator word per protocol enum from the shared namespace", () => {
  const vocabulary = buildSystemPromptLineageVocabulary((key) => `word:${key}`);

  expect(vocabulary.layers.workspace).toBe("word:systemPromptLineage.layers.workspace");
  expect(vocabulary.stages["prompt-build"]).toBe("word:systemPromptLineage.stages.prompt-build");
  expect(vocabulary.scopes["provider-wire-body"]).toBe(
    "word:systemPromptLineage.scopes.provider-wire-body",
  );
  expect(vocabulary.submissions["provider-api"]).toBe(
    "word:systemPromptLineage.submissions.provider-api",
  );
  // Every enum member keeps a label, so no row can fall back to a raw protocol value.
  expect(Object.keys(vocabulary.layers)).toHaveLength(8);
  expect(Object.keys(vocabulary.stages)).toHaveLength(13);
  expect(Object.keys(vocabulary.scopes)).toHaveLength(4);
  expect(Object.keys(vocabulary.submissions)).toHaveLength(8);
});
