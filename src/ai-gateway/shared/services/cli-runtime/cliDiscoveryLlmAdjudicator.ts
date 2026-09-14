import { adjudicateCandidates } from "./cliDiscoveryProposal";
import type { RankedCliCandidate } from "./cliDiscoveryOrchestrator";
import { extractJsonObject, sanitizeLlmNameList } from "./cliDiscoveryNames";
import { redactCandidatesForLlm, redactPathLikeText } from "./cliDiscoveryRedaction";
import type { LlmCompletionPort } from "./cliDiscoveryLlmPort";
import { logger } from "../../utils/logger";

/**
 * LLM-F (adjudicator): reads the redacted evidence table and judges it.
 * Grounded by construction — the model only sees candidate indexes, names,
 * scores and source kinds (never paths), and every claim it makes must cite
 * a real evidence index or it is discarded. Any failure degrades to the
 * deterministic adjudicator without the caller noticing a difference.
 */

export type LlmAdjudication = {
  usedLlm: boolean;
  verdict: "single-clear" | "ambiguous" | "unverified" | "none" | "requery" | "clarify";
  recommendedIndex: number | null;
  reasons: Array<{ evidenceIndex: number; note: string }>;
  requeryVariants: string[];
  clarifyQuestion: string | null;
  diagnosis: string | null;
};

const ADJUDICATOR_SYSTEM = [
  "You judge command-line tool discovery evidence. Respond with JSON ONLY:",
  '{"verdict":"single-clear|ambiguous|unverified|none|requery|clarify","recommendedIndex":0|null,"reasons":[{"evidenceIndex":0,"note":"short"}],"requeryVariants":[],"clarifyQuestion":null,"diagnosis":null}',
  "Rules: recommendedIndex must be an index from the table or null.",
  "Every reason MUST cite a real evidenceIndex from the table; uncited claims are discarded.",
  "Use requery only when new name attempts could plausibly succeed; list them in requeryVariants (kebab-case, max 5).",
  "Use clarify only when the request itself is ambiguous; ask one short question.",
  "Use diagnosis only when nothing was found, explaining the most likely cause in one sentence.",
  "Never invent paths, versions, commands, or tool names outside the table except inside requeryVariants.",
].join(" ");

function validIndex(value: unknown, count: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count ? value : null;
}

export async function adjudicateWithLlm(
  utterance: string,
  candidates: RankedCliCandidate[],
  runnableByPath: Map<string, boolean | null>,
  port: LlmCompletionPort | null,
  options: { timeoutMs?: number; maxTokens?: number } = {},
): Promise<LlmAdjudication> {
  const fallback = (): LlmAdjudication => {
    const decided = adjudicateCandidates(candidates, null);
    return {
      usedLlm: false,
      verdict: decided.verdict,
      recommendedIndex: decided.recommendedIndex,
      reasons: [],
      requeryVariants: [],
      clarifyQuestion: null,
      diagnosis: null,
    };
  };
  if (!port) return fallback();
  const table = redactCandidatesForLlm(candidates, runnableByPath);
  const emptyTable = table.length === 0;
  try {
    const raw = await port.completeText({
      system: ADJUDICATOR_SYSTEM,
      user: `Operator request: "${redactPathLikeText(utterance).slice(0, 300)}"\nEvidence table:\n${JSON.stringify(table)}`,
      maxTokens: options.maxTokens ?? 512,
      temperature: 0.1,
      timeoutMs: options.timeoutMs ?? 20000,
    });
    if (!raw) return fallback();
    const parsed = extractJsonObject(raw);
    if (!parsed) return fallback();

    const allowed = ["single-clear", "ambiguous", "unverified", "none", "requery", "clarify"] as const;
    const verdict = allowed.includes(parsed.verdict as (typeof allowed)[number])
      ? (parsed.verdict as LlmAdjudication["verdict"])
      : null;
    if (!verdict) return fallback();
    // An empty table can only yield requery, clarify or none — there is
    // nothing to point at, so any other verdict is discarded as ungrounded.
    if (emptyTable && verdict !== "requery" && verdict !== "clarify" && verdict !== "none") {
      return { ...fallback(), diagnosis: null };
    }

    const recommendedIndex = validIndex(parsed.recommendedIndex, table.length);
    if ((verdict === "single-clear" || verdict === "unverified") && recommendedIndex === null) {
      return fallback();
    }

    const reasons: LlmAdjudication["reasons"] = [];
    if (Array.isArray(parsed.reasons)) {
      for (const reason of parsed.reasons) {
        if (!reason || typeof reason !== "object") continue;
        const entry = reason as Record<string, unknown>;
        const evidenceIndex = validIndex(entry.evidenceIndex, table.length);
        const note = typeof entry.note === "string" ? entry.note.trim().slice(0, 160) : "";
        if (evidenceIndex === null || !note) continue;
        reasons.push({ evidenceIndex, note });
      }
    }

    const requeryVariants = verdict === "requery" ? sanitizeLlmNameList(parsed.requeryVariants, 5) : [];
    const clarifyQuestion =
      verdict === "clarify" && typeof parsed.clarifyQuestion === "string" && parsed.clarifyQuestion.trim()
        ? parsed.clarifyQuestion.trim().slice(0, 200)
        : null;
    const diagnosis =
      (verdict === "none" || verdict === "requery") && typeof parsed.diagnosis === "string" && parsed.diagnosis.trim()
        ? parsed.diagnosis.trim().slice(0, 240)
        : null;

    return { usedLlm: true, verdict, recommendedIndex, reasons, requeryVariants, clarifyQuestion, diagnosis };
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery LLM-F] adjudication failed, using deterministic", error);
    return fallback();
  }
}
