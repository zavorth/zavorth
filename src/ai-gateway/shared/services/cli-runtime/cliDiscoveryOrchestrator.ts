import fs from "fs";
import os from "os";
import {
  classifyEvidenceMatch,
  expandNameVariants,
  listDiscoverySources,
  pathDiscoverySource,
  registerDiscoverySource,
  type DiscoveryEvidence,
  type DiscoverySource,
  type DiscoverySourceContext,
} from "./cliDiscoverySources";
import { packageManagerSources } from "./cliDiscoveryPackageSources";
import { osSource } from "./cliDiscoveryOsSource";
import { getLookupEnv } from "./cliRuntimeTools";
import { resolveCanonicalToolId } from "./cliToolsRegistry";
import { logger } from "../../utils/logger";

export { listDiscoverySources } from "./cliDiscoverySources";

/**
 * Parallel evidence orchestrator: fast sources first (early-exit on an exact
 * hit), slow sources concurrently under a shared deadline. Results merge by
 * resolved binary identity so one tool seen by three sources is one candidate
 * with three evidences. No source is trusted blindly and none can hang the run.
 */

export type RankedCliCandidate = {
  candidatePath: string;
  realpath: string | null;
  observedName: string;
  score: number;
  evidences: DiscoveryEvidence[];
};

export type CandidateSearchResult = {
  toolId: string;
  /** The input after learned-alias resolution (may differ from the requested id). */
  resolvedToolId: string;
  resolvedViaAlias: boolean;
  variants: string[];
  candidates: RankedCliCandidate[];
  sourcesQueried: string[];
  earlyExit: boolean;
  elapsedMs: number;
};

const MATCH_BASE_SCORE: Record<DiscoveryEvidence["matchKind"], number> = {
  exact: 0.9,
  variant: 0.8,
  alias: 0.7,
};

let builtinsRegistered = false;

export function ensureBuiltinSources(): void {
  if (builtinsRegistered) return;
  builtinsRegistered = true;
  registerDiscoverySource({ id: "path", reliability: 0.9, tier: "fast", discover: pathDiscoverySource });
  for (const source of packageManagerSources) {
    registerDiscoverySource({ ...source });
  }
  registerDiscoverySource({ ...osSource });
}

function resolveRealpathQuiet(target: string): string | null {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function scoreEvidence(evidence: DiscoveryEvidence, reliability: number): number {
  // Match kind dominates: an exact name hit always outranks any variant hit,
  // regardless of source. Source reliability only orders within the same kind.
  return (MATCH_BASE_SCORE[evidence.matchKind] ?? 0.5) + reliability * 0.09;
}

function withDeadline<T>(work: Promise<T>, ms: number, sourceId: string): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      logger.warn(`[Zavorth Discovery] source timed out: ${sourceId}`);
      resolve(null);
    }, Math.max(500, ms));
    timer.unref?.();
  });
  return Promise.race([work, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function runDiscoverySources(
  sources: DiscoverySource[],
  context: DiscoverySourceContext,
  deadlineAt: number,
): Promise<{ evidence: DiscoveryEvidence[]; queried: string[] }> {
  return runTier(sources, context, deadlineAt);
}

async function runTier(
  sources: DiscoverySource[],
  context: DiscoverySourceContext,
  deadlineAt: number,
): Promise<{ evidence: DiscoveryEvidence[]; queried: string[] }> {
  const remaining = Math.max(500, deadlineAt - Date.now());
  const tierContext = { ...context, timeoutMs: Math.min(context.timeoutMs, remaining) };
  const settled = await Promise.allSettled(
    sources.map((source) =>
      withDeadline(
        source.discover(tierContext).catch((error: unknown) => {
          logger.warn(`[Zavorth Discovery] source failed: ${source.id}`, error);
          return [] as DiscoveryEvidence[];
        }),
        remaining,
        source.id,
      ),
    ),
  );
  const evidence: DiscoveryEvidence[] = [];
  const queried: string[] = [];
  settled.forEach((outcome, index) => {
    queried.push(sources[index].id);
    if (outcome.status === "fulfilled" && outcome.value) {
      evidence.push(...outcome.value);
    }
  });
  return { evidence, queried };
}

export function mergeEvidences(
  evidences: DiscoveryEvidence[],
  reliabilities: Map<string, number>,
): RankedCliCandidate[] {
  const byIdentity = new Map<string, RankedCliCandidate>();
  for (const evidence of evidences) {
    if (!evidence || typeof evidence.candidatePath !== "string" || !evidence.candidatePath) {
      logger.warn(`[Zavorth Discovery] dropping malformed evidence: ${JSON.stringify(evidence).slice(0, 200)}`);
      continue;
    }
    const realpath = resolveRealpathQuiet(evidence.candidatePath);
    const identity = realpath || evidence.candidatePath.trim().toLowerCase();
    const score = scoreEvidence(evidence, reliabilities.get(evidence.sourceId) ?? 0.5);
    const existing = byIdentity.get(identity);
    if (!existing) {
      byIdentity.set(identity, {
        candidatePath: evidence.candidatePath,
        realpath,
        observedName: evidence.observedName,
        score,
        evidences: [evidence],
      });
      continue;
    }
    existing.evidences.push(evidence);
    if (score > existing.score) {
      existing.score = score;
      existing.candidatePath = evidence.candidatePath;
      existing.observedName = evidence.observedName;
    }
  }
  return [...byIdentity.values()].sort((a, b) => b.score - a.score);
}

export type CandidateSearchOptions = {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  timeoutMs?: number;
  budgetMs?: number;
  sources?: DiscoverySource[];
};

export async function searchCliToolCandidates(
  toolId: string,
  options: CandidateSearchOptions = {},
): Promise<CandidateSearchResult> {
  const startedAt = Date.now();
  ensureBuiltinSources();
  // Learned aliases resolve first: a name the operator confirmed before
  // searches its canonical tool, keeping the original as a variant.
  const canonical = resolveCanonicalToolId(toolId);
  const effectiveId = canonical || toolId;
  const variants = expandNameVariants(effectiveId);
  if (canonical && canonical !== toolId && !variants.includes(toolId)) {
    variants.splice(1, 0, toolId);
  }
  const budgetMs = options.budgetMs ?? 25000;
  const deadlineAt = startedAt + Math.max(2000, budgetMs);
  const context: DiscoverySourceContext = {
    toolId: effectiveId,
    variants,
    env: (options.env ?? getLookupEnv()) as Record<string, string | undefined>,
    homeDir: options.homeDir || os.homedir(),
    timeoutMs: options.timeoutMs ?? 15000,
  };

  const pool = options.sources ?? listDiscoverySources();
  const reliabilities = new Map(pool.map((source) => [source.id, source.reliability]));
  const fast = pool.filter((source) => source.tier !== "slow");
  const slow = pool.filter((source) => source.tier === "slow");

  const collected: DiscoveryEvidence[] = [];
  const queried: string[] = [];
  let earlyExit = false;

  const fastRun = await runTier(fast, context, deadlineAt);
  collected.push(...fastRun.evidence);
  queried.push(...fastRun.queried);

  const exactHit = fastRun.evidence.some((evidence) => evidence.matchKind === "exact");
  if (!exactHit && slow.length > 0 && Date.now() < deadlineAt) {
    const slowRun = await runTier(slow, context, deadlineAt);
    collected.push(...slowRun.evidence);
    queried.push(...slowRun.queried);
  } else if (exactHit) {
    earlyExit = true;
  }

  return {
    toolId,
    resolvedToolId: effectiveId,
    resolvedViaAlias: Boolean(canonical && canonical !== toolId),
    variants,
    candidates: mergeEvidences(collected, reliabilities),
    sourcesQueried: [...new Set(queried)],
    earlyExit,
    elapsedMs: Date.now() - startedAt,
  };
}

export function bestCandidateFor(
  result: CandidateSearchResult,
): RankedCliCandidate | null {
  return result.candidates[0] || null;
}

export { classifyEvidenceMatch };
