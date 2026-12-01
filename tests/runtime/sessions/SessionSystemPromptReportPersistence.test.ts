// mock-isolation: SQLite query construction is outside the generic JSON round-trip contract.
jest.mock(
  "kysely",
  () => ({
    expressionBuilder: () => {
      const query = {
        selectFrom: () => query,
        select: () => query,
        whereRef: () => query,
        where: () => query,
        as: () => "snapshot-json-projection",
      };
      return query;
    },
  }),
  { virtual: true },
);
// mock-isolation: No database connection is needed to split and attach snapshot values.
jest.mock("../../../apps/zavorth-cockpit/src/infra/kysely-sync.js", () => ({
  executeSqliteQuerySync: jest.fn(),
  getNodeSqliteKysely: jest.fn(),
  sqliteStringSet: () => "",
}));
// mock-isolation: Tool schema publication is outside the report snapshot contract.
jest.mock(
  "../../../apps/zavorth-cockpit/packages/ai/src/providers/tool-schema-json-projection.js",
  () => ({ getPublishedRuntimeToolInputSchema: () => undefined }),
);

import type { SessionSystemPromptReport } from "../../../apps/zavorth-cockpit/src/config/sessions/session-system-prompt-report.js";
import {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
  normalizeSessionSystemPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/system-prompt-composition.js";
import { publishSystemPromptComposition } from "../../../apps/zavorth-cockpit/src/agents/system-prompt-report.js";
import {
  splitSessionEntrySnapshots,
} from "../../../apps/zavorth-cockpit/src/config/sessions/session-entry-snapshots.js";
import { attachSessionEntrySnapshots } from "../../../apps/zavorth-cockpit/src/config/sessions/session-entry-snapshot-values.js";

const legacyReport = {
  source: "run",
  generatedAt: 1_000,
  systemPrompt: {
    chars: 12,
    projectContextChars: 0,
    nonProjectContextChars: 12,
    hash: "a".repeat(64),
  },
  injectedWorkspaceFiles: [],
  skills: { promptChars: 0, entries: [] },
  tools: { listChars: 0, schemaChars: 0, entries: [] },
};

function roundTrip(report: unknown) {
  const split = splitSessionEntrySnapshots({
    sessionKey: "session-lineage",
    systemPromptReport: report,
    hotFact: "retained",
  });
  const snapshot = split.snapshots.find((candidate) => candidate.field === "systemPromptReport");
  const hotEntry = JSON.parse(split.entryJson) as Record<string, unknown>;
  const attached = attachSessionEntrySnapshots(hotEntry, {
    system_prompt_report_json: snapshot?.valueJson ?? null,
  });
  return { split, snapshot, attached };
}

describe("SessionSystemPromptReport snapshot compatibility", () => {
  it("keeps a legacy report valid without inventing composition lineage", () => {
    const { split, snapshot, attached } = roundTrip(legacyReport);

    expect(split.entryJson).not.toContain("systemPromptReport");
    expect(snapshot?.valueJson).toBe(JSON.stringify(legacyReport));
    expect(attached.systemPromptReport).toEqual(legacyReport);
    expect(normalizeSessionSystemPromptComposition(undefined)).toBeUndefined();
  });

  it("round-trips valid composition through the existing generic JSON snapshot", () => {
    const withEntry = appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      stage: "bootstrap-budget",
      cacheRegion: "stable",
      disposition: "injected",
      generatedAt: 1_100,
      chars: 5,
    });
    const composition = appendSystemPromptCompositionStage(withEntry, {
      stage: "dispatch",
      cacheRegion: "mixed",
      chars: 12,
      hash: "b".repeat(64),
      scope: "system-prompt",
      generatedAt: 1_101,
      submission: "provider-api",
    });
    const report = { ...legacyReport, composition };

    const { snapshot, attached } = roundTrip(report);

    expect(attached.systemPromptReport).toEqual(report);
    expect(
      normalizeSessionSystemPromptComposition(
        (attached.systemPromptReport as { composition?: unknown }).composition,
      ),
    ).toEqual(composition);
    expect(snapshot?.valueJson).toContain('"version":1');
  });

  it("rehydrates malformed data defensively as unknown without a migration", () => {
    const malformed = {
      ...legacyReport,
      composition: {
        version: 1,
        nextSequence: 2,
        entries: [{ sequence: 1, disposition: "injected" }],
        stages: [],
        omittedEntries: 0,
        omittedStages: 0,
      },
    };

    const { attached } = roundTrip(malformed);
    const persisted = (attached.systemPromptReport as { composition?: unknown }).composition;

    expect(persisted).toEqual(malformed.composition);
    expect(normalizeSessionSystemPromptComposition(persisted)).toBeUndefined();
  });

  it("persists the newest lineage published on the same report reference", () => {
    const report = {
      ...legacyReport,
      composition: createSystemPromptComposition(),
    } as unknown as SessionSystemPromptReport;
    const reference = report;
    const next = appendSystemPromptCompositionStage(reference.composition, {
      stage: "dispatch",
      cacheRegion: "mixed",
      chars: 12,
      hash: "b".repeat(64),
      scope: "system-prompt",
      generatedAt: 1_101,
      submission: "provider-api",
    });

    const published = publishSystemPromptComposition(reference, next);

    expect(published).toBe(reference);
    expect(reference.composition).toBe(next);

    const { attached } = roundTrip(reference);
    expect(attached.systemPromptReport).toEqual(reference);
    expect(
      normalizeSessionSystemPromptComposition(
        (attached.systemPromptReport as { composition?: unknown }).composition,
      ),
    ).toEqual(next);
  });

  it("keeps prompt text and unsupported raw fields out of composition", () => {
    const composition = appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
      sourceId: "hook.prompt_build.0123456789abcdef",
      layer: "hook",
      stage: "prompt-build",
      cacheRegion: "model-only",
      disposition: "unknown",
      generatedAt: 1_200,
    });
    const serialized = JSON.stringify(composition);

    for (const forbidden of ["text", "content", "snippet", "rawPrompt"]) {
      expect(serialized).not.toMatch(new RegExp(`"${forbidden}"\\s*:`, "u"));
    }
    expect(serialized).not.toContain("private prompt text");
  });
});
