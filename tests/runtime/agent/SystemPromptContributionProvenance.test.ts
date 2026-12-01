import { createHash } from "node:crypto";

// mock-isolation: The hook runner's log formatter pulls the process logger; this suite observes hook results only.
jest.mock("../../../apps/zavorth-cockpit/src/hooks/fire-and-forget.js", () => ({
  formatHookErrorForLog: (error: unknown) => String(error),
}));
jest.mock("../../../apps/zavorth-cockpit/src/infra/errors.js", () => ({
  formatErrorMessage: (error: unknown) => String(error),
}));
jest.mock("../../../apps/zavorth-cockpit/src/plugins/hook-isolation.js", () => ({
  cloneHookIsolationValue: (_hookName: string, value: unknown) => value,
  clonePromptHookEvent: (_hookName: string, event: { messages?: unknown[] }) => ({
    ...event,
    messages: [...(event.messages ?? [])],
  }),
  HookIsolationError: class HookIsolationError extends Error {},
}));
jest.mock("../../../apps/zavorth-cockpit/src/plugins/hook-reply-payload.js", () => ({
  acceptPluginReplyPayload: (payload: unknown) => payload,
  toPluginReplyPayload: (payload: unknown) => payload,
}));
jest.mock("../../../apps/zavorth-cockpit/src/plugins/runtime/subagent-requester-context.js", () => ({
  withPluginSubagentRequesterContext: (_context: unknown, run: () => unknown) => run(),
}));

import type { SessionSystemPromptReport } from "../../../apps/zavorth-cockpit/src/config/sessions/session-system-prompt-report.js";
import {
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
} from "../../../apps/zavorth-cockpit/src/agents/system-prompt-composition.js";
import { recordHookPromptBuildProvenance } from "../../../apps/zavorth-cockpit/src/agents/embedded-agent-runner/run/system-prompt-provenance.js";
import { createHookRunner } from "../../../apps/zavorth-cockpit/src/plugins/hooks.js";
import { createMockPluginRegistry } from "../../../apps/zavorth-cockpit/src/plugins/hooks.test-helpers.js";
import type { PluginHookPromptBuildObservation } from "../../../apps/zavorth-cockpit/src/plugins/hooks.js";
import type { PluginHookAgentContext } from "../../../apps/zavorth-cockpit/src/plugins/types.js";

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

const hookContext: PluginHookAgentContext = {
  runId: "run",
  agentId: "agent",
  sessionKey: "session",
  sessionId: "session-id",
  workspaceDir: "C:\\workspace",
  messageProvider: "test",
};

describe("system prompt contribution provenance", () => {
  it("observes individual hook results at the real runner boundary", async () => {
    const registry = createMockPluginRegistry([
      {
        hookName: "before_prompt_build",
        pluginId: "alpha-plugin",
        registrationId: "alpha-registration",
        priority: 20,
        handler: async () => ({ systemPrompt: "winner" }),
      },
      {
        hookName: "before_prompt_build",
        pluginId: "beta-plugin",
        registrationId: "beta-registration",
        priority: 10,
        handler: async () => ({ systemPrompt: "loser", prependContext: "ctx" }),
      },
      {
        hookName: "before_prompt_build",
        pluginId: "gamma-plugin",
        registrationId: "gamma-registration",
        handler: async () => ({}),
      },
    ]);
    const observations: PluginHookPromptBuildObservation[] = [];
    const runner = createHookRunner(registry);

    const result = await runner.runBeforePromptBuild(
      { prompt: "hello", messages: [] },
      hookContext,
      (observation) => observations.push(observation),
    );

    expect(result).toMatchObject({ systemPrompt: "winner", prependContext: "ctx" });
    expect(observations).toHaveLength(4);
    expect(observations.map((observation) => observation.kind)).toEqual([
      "system-prompt",
      "system-prompt",
      "context",
      "empty",
    ]);
    expect(observations[0]).toMatchObject({
      disposition: "injected",
      chars: "winner".length,
      conflict: { outcome: "winner" },
    });
    expect(observations[1]).toMatchObject({
      disposition: "excluded",
      conflict: {
        outcome: "overridden",
        winnerSourceId: observations[0]?.sourceId,
      },
    });
    expect(observations[2]).toMatchObject({
      disposition: "injected",
      chars: "ctx".length,
    });
    expect(observations[3]).toMatchObject({
      disposition: "excluded",
      chars: 0,
    });
    expect(observations.map((observation) => observation.sourceId).join("\n")).not.toMatch(
      /alpha|beta|gamma|workspace/iu,
    );
    for (const observation of observations) {
      expect(observation.sourceId).toMatch(/^hook\.[a-f0-9]{32}\.(?:system-prompt|context|empty)$/u);
    }
  });

  it("keeps the first defined hook system prompt as the precedence winner", async () => {
    const registry = createMockPluginRegistry([
      {
        hookName: "before_prompt_build",
        pluginId: "alpha-plugin",
        registrationId: "alpha-registration",
        priority: 20,
        handler: async () => ({ systemPrompt: "" }),
      },
      {
        hookName: "before_prompt_build",
        pluginId: "beta-plugin",
        registrationId: "beta-registration",
        priority: 10,
        handler: async () => ({ systemPrompt: "later" }),
      },
    ]);
    const observations: PluginHookPromptBuildObservation[] = [];
    const runner = createHookRunner(registry);

    const result = await runner.runBeforePromptBuild(
      { prompt: "hello", messages: [] },
      hookContext,
      (observation) => observations.push(observation),
    );

    // The real merge keeps the first defined value, so the later hook never wins.
    expect(result?.systemPrompt).toBe("");
    expect(observations[0]).toMatchObject({
      kind: "system-prompt",
      disposition: "excluded",
      chars: 0,
      conflict: { outcome: "winner" },
    });
    expect(observations[1]).toMatchObject({
      kind: "system-prompt",
      disposition: "excluded",
      conflict: {
        outcome: "overridden",
        winnerSourceId: observations[0]?.sourceId,
      },
    });
  });

  it("records hook facts without retaining prompt text", () => {
    const report = createReport();
    const observation: PluginHookPromptBuildObservation = {
      sourceId: `hook.${"a".repeat(32)}.system-prompt`,
      kind: "system-prompt",
      disposition: "injected",
      chars: 6,
      cacheRegion: "mixed",
      generatedAt: 1_100,
      conflict: {
        key: "hook.system-prompt",
        outcome: "winner",
        winnerSourceId: `hook.${"a".repeat(32)}.system-prompt`,
      },
    };

    recordHookPromptBuildProvenance(report, [observation]);

    expect(report.composition?.entries).toEqual([
      expect.objectContaining({
        sequence: 2,
        sourceId: observation.sourceId,
        layer: "hook",
        stage: "prompt-build",
        disposition: "injected",
        chars: 6,
        conflict: expect.objectContaining({ outcome: "winner" }),
      }),
    ]);
    expect(JSON.stringify(report.composition)).not.toContain("SECRETPLAIN");
  });
});
