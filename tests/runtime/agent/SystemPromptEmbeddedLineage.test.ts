import { createHash } from "node:crypto";

// mock-isolation: Tool schema publication is outside the embedded system-prompt lineage contract.
jest.mock(
  "../../../apps/zavorth-cockpit/packages/ai/src/providers/tool-schema-json-projection.js",
  () => ({ getPublishedRuntimeToolInputSchema: () => undefined }),
);

import type { SessionSystemPromptReport } from "../../../apps/zavorth-cockpit/src/config/sessions/session-system-prompt-report.js";
import {
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/system-prompt-composition.js";
import { publishSystemPromptComposition } from "../../../apps/zavorth-cockpit/src/agents/system-prompt-report.js";
import {
  buildProviderPromptCompositionObservation,
  recordEmbeddedSystemPromptStage,
  recordProviderPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/embedded-agent-runner/run/system-prompt-lineage.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function createReport(): SessionSystemPromptReport {
  return {
    systemPrompt: {
      chars: 4,
      hash: sha256("base"),
      projectContextChars: 0,
      nonProjectContextChars: 4,
    },
    composition: appendSystemPromptCompositionStage(createSystemPromptComposition(), {
      stage: "provider-transform",
      cacheRegion: "mixed",
      chars: 4,
      hash: sha256("base"),
      scope: "system-prompt",
      generatedAt: 1_000,
      submission: "none",
    }),
  } as SessionSystemPromptReport;
}

describe("embedded system prompt lineage", () => {
  it("preserves earlier stages and hashes the exact post-pipeline prompt", () => {
    const report = createReport();
    const originalLegacyHash = report.systemPrompt.hash;

    recordEmbeddedSystemPromptStage(report, {
      stage: "prompt-build",
      cacheRegion: "model-only",
      systemPrompt: "base\nmodel identity",
      generatedAt: 1_100,
      submission: "none",
    });

    expect(report.composition?.stages).toHaveLength(2);
    expect(report.composition?.stages[1]).toMatchObject({
      sequence: 2,
      stage: "prompt-build",
      chars: "base\nmodel identity".length,
      hash: sha256("base\nmodel identity"),
      scope: "system-prompt",
      submission: "none",
    });
    expect(report.systemPrompt.hash).toBe(originalLegacyHash);
    expect(JSON.stringify(report.composition)).not.toContain("model identity");
  });

  it("records dispatch even when its bytes match the preceding mutation", () => {
    const report = createReport();

    recordEmbeddedSystemPromptStage(report, {
      stage: "model-identity",
      cacheRegion: "model-only",
      systemPrompt: "base\nmodel",
      generatedAt: 1_101,
    });
    recordEmbeddedSystemPromptStage(report, {
      stage: "dispatch",
      cacheRegion: "mixed",
      systemPrompt: "base\nmodel",
      generatedAt: 1_102,
      submission: "provider-api",
    });

    expect(report.composition?.stages.map((stage) => stage.stage)).toEqual([
      "provider-transform",
      "model-identity",
      "dispatch",
    ]);
    expect(report.composition?.stages[2]?.submission).toBe("provider-api");
  });

  it("keeps legacy reports without lineage unknown", () => {
    const report = {} as SessionSystemPromptReport;

    recordEmbeddedSystemPromptStage(report, {
      stage: "prompt-build",
      cacheRegion: "mixed",
      systemPrompt: "new prompt",
      generatedAt: 1_100,
    });
    recordProviderPromptComposition(report, {
      kind: "payload",
      digest: "c".repeat(64),
      byteWeight: 20,
      generatedAt: 1_101,
    });

    expect(report.composition).toBeUndefined();
  });

  it("distinguishes the whole post-onPayload payload from the encoded wire body", () => {
    const report = createReport();

    // One encoded preparation publishes one observation carrying both identities.
    recordProviderPromptComposition(
      report,
      buildProviderPromptCompositionObservation(
        {
          digest: "d".repeat(64),
          byteWeight: 24,
          payloadDigest: "c".repeat(64),
          payloadByteWeight: 20,
        },
        { encode: true, generatedAt: 1_100 },
      ),
    );

    expect(report.composition?.stages.slice(1)).toEqual([
      expect.objectContaining({
        sequence: 2,
        stage: "provider-payload",
        scope: "provider-request-payload",
        chars: 20,
        hash: "c".repeat(64),
      }),
      expect.objectContaining({
        sequence: 3,
        stage: "provider-wire",
        scope: "provider-wire-body",
        chars: 24,
        hash: "d".repeat(64),
      }),
    ]);
    expect(report.composition?.stages.some((stage) => stage.scope === "system-prompt")).toBe(true);
    expect(JSON.stringify(report.composition)).not.toMatch(
      /"(?:text|content|snippet|rawPrompt)"\s*:/u,
    );
  });

  it("publishes one coherent provider observation per preparation", () => {
    const encoded = buildProviderPromptCompositionObservation(
      {
        digest: "d".repeat(64),
        byteWeight: 24,
        payloadDigest: "c".repeat(64),
        payloadByteWeight: 20,
      },
      { encode: true, generatedAt: 1_100 },
    );
    const notEncoded = buildProviderPromptCompositionObservation(
      {
        digest: "c".repeat(64),
        byteWeight: 20,
      },
      { encode: false, generatedAt: 1_100 },
    );

    expect(encoded).toEqual({
      kind: "wire",
      digest: "d".repeat(64),
      byteWeight: 24,
      generatedAt: 1_100,
      payloadDigest: "c".repeat(64),
      payloadByteWeight: 20,
    });
    expect(notEncoded).toEqual({
      kind: "payload",
      digest: "c".repeat(64),
      byteWeight: 20,
      generatedAt: 1_100,
    });
    expect(notEncoded.payloadDigest).toBeUndefined();
    expect(notEncoded.payloadByteWeight).toBeUndefined();
  });

  it("records one payload boundary for a preparation that was not encoded", () => {
    const report = createReport();

    recordProviderPromptComposition(
      report,
      buildProviderPromptCompositionObservation(
        {
          digest: "c".repeat(64),
          byteWeight: 20,
        },
        { encode: false, generatedAt: 1_100 },
      ),
    );

    expect(report.composition?.stages.slice(1)).toEqual([
      expect.objectContaining({
        sequence: 2,
        stage: "provider-payload",
        scope: "provider-request-payload",
        chars: 20,
        hash: "c".repeat(64),
      }),
    ]);
  });

  it("replaces the published composition instead of mutating it", () => {
    const report = createReport();
    const published = report.composition;
    const publishedSnapshot = structuredClone(published);

    recordEmbeddedSystemPromptStage(report, {
      stage: "prompt-build",
      cacheRegion: "model-only",
      systemPrompt: "base\nmodel identity",
      generatedAt: 1_100,
    });

    expect(report.composition).not.toBe(published);
    expect(published).toEqual(publishedSnapshot);
    expect(report.composition?.stages).toHaveLength(2);
  });

  it("keeps the report reference while the composition is replaced", () => {
    const report = createReport();
    const reference = report;
    const next = appendSystemPromptCompositionStage(createSystemPromptComposition(), {
      stage: "dispatch",
      cacheRegion: "mixed",
      chars: 4,
      hash: sha256("base"),
      scope: "system-prompt",
      generatedAt: 1_100,
      submission: "provider-api",
    });

    const returned = publishSystemPromptComposition(report, next);

    expect(returned).toBe(reference);
    expect(reference.composition).toBe(next);
  });
});
