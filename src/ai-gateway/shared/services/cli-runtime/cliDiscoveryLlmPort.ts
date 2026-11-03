import type { AgentLLMRuntime } from "../../../../domain/execution/infrastructure/agent/AgentLLMRuntime.js";
import type { ChatMessage } from "../../../../domain/providers/infrastructure/adapters/LLMAdapterContract.js";
import { logger } from "../../utils/logger";

/**
 * Narrow LLM port for discovery: plain text in, plain text out. Discovery
 * code depends only on this interface — never on AgentLLMRuntime directly —
 * so tests stub it trivially and production wires the central runtime.
 */

export type LlmCompletionRequest = {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  model?: string;
};

export interface LlmCompletionPort {
  readonly id: string;
  /** True when the backing model runs on this machine (no data leaves it). */
  readonly isLocal: boolean;
  completeText(request: LlmCompletionRequest): Promise<string | null>;
}

const DEFAULT_LLM_TIMEOUT_MS = 20000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("llm-timeout")), Math.max(1000, ms));
    timer.unref?.();
  });
  return Promise.race([work, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function isLocalLlmModel(model: string): boolean {
  const normalized = String(model || "").toLowerCase();
  return (
    normalized.includes("ollama") ||
    normalized.includes("localhost") ||
    normalized.includes("127.0.0.1") ||
    normalized.includes("llama.cpp") ||
    normalized.includes("llamacpp") ||
    String(process.env.ZAVORTH_DISCOVERY_LLM_LOCAL || "").trim() === "1"
  );
}

export function resolveDiscoveryLlmModel(explicit?: string): string | null {
  const model = String(explicit || process.env.ZAVORTH_DISCOVERY_LLM_MODEL || "").trim();
  return model || null;
}

export class AgentRuntimeLlmPort implements LlmCompletionPort {
  readonly id = "agent-runtime";
  readonly isLocal: boolean;

  constructor(
    private readonly runtime: AgentLLMRuntime,
    private readonly defaultModel: string | null,
  ) {
    this.isLocal = isLocalLlmModel(defaultModel || "");
  }

  async completeText(request: LlmCompletionRequest): Promise<string | null> {
    const model = resolveDiscoveryLlmModel(request.model) || this.defaultModel;
    if (!model) return null;
    const messages: ChatMessage[] = [
      { role: "system", content: request.system },
      { role: "user", content: request.user },
    ];
    try {
      const result = await withTimeout(
        this.runtime.complete(messages, {
          model,
          temperature: request.temperature ?? 0.1,
          maxTokens: request.maxTokens ?? 512,
        }),
        request.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
      );
      const content = String(result?.content || "").trim();
      return content || null;
    } catch (error: unknown) {
      logger.warn("[Zavorth Discovery LLM] completion failed, degrading to deterministic", error);
      return null;
    }
  }
}

/**
 * Builds the production port only when the operator explicitly enables it
 * (ZAVORTH_DISCOVERY_LLM=1) and names a model. Anything else returns null and
 * the pipeline stays fully deterministic. The heavy runtime module loads
 * lazily so discovery never pays its cost when LLM is off.
 */
export function createDefaultDiscoveryLlmPort(): LlmCompletionPort | null {
  if (String(process.env.ZAVORTH_DISCOVERY_LLM || "").trim() !== "1") return null;
  const model = resolveDiscoveryLlmModel();
  if (!model) return null;
  try {
    // Static require: keeps cli-runtime free of a hard link to the agent
    // runtime graph; resolution happens only on this explicit path.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { AgentLLMRuntime: Runtime } = require("../../../../domain/execution/infrastructure/agent/AgentLLMRuntime.js") as typeof import("../../../../domain/execution/infrastructure/agent/AgentLLMRuntime.js");
    return new AgentRuntimeLlmPort(new Runtime(), model);
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery LLM] runtime unavailable, degrading to deterministic", error);
    return null;
  }
}
