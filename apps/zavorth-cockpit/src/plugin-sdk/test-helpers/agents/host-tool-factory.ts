import { onTestFinished, vi } from "vitest";
import type {
  createZavorthCodingToolsInternal,
  createZavorthCodingToolsInternalAsync,
} from "../../../agents/agent-tools.js";

type ToolsFactory = typeof createZavorthCodingToolsInternal;
let createTools: typeof createZavorthCodingToolsInternalAsync | undefined;
const factories = new Map<string, ToolsFactory>();

/** Substitutes construction while preserving the real host's private authority and bindings. */
export async function setHostToolFactoryForTest(
  params: { runId: string },
  factory: ToolsFactory,
): Promise<void> {
  const agentTools = await import("../../../agents/agent-tools.js");
  const actual = (createTools ??= agentTools.createZavorthCodingToolsInternalAsync);
  factories.set(params.runId, factory);
  const spy = vi
    .spyOn(agentTools, "createZavorthCodingToolsInternalAsync")
    .mockImplementation(async (...args) => {
      const runFactory = args[0]?.runId ? factories.get(args[0].runId) : undefined;
      return runFactory ? runFactory(args[0], args[1], args[2], args[3]) : await actual(...args);
    });
  onTestFinished(() => {
    factories.clear();
    spy.mockRestore();
  });
}
