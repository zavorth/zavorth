import { extractJsonObject, sanitizeLlmNameList } from "./cliDiscoveryNames";
import { redactPathLikeText } from "./cliDiscoveryRedaction";
import type { LlmCompletionPort } from "./cliDiscoveryLlmPort";
import { logger } from "../../utils/logger";

/**
 * LLM-A (expander): turns free operator language into machine-searchable
 * name attempts. Output is untrusted by contract — every name passes the
 * same deterministic normalizer as human input before touching any search.
 */

export type LlmExpansion = {
  usedLlm: boolean;
  variants: string[];
  categoryHints: string[];
  clarifyQuestion: string | null;
};

const EXPANDER_SYSTEM = [
  "You translate what an operator said into command-line tool name attempts.",
  "Respond with JSON ONLY, no prose, matching this schema:",
  '{"variants":["kebab-case-name"],"categoryHints":["short-tag"],"clarifyQuestion":null}',
  "Rules: variants are lowercase kebab-case executable names (max 8), most likely first.",
  "Include morphological variants (suffixes like -cli) and vendor-known aliases.",
  "categoryHints are single lowercase tags like code, search, media, git.",
  "clarifyQuestion is a short question when the request is ambiguous, else null.",
  "Never invent file paths, commands to run, or shell snippets.",
].join(" ");

export async function expandWithLlm(
  utterance: string,
  port: LlmCompletionPort | null,
  options: { timeoutMs?: number; maxTokens?: number } = {},
): Promise<LlmExpansion> {
  const fallback: LlmExpansion = { usedLlm: false, variants: [], categoryHints: [], clarifyQuestion: null };
  if (!port) return fallback;
  const cleanUtterance = redactPathLikeText(utterance).slice(0, 500);
  if (!cleanUtterance.trim()) return fallback;
  try {
    const raw = await port.completeText({
      system: EXPANDER_SYSTEM,
      user: `Operator said: "${cleanUtterance}"`,
      maxTokens: options.maxTokens ?? 256,
      temperature: 0.1,
      timeoutMs: options.timeoutMs ?? 20000,
    });
    if (!raw) return fallback;
    const parsed = extractJsonObject(raw);
    if (!parsed) return fallback;
    const variants = sanitizeLlmNameList(parsed.variants, 8);
    if (variants.length === 0) return fallback;
    const categoryHints = Array.isArray(parsed.categoryHints)
      ? parsed.categoryHints
          .filter((hint): hint is string => typeof hint === "string")
          .map((hint) => hint.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 24))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const clarifyQuestion =
      typeof parsed.clarifyQuestion === "string" && parsed.clarifyQuestion.trim()
        ? parsed.clarifyQuestion.trim().slice(0, 200)
        : null;
    return { usedLlm: true, variants, categoryHints, clarifyQuestion };
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery LLM-A] expansion failed, using deterministic only", error);
    return fallback;
  }
}
