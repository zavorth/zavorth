import { createHash } from "node:crypto";

// mock-isolation: Tool schema publication is outside the CLI system-prompt lineage contract.
jest.mock(
  "../../../apps/zavorth-cockpit/packages/ai/src/providers/tool-schema-json-projection.js",
  () => ({ getPublishedRuntimeToolInputSchema: () => undefined }),
);

import {
  buildCliSystemPromptReport,
  recordCliSystemPromptDispatch,
  resolveCliProcessSystemPromptDelivery,
  resolveCliSystemPromptDelivery,
  resolveCliSystemPromptPayload,
} from "../../../apps/zavorth-cockpit/src/agents/cli-runner/system-prompt-lineage.js";

const CACHE_BOUNDARY = "\n<!-- ZAVORTH_CACHE_BOUNDARY -->\n";
const FINAL_PROMPT = `stable instructions${CACHE_BOUNDARY}dynamic instructions`;
const POST_STRIP_PROMPT = "stable instructions\ndynamic instructions";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

const buildReport = (systemPrompt = FINAL_PROMPT) =>
  buildCliSystemPromptReport({
    source: "run",
    generatedAt: 1_000,
    bootstrapMaxChars: 4_000,
    systemPrompt,
    injectedWorkspaceFiles: [
      {
        name: "AGENTS.md",
        path: "C:\\private\\workspace\\AGENTS.md",
        origin: { kind: "agent-workspace" },
        missing: false,
        rawChars: 5,
        injectedChars: 5,
        truncated: false,
      },
    ],
    skillsPrompt: "",
    tools: [],
  });

describe("CLI system prompt lineage", () => {
  it("records the post-hook CLI finalize boundary without claiming a delivery", () => {
    const report = buildReport();

    expect(report.composition?.entries).toHaveLength(1);
    expect(report.composition?.entries[0]).toMatchObject({
      sequence: 1,
      sourceId: "workspace.bootstrap.0",
      layer: "workspace",
      stage: "bootstrap-budget",
      disposition: "injected",
      chars: 5,
    });
    expect(report.composition?.stages).toEqual([
      {
        sequence: 2,
        stage: "cli-finalize",
        cacheRegion: "mixed",
        chars: FINAL_PROMPT.length,
        hash: hash(FINAL_PROMPT),
        scope: "system-prompt",
        generatedAt: 1_000,
        submission: "none",
      },
    ]);
    expect(report.systemPrompt.hash).toBe(hash(FINAL_PROMPT));
    expect(JSON.stringify(report.composition)).not.toContain("C:\\private\\workspace");
    expect(JSON.stringify(report.composition)).not.toContain("stable instructions");
  });

  it("hashes only the exact post-strip payload at the selected transport boundary", () => {
    const report = buildReport();
    const delivery = resolveCliProcessSystemPromptDelivery({
      backend: {
        systemPromptArg: "--system-prompt",
        systemPromptFileArg: "--system-prompt-file",
        systemPromptWhen: "first",
      },
      systemPrompt: FINAL_PROMPT,
      systemPromptFilePath: "C:\\private\\system-prompt.md",
      useResume: false,
    });

    expect(delivery).toEqual({
      submission: "cli-file",
      systemPrompt: POST_STRIP_PROMPT,
    });
    recordCliSystemPromptDispatch({ report, delivery, generatedAt: 2_000 });

    expect(report.composition?.entries).toContainEqual(
      expect.objectContaining({
        sourceId: "transport.cli.system_prompt",
        layer: "transport",
        stage: "cli-dispatch",
        disposition: "injected",
        chars: POST_STRIP_PROMPT.length,
      }),
    );
    expect(report.composition?.stages.at(-1)).toEqual({
      sequence: 4,
      stage: "cli-dispatch",
      cacheRegion: "mixed",
      chars: POST_STRIP_PROMPT.length,
      hash: hash(POST_STRIP_PROMPT),
      scope: "cli-system-prompt",
      generatedAt: 2_000,
      submission: "cli-file",
    });
    expect(report.composition?.stages.at(-1)?.hash).not.toBe(hash(FINAL_PROMPT));
  });

  it("proves argv, file, plugin, and node payloads with their real submission identities", () => {
    for (const transport of ["argv", "file", "plugin", "node"] as const) {
      const report = buildReport();
      const delivery = resolveCliSystemPromptDelivery({
        transport,
        systemPrompt: FINAL_PROMPT,
        shouldSend: true,
      });

      expect(delivery).toEqual({
        submission: `cli-${transport}`,
        systemPrompt:
          transport === "plugin" ? POST_STRIP_PROMPT.trim() : POST_STRIP_PROMPT,
      });
      recordCliSystemPromptDispatch({ report, delivery, generatedAt: 2_000 });

      expect(report.composition?.stages.at(-1)).toMatchObject({
        stage: "cli-dispatch",
        scope: "cli-system-prompt",
        hash: hash(delivery.systemPrompt),
        submission: `cli-${transport}`,
      });
    }
  });

  it("does not represent a resume without re-submission as excluded or delivered", () => {
    const report = buildReport();
    const processDelivery = resolveCliProcessSystemPromptDelivery({
      backend: {
        systemPromptArg: "--system-prompt",
        systemPromptWhen: "first",
      },
      systemPrompt: FINAL_PROMPT,
      useResume: true,
      sendSystemPromptOnResume: false,
    });
    const pluginDelivery = resolveCliSystemPromptDelivery({
      transport: "plugin",
      systemPrompt: FINAL_PROMPT,
      shouldSend: false,
    });

    expect(processDelivery).toBeUndefined();
    expect(pluginDelivery).toBeUndefined();
    expect(report.composition?.entries).not.toContainEqual(
      expect.objectContaining({ sourceId: "transport.cli.system_prompt" }),
    );
    expect(report.composition?.stages).toHaveLength(1);
    expect(report.composition?.stages[0]?.stage).toBe("cli-finalize");
    expect(JSON.stringify(report.composition)).not.toContain("excluded");
  });

  it("keeps dispatch sequence monotonic and stores no prompt, path, or snippet", () => {
    const report = buildReport();
    const delivery = {
      submission: "cli-argv" as const,
      systemPrompt: resolveCliSystemPromptPayload({
        transport: "argv",
        systemPrompt: FINAL_PROMPT,
      }),
    };

    recordCliSystemPromptDispatch({ report, delivery, generatedAt: 2_000 });
    recordCliSystemPromptDispatch({ report, delivery, generatedAt: 3_000 });

    expect(report.composition?.entries.map((entry) => entry.sequence)).toEqual([1, 3]);
    expect(report.composition?.stages.map((stage) => stage.sequence)).toEqual([2, 4, 5]);
    expect(report.composition?.nextSequence).toBe(6);
    const serialized = JSON.stringify(report.composition);
    expect(serialized).not.toContain("stable instructions");
    expect(serialized).not.toContain("dynamic instructions");
    expect(serialized).not.toContain("C:\\private");
  });

  it("replaces the published composition without mutating it or the report", () => {
    const report = buildReport();
    const published = report.composition;
    const publishedSnapshot = structuredClone(published);
    const delivery = {
      submission: "cli-argv" as const,
      systemPrompt: resolveCliSystemPromptPayload({
        transport: "argv",
        systemPrompt: FINAL_PROMPT,
      }),
    };

    const returned = recordCliSystemPromptDispatch({ report, delivery, generatedAt: 2_000 });

    expect(returned).toBe(report);
    expect(report.composition).not.toBe(published);
    expect(published).toEqual(publishedSnapshot);
  });
});
