// mock-isolation: Tool schema publication is outside the bootstrap lineage contract.
jest.mock(
  "../../../apps/zavorth-cockpit/packages/ai/src/providers/tool-schema-json-projection.js",
  () => ({ getPublishedRuntimeToolInputSchema: () => undefined }),
);
// mock-isolation: Agent scope resolution is unrelated to the fixed bootstrap budget fixture.
jest.mock("../../../apps/zavorth-cockpit/src/agents/agent-scope.js", () => ({
  resolveAgentConfig: () => undefined,
}));
// mock-isolation: Use the real UTF-16 helpers without loading the broad runtime utils barrel.
jest.mock("../../../apps/zavorth-cockpit/src/utils.js", () =>
  jest.requireActual(
    "../../../apps/zavorth-cockpit/packages/normalization-core/src/utf16-slice.js",
  ),
);

import {
  buildBootstrapInjectionStats,
  classifyBootstrapInjectionDisposition,
} from "../../../apps/zavorth-cockpit/src/agents/bootstrap-budget.js";
import { buildBootstrapContextFiles } from "../../../apps/zavorth-cockpit/src/agents/embedded-agent-helpers/bootstrap.js";
import { buildSystemPromptReport } from "../../../apps/zavorth-cockpit/src/agents/system-prompt-report.js";

const buildLineageReport = (stats: ReturnType<typeof buildBootstrapInjectionStats>) =>
  buildSystemPromptReport({
    source: "run",
    generatedAt: 3_000,
    bootstrapMaxChars: 4_000,
    systemPrompt: "rendered prompt",
    injectedWorkspaceFiles: stats,
    skillsPrompt: "",
    tools: [],
    initialBoundary: {
      stage: "render",
      cacheRegion: "stable",
      submission: "none",
    },
  } as Parameters<typeof buildSystemPromptReport>[0]);

describe("bootstrap system prompt lineage", () => {
  it("keeps the real oversized personal USER.md branch as dropped, not truncated", () => {
    const personalPath = "C:\\private\\profiles\\grey\\USER.md";
    const personalContent = "personal directives ".repeat(300);
    const injectedFiles = buildBootstrapContextFiles(
      [
        {
          name: "USER.md",
          path: personalPath,
          content: personalContent,
          missing: false,
          personalUser: true,
          origin: { kind: "personal", rootPath: "C:\\private\\profiles\\grey" },
        },
      ],
      { maxChars: 4_000, totalMaxChars: 60_000 },
    );

    expect(injectedFiles).toEqual([]);
    const stats = buildBootstrapInjectionStats({
      bootstrapFiles: [
        {
          name: "USER.md",
          path: personalPath,
          content: personalContent,
          missing: false,
          personalUser: true,
          origin: { kind: "personal", rootPath: "C:\\private\\profiles\\grey" },
        },
      ],
      injectedFiles,
    });
    expect(stats[0]?.rawChars).toBeGreaterThan(4_000);
    expect(stats[0]?.injectedChars).toBe(0);
    expect(stats[0]?.truncated).toBe(false);
    expect(classifyBootstrapInjectionDisposition(stats[0]!)).toBe("dropped");

    const report = buildLineageReport(stats);
    expect(report.composition?.entries[0]).toMatchObject({
      sourceId: "personal.bootstrap.0",
      layer: "personal",
      stage: "bootstrap-budget",
      disposition: "dropped",
    });
    expect(JSON.stringify(report.composition)).not.toContain(personalPath);
    expect(JSON.stringify(report.composition)).not.toContain("personal directives");
  });

  it("keeps a real partially injected bootstrap file as truncated", () => {
    const workspacePath = "C:\\private\\workspace\\BOOTSTRAP.md";
    const workspaceContent = "x".repeat(5_000);
    const injectedFiles = buildBootstrapContextFiles(
      [
        {
          name: "BOOTSTRAP.md",
          path: workspacePath,
          content: workspaceContent,
          missing: false,
          origin: { kind: "agent-workspace" },
        },
      ],
      { maxChars: 4_000, totalMaxChars: 60_000 },
    );

    expect(injectedFiles).toHaveLength(1);
    expect(injectedFiles[0]?.content.length).toBeGreaterThan(0);
    expect(injectedFiles[0]?.content.length).toBeLessThan(workspaceContent.length);

    const stats = buildBootstrapInjectionStats({
      bootstrapFiles: [
        {
          name: "BOOTSTRAP.md",
          path: workspacePath,
          content: workspaceContent,
          missing: false,
          origin: { kind: "agent-workspace" },
        },
      ],
      injectedFiles,
    });
    expect(stats[0]?.truncated).toBe(true);
    expect(classifyBootstrapInjectionDisposition(stats[0]!)).toBe("truncated");

    const report = buildLineageReport(stats);
    expect(report.composition?.entries[0]).toMatchObject({
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      disposition: "truncated",
    });
  });

  it("records declared persona and personal-preference winners without path leakage", () => {
    const stats = [
      {
        name: "SOUL.md",
        path: "C:\\private\\workspace\\SOUL.md",
        origin: { kind: "agent-workspace" as const },
        missing: false,
        rawChars: 20,
        injectedChars: 20,
        truncated: false,
      },
      {
        name: "USER.md",
        path: "C:\\private\\workspace\\USER.md",
        origin: { kind: "agent-workspace" as const },
        missing: false,
        rawChars: 20,
        injectedChars: 20,
        truncated: false,
      },
      {
        name: "USER.md",
        path: "C:\\private\\profiles\\grey\\USER.md",
        origin: { kind: "personal" as const },
        missing: false,
        rawChars: 20,
        injectedChars: 20,
        truncated: false,
      },
    ];

    const report = buildLineageReport(stats);
    expect(report.composition?.entries.map((entry) => [entry.sourceId, entry.conflict])).toEqual([
      [
        "workspace.bootstrap.0",
        {
          key: "agent-persona",
          outcome: "winner",
          winnerSourceId: "workspace.bootstrap.0",
        },
      ],
      [
        "workspace.bootstrap.1",
        {
          key: "human-preferences",
          outcome: "overridden",
          winnerSourceId: "personal.bootstrap.0",
        },
      ],
      [
        "personal.bootstrap.0",
        {
          key: "human-preferences",
          outcome: "winner",
          winnerSourceId: "personal.bootstrap.0",
        },
      ],
    ]);
    expect(JSON.stringify(report.composition)).not.toContain("C:\\private");
  });

  it("maps bootstrap facts to every disposition without synthesizing native verification", () => {
    expect(
      classifyBootstrapInjectionDisposition({
        missing: true,
        rawChars: 0,
        injectedChars: 0,
        truncated: false,
      }),
    ).toBe("missing");
    expect(
      classifyBootstrapInjectionDisposition({
        missing: false,
        rawChars: 10,
        injectedChars: 10,
        truncated: false,
      }),
    ).toBe("injected");
    expect(
      classifyBootstrapInjectionDisposition({
        missing: false,
        rawChars: 10,
        injectedChars: 4,
        truncated: true,
      }),
    ).toBe("truncated");
    expect(
      classifyBootstrapInjectionDisposition({
        missing: false,
        rawChars: 10,
        injectedChars: 0,
        truncated: false,
      }),
    ).toBe("dropped");
    expect(
      classifyBootstrapInjectionDisposition({
        missing: false,
        rawChars: 0,
        injectedChars: 0,
        truncated: false,
      }),
    ).toBe("excluded");
    expect(
      classifyBootstrapInjectionDisposition({
        missing: false,
        rawChars: 10,
        injectedChars: null,
        truncated: false,
        injectionStatus: "native_unverified",
      } as unknown as ReturnType<typeof buildBootstrapInjectionStats>[number]),
    ).toBe("unknown");
  });
});
