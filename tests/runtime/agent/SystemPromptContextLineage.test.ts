import type { SessionSystemPromptReport } from "../../../apps/zavorth-cockpit/src/config/sessions/session-system-prompt-report.js";
import type { HandleCommandsParams } from "../../../apps/zavorth-cockpit/src/auto-reply/reply/commands-types.js";

// mock-isolation: Model catalog discovery is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/model-catalog-lookup.js", () => ({
  findModelInCatalog: () => undefined,
}));
// mock-isolation: Model catalog selection is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/model-catalog-view.js", () => ({
  selectModelCatalogRuntimeEntry: () => ({ entry: undefined }),
}));
// mock-isolation: Prepared catalog loading may discover plugin runtimes and is irrelevant here.
jest.mock("../../../apps/zavorth-cockpit/src/agents/prepared-model-catalog.js", () => ({
  getPreparedModelCatalogSnapshot: () => undefined,
}));
// mock-isolation: Harness policy discovery is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/thinking-runtime.js", () => ({
  resolveEffectiveAgentRuntime: () => "zavorth",
}));
// mock-isolation: Context-window catalog projection is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/context.js", () => ({
  resolveModelContextTokenProjection: () => ({
    contextTokens: 8_000,
    authoredContextTokens: undefined,
  }),
}));
// mock-isolation: Session context provenance is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/config/sessions/context-token-provenance.js", () => ({
  resolveProjectedSessionContextTokens: () => 8_000,
}));
// mock-isolation: Session store path resolution touches guarded filesystem helpers and is irrelevant here.
jest.mock("../../../apps/zavorth-cockpit/src/config/sessions/session-store-path.js", () => ({
  resolveSessionStorePathForScope: () => undefined,
}));
// mock-isolation: Agent scope resolution is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/agent-scope.js", () => ({
  resolveSessionAgentIds: () => ({ sessionAgentId: "main" }),
}));
// mock-isolation: Bootstrap limits are fixed for this projection test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/embedded-agent-helpers/bootstrap.js", () => ({
  USER_BOOTSTRAP_MAX_CHARS: 10_000,
  resolveBootstrapMaxChars: () => 20_000,
  resolveBootstrapTotalMaxChars: () => 40_000,
}));
// mock-isolation: Transcript classification is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/agents/compaction-real-conversation.js", () => ({
  createRealConversationClassifier: () => () => false,
}));
// mock-isolation: Tool-result measurement pulls in the agent runtime and is irrelevant here.
jest.mock("../../../apps/zavorth-cockpit/src/agents/embedded-agent-runner/tool-result-char-estimator.js", () => ({
  estimateMessageChars: () => 0,
}));
// mock-isolation: Transcript storage is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/gateway/session-transcript-readers.js", () => ({
  readSessionMessagesWithSourceAsync: jest.fn(),
}));
// mock-isolation: Transcript paging is outside the context-report projection under test.
jest.mock("../../../apps/zavorth-cockpit/src/gateway/session-transcript-source-pages.js", () => ({
  iterateSessionTranscriptSourcePages: jest.fn(),
}));
// mock-isolation: Report construction belongs to producers; this suite supplies persisted reports directly.
jest.mock("../../../apps/zavorth-cockpit/src/agents/system-prompt-report.js", () => ({
  buildSystemPromptReport: jest.fn(() => ({
    source: "estimate",
    generatedAt: 2_000,
    bootstrapMaxChars: 20_000,
    bootstrapTotalMaxChars: 40_000,
    sandbox: { mode: "strict", sandboxed: true },
    systemPrompt: {
      chars: 12,
      projectContextChars: 0,
      nonProjectContextChars: 12,
    },
    injectedWorkspaceFiles: [],
    skills: { promptChars: 0, entries: [] },
    tools: { listChars: 0, schemaChars: 0, entries: [] },
  })),
}));
// mock-isolation: Estimate assembly may load ACP policy; this suite checks only the estimate projection.
jest.mock("../../../apps/zavorth-cockpit/src/auto-reply/reply/commands-system-prompt.js", () => ({
  resolveCommandsSystemPromptBundle: async () => ({
    systemPrompt: "estimate prompt",
    tools: [],
    skillsPrompt: "",
    bootstrapFiles: [],
    injectedFiles: [],
    sandboxRuntime: { mode: "strict", sandboxed: true },
  }),
}));
// mock-isolation: Treemap rendering is tested by its owner; this suite checks that composition does not alter its inputs.
jest.mock("../../../apps/zavorth-cockpit/src/auto-reply/reply/context-treemap.js", () => ({
  renderContextTreemapPng: jest.fn(async () => ({
    caption: "Context treemap",
    path: "context-treemap.png",
  })),
}));

import { renderContextTreemapPng } from "../../../apps/zavorth-cockpit/src/auto-reply/reply/context-treemap.js";
import { buildContextReply } from "../../../apps/zavorth-cockpit/src/auto-reply/reply/commands-context-report.js";
import {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/system-prompt-composition.js";

const STAGE_HASH = "a".repeat(64);
const DISPOSITIONS = [
  "injected",
  "missing",
  "truncated",
  "dropped",
  "excluded",
  "unknown",
] as const;
/** Stable readable labels the projection must use instead of the raw enums. */
const DISPOSITION_LABELS: Record<(typeof DISPOSITIONS)[number], string> = {
  injected: "Injected",
  missing: "Missing",
  truncated: "Truncated",
  dropped: "Dropped",
  excluded: "Excluded",
  unknown: "Unknown",
};

function createComposition() {
  let composition = createSystemPromptComposition();
  composition = appendSystemPromptCompositionEntry(composition, {
    sourceId: "workspace.source.0",
    layer: "workspace",
    stage: "source",
    cacheRegion: "stable",
    disposition: "injected",
    generatedAt: 1_000,
    chars: 12,
    conflict: {
      key: "persona.tone",
      outcome: "winner",
      winnerSourceId: "workspace.source.0",
    },
  });
  composition = appendSystemPromptCompositionStage(composition, {
    stage: "render",
    cacheRegion: "stable",
    chars: 48,
    hash: STAGE_HASH,
    scope: "system-prompt",
    generatedAt: 1_001,
    submission: "none",
  });
  for (const [index, disposition] of DISPOSITIONS.slice(1).entries()) {
    composition = appendSystemPromptCompositionEntry(composition, {
      sourceId: `workspace.source.${index + 1}`,
      layer: index % 2 === 0 ? "workspace" : "provider",
      stage: "source",
      cacheRegion: "dynamic",
      disposition,
      generatedAt: 1_002 + index,
      ...(disposition === "unknown" ? {} : { chars: 20 + index }),
      ...(index === 0
        ? {
            conflict: {
              key: "persona.tone",
              outcome: "overridden",
            },
          }
        : {}),
    });
  }
  return composition;
}

function createReport(
  composition?: unknown,
  overrides: Partial<SessionSystemPromptReport> = {},
): SessionSystemPromptReport {
  return {
    source: "run",
    generatedAt: 2_000,
    sessionKey: "session-1",
    provider: "test-provider",
    model: "test-model",
    workspaceDir: "C:\\workspace",
    bootstrapMaxChars: 20_000,
    bootstrapTotalMaxChars: 40_000,
    sandbox: { mode: "strict", sandboxed: true },
    systemPrompt: {
      chars: 120,
      projectContextChars: 40,
      nonProjectContextChars: 80,
      hash: "b".repeat(64),
    },
    ...(composition === undefined ? {} : { composition: composition as never }),
    injectedWorkspaceFiles: [],
    skills: {
      promptChars: 10,
      hash: "c".repeat(64),
      entries: [],
    },
    tools: {
      listChars: 8,
      schemaChars: 16,
      entries: [],
    },
    ...overrides,
  };
}

function createParams(
  mode: "list" | "detail" | "deep" | "json" | "map",
  report: SessionSystemPromptReport,
): HandleCommandsParams {
  return {
    ctx: {} as HandleCommandsParams["ctx"],
    cfg: {} as HandleCommandsParams["cfg"],
    command: {
      surface: "test",
      channel: "test",
      ownerList: [],
      senderIsOwner: true,
      isAuthorizedSender: true,
      rawBodyNormalized: `/context ${mode}`,
      commandBodyNormalized: `/context ${mode}`,
    },
    agentId: "main",
    directives: {} as HandleCommandsParams["directives"],
    elevated: {} as HandleCommandsParams["elevated"],
    sessionEntry: {
      systemPromptReport: report,
    } as HandleCommandsParams["sessionEntry"],
    sessionKey: "session-1",
    workspaceDir: "C:\\workspace",
    defaultGroupActivation: () => "always",
    resolveDefaultThinkLevel: async () => undefined,
    provider: "test-provider",
    model: "test-model",
    contextTokens: 8_000,
    isGroup: false,
  };
}

async function runContext(
  mode: "list" | "detail" | "deep" | "json" | "map",
  report: SessionSystemPromptReport,
): Promise<string> {
  const reply = await buildContextReply(createParams(mode, report));
  expect(typeof reply.text).toBe("string");
  return reply.text;
}

function extractLineage(text: string): string {
  const start = text.indexOf("Composition lineage");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = text.indexOf("\nInjected workspace files:", start);
  return text.slice(start, end === -1 ? undefined : end);
}

describe("/context composition lineage", () => {
  it("shows all six dispositions in sequence order for detail and deep", async () => {
    const composition = createComposition();

    for (const mode of ["detail", "deep"] as const) {
      const text = await runContext(mode, createReport(composition));
      const lineage = extractLineage(text);

      expect(lineage).toContain("Composition lineage:");
      for (const disposition of DISPOSITIONS) {
        expect(lineage).toContain(`disposition=${DISPOSITION_LABELS[disposition]}`);
      }
      expect(lineage).toContain("source=workspace.source.0");
      expect(lineage).toContain("layer=Workspace");
      expect(lineage).toContain("stage=Source");
      expect(lineage).toContain("cacheRegion=Stable");
      expect(lineage).toContain("conflict key=persona.tone");
      expect(lineage).toContain("outcome=Winner");
      expect(lineage).toContain("winner=workspace.source.0");
      expect(lineage).toContain("chars=12");
      expect(lineage).toContain(`hash=${STAGE_HASH.slice(0, 12)}…`);
      expect(lineage).not.toContain(STAGE_HASH);

      const sequenceMatches = [...lineage.matchAll(/\[(\d+)\]/gu)].map((match) => Number(match[1]));
      expect(sequenceMatches).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it("never prints the raw lineage enum tokens", async () => {
    const lineage = extractLineage(await runContext("detail", createReport(createComposition())));

    for (const rawToken of [
      "layer=workspace",
      "layer=provider",
      "stage=source",
      "stage=render",
      "cacheRegion=stable",
      "cacheRegion=dynamic",
      "disposition=injected",
      "disposition=unknown",
      "outcome=winner",
      "outcome=overridden",
      "scope=system-prompt",
      "submission=none",
    ]) {
      expect(lineage).not.toContain(rawToken);
    }
  });

  it("shows each stage scope and only known submissions", async () => {
    let composition = createSystemPromptComposition();
    composition = appendSystemPromptCompositionStage(composition, {
      stage: "provider-payload",
      cacheRegion: "dynamic",
      chars: 64,
      hash: STAGE_HASH,
      scope: "provider-request-payload",
      generatedAt: 1_000,
      submission: "provider-api",
    });
    composition = appendSystemPromptCompositionStage(composition, {
      stage: "cli-finalize",
      cacheRegion: "dynamic",
      chars: 72,
      hash: STAGE_HASH,
      scope: "cli-system-prompt",
      generatedAt: 1_001,
    });

    const lineage = extractLineage(await runContext("detail", createReport(composition)));
    const providerLine = lineage.split("\n").find((line) => line.startsWith("- [1]"));
    const cliLine = lineage.split("\n").find((line) => line.startsWith("- [2]"));

    expect(providerLine).toContain("stage=Provider payload");
    expect(providerLine).toContain("scope=Provider request payload");
    expect(providerLine).toContain("submission=Provider API");
    expect(providerLine).toContain("bytes=64");
    expect(providerLine).not.toContain("chars=64");
    expect(cliLine).toContain("stage=CLI finalize");
    expect(cliLine).toContain("scope=CLI system prompt");
    expect(cliLine).toContain("chars=72");
    expect(cliLine).not.toContain("submission=");
  });

  it("keeps the complete valid composition in /context json", async () => {
    const composition = createComposition();
    const text = await runContext("json", createReport(composition));
    const payload = JSON.parse(text) as { report: SessionSystemPromptReport };

    expect(payload.report).toEqual(createReport(composition));
    expect(payload.report.composition).toEqual(composition);
    expect(payload.report.composition?.entries).toHaveLength(6);
    expect(payload.report.composition?.stages).toHaveLength(1);
  });

  it("reports legacy, estimate, malformed, and unsupported composition as Unknown", async () => {
    const legacy = await runContext("detail", createReport());
    expect(extractLineage(legacy)).toContain(
      "Composition lineage: Unknown (legacy report; composition lineage was not recorded).",
    );
    expect(extractLineage(legacy)).not.toMatch(/\b(?:OK|0|success)\b/u);

    const estimate = await runContext(
      "detail",
      createReport(undefined, { source: "estimate" }),
    );
    expect(extractLineage(estimate)).toContain(
      "Composition lineage: Unknown (estimate report; no execution lineage was recorded).",
    );
    expect(extractLineage(estimate)).not.toMatch(/dispatch|provider-(?:payload|wire)/iu);

    const composition = createComposition();
    const malformed = await runContext(
      "detail",
      createReport({ ...composition, nextSequence: 999 }),
    );
    expect(extractLineage(malformed)).toContain(
      "Composition lineage: Unknown (malformed or unsupported composition data).",
    );
    expect(extractLineage(malformed)).not.toMatch(/\b(?:OK|0|success)\b/u);

    const unsupported = await runContext(
      "detail",
      createReport({ ...composition, version: 2 }),
    );
    expect(extractLineage(unsupported)).toContain(
      "Composition lineage: Unknown (malformed or unsupported composition data).",
    );
  });

  it("normalizes a future disposition to unknown without inventing reachability", async () => {
    const composition = createComposition();
    const future = {
      ...composition,
      entries: composition.entries.map((entry, index) =>
        index === 0 ? { ...entry, disposition: "future-disposition" } : entry,
      ),
    };
    const text = await runContext("detail", createReport(future));
    const lineage = extractLineage(text);

    expect(lineage).toContain("disposition=Unknown");
    expect(lineage).not.toContain("future-disposition");
    expect(lineage).not.toMatch(/dispatch|provider-(?:payload|wire)/iu);
  });

  it("keeps native_unverified as unknown and does not invent a producer", async () => {
    const composition = appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      stage: "bootstrap-budget",
      cacheRegion: "stable",
      disposition: "unknown",
      generatedAt: 1_000,
    });
    const report = createReport(composition, {
      injectedWorkspaceFiles: [
        {
          name: "AGENTS.md",
          path: "C:\\workspace\\AGENTS.md",
          missing: false,
          rawChars: 100,
          injectionStatus: "native_unverified",
          injectedChars: null,
          truncated: null,
        },
      ],
    });
    const text = await runContext("detail", report);
    const lineage = extractLineage(text);

    expect(text).toContain("- AGENTS.md: NATIVE/UNVERIFIED |");
    expect(lineage).toContain("disposition=Unknown");
    expect(lineage).not.toMatch(/dispatch|provider-(?:payload|wire)/iu);
  });

  it("projects a verified file fully dropped as DROPPED and keeps lineage dropped", async () => {
    const composition = appendSystemPromptCompositionEntry(createSystemPromptComposition(), {
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      stage: "bootstrap-budget",
      cacheRegion: "stable",
      disposition: "dropped",
      generatedAt: 1_000,
      chars: 0,
    });
    const report = createReport(composition, {
      injectedWorkspaceFiles: [
        {
          name: "AGENTS.md",
          path: "C:\\workspace\\AGENTS.md",
          missing: false,
          rawChars: 120,
          injectionStatus: "verified",
          injectedChars: 0,
          truncated: false,
        },
      ],
    });

    const text = await runContext("detail", report);
    expect(text).toContain("- AGENTS.md: DROPPED |");
    expect(text).not.toContain("- AGENTS.md: OK |");
    expect(extractLineage(text)).toContain("disposition=Dropped");
  });

  it("labels every measured workspace file status explicitly", async () => {
    const report = createReport(undefined, {
      injectedWorkspaceFiles: [
        {
          name: "AGENTS.md",
          path: "C:\\workspace\\AGENTS.md",
          missing: false,
          rawChars: 120,
          injectionStatus: "verified",
          injectedChars: 120,
          truncated: false,
        },
        {
          name: "SOUL.md",
          path: "C:\\workspace\\SOUL.md",
          missing: false,
          rawChars: 120,
          injectionStatus: "verified",
          injectedChars: 60,
          truncated: true,
        },
        {
          name: "USER.md",
          path: "C:\\workspace\\USER.md",
          missing: false,
          rawChars: 120,
          injectionStatus: "verified",
          injectedChars: 0,
          truncated: false,
        },
        {
          name: "TOOLS.md",
          path: "C:\\workspace\\TOOLS.md",
          missing: false,
          rawChars: 0,
          injectionStatus: "verified",
          injectedChars: 0,
          truncated: false,
        },
        {
          name: "MEMORY.md",
          path: "C:\\workspace\\MEMORY.md",
          missing: true,
          rawChars: 0,
          injectionStatus: "verified",
          injectedChars: 0,
          truncated: false,
        },
        {
          // A malformed persisted record cannot be classified; it stays unknown.
          name: "NOTES.md",
          path: "C:\\workspace\\NOTES.md",
          missing: "yes" as never,
          rawChars: 10,
          injectionStatus: "verified",
          injectedChars: 5,
          truncated: false,
        },
      ],
    });

    const text = await runContext("detail", report);

    expect(text).toContain("- AGENTS.md: OK |");
    expect(text).toContain("- SOUL.md: TRUNCATED |");
    expect(text).toContain("- USER.md: DROPPED |");
    expect(text).toContain("- TOOLS.md: EXCLUDED |");
    expect(text).toContain("- MEMORY.md: MISSING |");
    expect(text).toContain("- NOTES.md: UNKNOWN |");
  });

  it("includes omitted counters only when observations were omitted", async () => {
    const composition = createComposition();
    const withOmissions = {
      ...composition,
      nextSequence: composition.nextSequence + 3,
      omittedEntries: 2,
      omittedStages: 1,
    };

    const omitted = extractLineage(await runContext("detail", createReport(withOmissions)));
    expect(omitted).toContain("Omitted entries: 2");
    expect(omitted).toContain("Omitted stages: 1");

    const complete = extractLineage(await runContext("detail", createReport(composition)));
    expect(complete).not.toContain("Omitted entries:");
    expect(complete).not.toContain("Omitted stages:");
  });

  it("never prints raw prompt text or snippets from composition observations", async () => {
    const secret = "RAW_PROMPT_SECRET_MUST_NOT_BE_PRINTED";
    const composition = createComposition();
    const withRawExtras = {
      ...composition,
      entries: composition.entries.map((entry) => ({
        ...entry,
        text: secret,
        content: secret,
        snippet: secret,
      })),
      stages: composition.stages.map((stage) => ({
        ...stage,
        text: secret,
        snippet: secret,
      })),
    };
    const text = await runContext("detail", createReport(withRawExtras));

    expect(text).not.toContain(secret);
    expect(text).not.toMatch(/(?:promptText|rawPrompt|snippet)=/u);
  });

  it("keeps list, map, and tracked size/token totals unchanged by composition", async () => {
    const composition = createComposition();
    const withComposition = createReport(composition);
    const withoutComposition = createReport();

    const listWith = await runContext("list", withComposition);
    const listWithout = await runContext("list", withoutComposition);
    expect(listWith).toBe(listWithout);
    expect(listWith).not.toContain("Composition lineage");

    const treemapMock = jest.mocked(renderContextTreemapPng);
    treemapMock.mockClear();
    const mapWith = await runContext("map", withComposition);
    const mapWithout = await runContext("map", withoutComposition);
    expect(mapWith).toBe(mapWithout);
    expect(treemapMock).toHaveBeenCalledTimes(2);
    const [withCall] = treemapMock.mock.calls;
    const [withoutCall] = treemapMock.mock.calls.slice(1);
    expect(withCall[0].conversation).toEqual(withoutCall[0].conversation);
    expect(withCall[0].session).toEqual(withoutCall[0].session);

    const detailWith = await runContext("detail", withComposition);
    const detailWithout = await runContext("detail", withoutComposition);
    const trackedLine = (text: string) =>
      text.split("\n").find((line) => line.startsWith("Tracked prompt estimate:"));
    const tokensLine = (text: string) =>
      text.split("\n").find((line) => line.startsWith("Session tokens (cached):"));
    expect(trackedLine(detailWith)).toBe(trackedLine(detailWithout));
    expect(tokensLine(detailWith)).toBe(tokensLine(detailWithout));
  });
});
