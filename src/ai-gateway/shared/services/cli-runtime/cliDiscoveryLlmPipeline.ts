import os from "os";
import { checkRunnable } from "./cliRuntimeDiscovery";
import { getLookupEnv } from "./cliRuntimeTools";
import {
  ensureBuiltinSources,
  mergeEvidences,
  runDiscoverySources,
  searchCliToolCandidates,
  type RankedCliCandidate,
} from "./cliDiscoveryOrchestrator";
import { expandNameVariants, listDiscoverySources, type DiscoveryEvidence } from "./cliDiscoverySources";
import { normalizeDynamicToolId } from "./cliDiscoveryNames";
import { adjudicateWithLlm } from "./cliDiscoveryLlmAdjudicator";
import { expandWithLlm } from "./cliDiscoveryLlmExpander";
import {
  searchWithFederation,
  type FederatedDiscoveryTransport,
  type FederatedSearchOutcome,
} from "./cliDiscoveryFederation";import type { LlmCompletionPort } from "./cliDiscoveryLlmPort";
import { logger } from "../../utils/logger";

/**
 * LLM-assisted discovery pipeline. Deterministic at its core — every LLM
 * phase degrades to the P1–P3 behavior on any failure, timeout or absence:
 *
 *   expand (LLM-A + deterministic union) → collect (multi-source) →
 *   probe best → adjudicate (LLM-F grounded, fallback deterministic) →
 *   re-query (max N rounds) → enriched result.
 */

export type LlmPipelineAdjudication = {
  verdict: "single-clear" | "ambiguous" | "unverified" | "none" | "requery" | "clarify";
  recommendedIndex: number | null;
  usedLlm: boolean;
  reasons: Array<{ evidenceIndex: number; note: string }>;
  clarifyQuestion: string | null;
  diagnosis: string | null;
};

export type LlmPipelineResult = {
  toolId: string;
  utterance: string;
  variants: string[];
  candidates: RankedCliCandidate[];
  sourcesQueried: string[];
  bestRunnable: boolean | null;
  bestVersion: string | null;
  adjudication: LlmPipelineAdjudication;
  /** Federated mesh results, if a transport was provided. Remote entries carry no executable paths by type design. */
  federated: FederatedSearchOutcome | null;
  llm: { expanderUsed: boolean; adjudicatorUsed: boolean; requeries: number };
};

export type LlmPipelineOptions = {
  port: LlmCompletionPort | null;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  timeoutMs?: number;
  budgetMs?: number;
  maxRequeries?: number;
  /** Per-LLM-call timeout (large reasoning models need headroom). */
  llmTimeoutMs?: number;
  /** Per-LLM-call output budget (reasoning models burn tokens thinking). */
  llmMaxTokens?: number;
  /** Federated fan-out runs concurrently with the local search. */
  federation?: { transport: FederatedDiscoveryTransport | null; budgetMs?: number } | null;
};

const MAX_VARIANT_SEARCHES_PER_ROUND = 8;

function unionVariants(primary: string[], extra: string[], cap = 12): string[] {
  const merged: string[] = [...primary];
  for (const variant of extra) {
    if (!merged.includes(variant)) merged.push(variant);
    if (merged.length >= cap) break;
  }
  return merged;
}

export async function searchWithLlm(
  utterance: string,
  options: LlmPipelineOptions,
): Promise<LlmPipelineResult> {
  const startedAt = Date.now();
  const budgetMs = Math.max(5000, options.budgetMs ?? 45000);
  const deadlineAt = startedAt + budgetMs;
  const maxRequeries = Math.max(0, Math.min(3, options.maxRequeries ?? 2));
  ensureBuiltinSources();

  const toolId = normalizeDynamicToolId(utterance);
  const deterministicVariants = toolId ? expandNameVariants(toolId) : [];
  const llmTimeoutMs = options.llmTimeoutMs ?? 20000;
  const llmMaxTokens = options.llmMaxTokens ?? 512;

  let expanderUsed = false;
  let llmVariants: string[] = [];
  if (options.port) {
    try {
      const expansion = await expandWithLlm(utterance, options.port, { timeoutMs: llmTimeoutMs, maxTokens: llmMaxTokens });
      expanderUsed = expansion.usedLlm;
      llmVariants = expansion.variants;
    } catch (error: unknown) {
      logger.warn("[Zavorth Discovery LLM pipeline] expansion failed", error);
    }
  }
  const variants = unionVariants(deterministicVariants, llmVariants);

  // Federated fan-out starts here and runs concurrently with every local
  // phase below; it is awaited once, at merge time.
  const federatedPromise = options.federation?.transport
    ? searchWithFederation(utterance, variants, options.federation.transport, {
      budgetMs: options.federation.budgetMs ?? Math.max(2000, deadlineAt - Date.now()),
      timeoutMs: options.timeoutMs,
    }).catch((error: unknown) => {
      logger.warn("[Zavorth Discovery LLM pipeline] federated search failed", error);
      return null;
    })
    : Promise.resolve(null);

  const reliabilities = new Map(listDiscoverySources().map((source) => [source.id, source.reliability]));
  const allCandidates: RankedCliCandidate[] = [];
  const sourcesQueried = new Set<string>();
  const searched = new Set<string>();

  function absorbEvidences(evidences: DiscoveryEvidence[]): void {
    const merged = mergeEvidences(evidences, reliabilities);
    for (const candidate of merged) {
      if (!allCandidates.some((existing) => existing.candidatePath === candidate.candidatePath)) {
        allCandidates.push(candidate);
      }
    }
    allCandidates.sort((a, b) => b.score - a.score);
  }

  function baseContextFor(names: string[]) {
    return {
      toolId: toolId || names[0] || "",
      variants: names,
      env: (options.env ?? getLookupEnv()) as Record<string, string | undefined>,
      homeDir: options.homeDir || os.homedir(),
      timeoutMs: options.timeoutMs ?? 15000,
    };
  }

  async function searchVariants(names: string[], includeSlowTier: boolean): Promise<void> {
    // Up to MAX_VARIANT_SEARCHES_PER_ROUND names per round: LLM-suggested
    // names first (they carry intent), deterministic fill after. The slow
    // prefetch below runs once for the whole slice, so extra names cost
    // only fast-tier lookups.
    const pending = names.slice(0, MAX_VARIANT_SEARCHES_PER_ROUND).filter((name) => !searched.has(name));
    if (pending.length === 0 || Date.now() >= deadlineAt) return;
    // Slow sources list whole ecosystems per call (npm ls, registry dumps):
    // one union prefetch per round instead of one full pass per variant.
    if (includeSlowTier) {
      try {
        const slowSources = listDiscoverySources().filter((source) => source.tier === "slow");
        const slowRun = await runDiscoverySources(slowSources, baseContextFor(pending), deadlineAt);
        for (const source of slowRun.queried) sourcesQueried.add(source);
        absorbEvidences(slowRun.evidence);
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.stack || error.message : String(error);
        logger.warn(`[Zavorth Discovery LLM pipeline] slow prefetch failed: ${String(detail).slice(0, 300)}`);
      }
    }
    const fastSources = listDiscoverySources().filter((source) => source.tier !== "slow");
    for (const name of pending) {
      if (searched.has(name) || Date.now() >= deadlineAt) return;
      searched.add(name);
      try {
        const found = await searchCliToolCandidates(name, {
          env: options.env,
          homeDir: options.homeDir,
          timeoutMs: options.timeoutMs,
          budgetMs: Math.max(2000, deadlineAt - Date.now()),
          sources: fastSources,
        });
        for (const source of found.sourcesQueried) sourcesQueried.add(source);
        absorbEvidences(found.candidates.flatMap((candidate) => candidate.evidences));
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.stack || error.message : String(error);
        logger.warn(`[Zavorth Discovery LLM pipeline] variant search failed: ${String(detail).slice(0, 600)}`);
      }
    }
  }

  // Search order matters under the per-round cap: the literal input first,
  // then LLM-proposed names (semantic guesses beat morphological ones for
  // free-text utterances), then the remaining deterministic variants.
  const ordered: string[] = [];
  if (toolId) ordered.push(toolId);
  for (const variant of llmVariants) {
    if (!ordered.includes(variant)) ordered.push(variant);
  }
  for (const variant of variants) {
    if (!ordered.includes(variant)) ordered.push(variant);
  }
  await searchVariants(ordered.length > 0 ? ordered : [], true);

  const env = (options.env ?? getLookupEnv()) as Record<string, string | undefined>;
  let requeries = 0;
  let adjudication: LlmPipelineAdjudication = {
    verdict: "none",
    recommendedIndex: null,
    usedLlm: false,
    reasons: [],
    clarifyQuestion: null,
    diagnosis: null,
  };

  for (;;) {
    const best = allCandidates[0] || null;
    let bestRunnable: boolean | null = null;
    if (best) {
      try {
        const probe = await checkRunnable(best.candidatePath, env, options.timeoutMs ?? 15000);
        bestRunnable = probe.runnable;
      } catch (error: unknown) {
        logger.warn("[Zavorth Discovery LLM pipeline] best probe failed", error);
      }
    }
    const runnableByPath = new Map<string, boolean | null>();
    if (best) runnableByPath.set(best.candidatePath, bestRunnable);

    const judged = await adjudicateWithLlm(utterance, allCandidates, runnableByPath, options.port, {
      timeoutMs: llmTimeoutMs,
      maxTokens: llmMaxTokens,
    });
    adjudication = { ...judged, usedLlm: judged.usedLlm };

    const wantsRequery =
      judged.verdict === "requery" && judged.requeryVariants.length > 0 && requeries < maxRequeries;
    if (!wantsRequery || Date.now() >= deadlineAt) break;
    const fresh = judged.requeryVariants.filter((variant) => !searched.has(variant));
    if (fresh.length === 0) break;
    requeries += 1;
    for (const variant of fresh) {
      if (!variants.includes(variant)) variants.push(variant);
    }
    await searchVariants(fresh, true);
  }

  const finalBest = allCandidates[0] || null;
  let bestRunnable: boolean | null = null;
  let bestVersion: string | null = null;
  if (finalBest) {
    try {
      const probe = await checkRunnable(finalBest.candidatePath, env, options.timeoutMs ?? 15000);
      bestRunnable = probe.runnable;
      bestVersion = probe.version ?? null;
    } catch (error: unknown) {
      logger.warn("[Zavorth Discovery LLM pipeline] final probe failed", error);
    }
  }

  // Federated fan-out was running concurrently the whole time; collect it
  // now. Remote entries stay in their own list by type design.
  const federated = await federatedPromise;

  return {
    toolId,
    utterance: String(utterance || "").slice(0, 500),
    variants,
    candidates: allCandidates,
    sourcesQueried: [...sourcesQueried],
    bestRunnable,
    bestVersion,
    adjudication,
    federated,
    llm: {
      expanderUsed,
      adjudicatorUsed: adjudication.usedLlm,
      requeries,
    },
  };
}
