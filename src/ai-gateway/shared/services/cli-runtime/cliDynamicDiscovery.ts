import fs from "fs";
import os from "os";
import path from "path";
import { getCliToolDefinition, recordLearnedAlias, resetCliToolsRegistryCache, saveExternalCliToolDefinition } from "./cliToolsRegistry";
import type { ToolProvenance } from "./cliToolsRegistry";
import { checkRunnable } from "./cliRuntimeDiscovery";
import { getLookupEnv } from "./cliRuntimeTools";
import { collectPassiveCliEvidence, type PassiveCliEvidence } from "./cliProbeEvidence";
import { readIntegrityPin, recordIntegrityPin, verifyIntegrityPin, type IntegrityPin } from "./cliIntegrity";
import { bestCandidateFor, searchCliToolCandidates } from "./cliDiscoveryOrchestrator";
import { searchWithFederation } from "./cliDiscoveryFederation";
import type { FederatedDiscoveryTransport, FederatedSearchOutcome } from "./cliDiscoveryFederation";
import { searchWithLlm } from "./cliDiscoveryLlmPipeline";
import {
  adjudicateCandidates,
  consumeProposalForConfirm,
  createDiscoveryProposal,
  finalizeProposalConsumption,
  type AdjudicationVerdict,
  type DiscoveryProposal,
  type ProposalSelection,
} from "./cliDiscoveryProposal";
import { logger } from "../../utils/logger";
import { normalizeDynamicToolId } from "./cliDiscoveryNames";

/**
 * Zavorth dynamic CLI discovery: the operator names a tool (technical or
 * friendly), the harness searches the machine, confirms the candidate with the
 * operator, and registers it permanently. No rigid list required — the
 * built-in registry holds presets only; any executable can be onboarded.
 */

export type DiscoveredCliTool = {
  toolId: string;
  command: string | null;
  commandPath: string | null;
  version: string | null;
  runnable: boolean;
  reason: string | null;
  configCandidates: string[];
  /** Stage-1 passive evidence: collected without executing anything. */
  evidence: PassiveCliEvidence | null;
  /** Ranked runner-ups from all evidence sources (never auto-selected). */
  alternatives: Array<{ observedName: string; commandPath: string; score: number; source: string }>;
  sourcesQueried: string[];
  /** Present only when issueProposal was requested: the binding contract for confirm. */
  proposal: DiscoverProposalSummary | null;
  /** Present only on the LLM-assisted path: which LLM phases actually ran. */
  llm?: { expanderUsed: boolean; adjudicatorUsed: boolean; requeries: number } | null;
  /** Mesh results when federation was requested. Remote entries carry no executable paths. */
  federated?: FederatedSearchOutcome | null;
};

export type DynamicToolRegistration = {
  toolId: string;
  command: string;
  definition: {
    defaultCommand: string;
    envBinKey: string;
    requiresBinary: boolean;
    healthcheckTimeoutMs: number;
    paths: Record<string, string>;
    configFormat: "json" | "toml";
    guideMergeStrategy: "generic";
  };
  source: "operator-confirmed-dynamic-discovery";
  registeredAt: string;
  /** Hash pin recorded at confirmation time; re-verified on every use. */
  integrity: IntegrityPin | null;
  provenance: ToolProvenance | null;
};

export { normalizeDynamicToolId } from "./cliDiscoveryNames";

export function discoverConfigCandidates(toolId: string, homeDir = os.homedir()): string[] {
  const candidates: string[] = [];
  const configDirs = [
    path.join(homeDir, ".config", toolId),
    path.join(homeDir, `.${toolId}`),
    path.join(homeDir, "AppData", "Roaming", toolId),
    path.join(homeDir, "AppData", "Local", toolId),
    path.join(homeDir, ".config", "zavorth", "tools", toolId),
  ];
  for (const dir of configDirs) {
    try {
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      for (const entry of fs.readdirSync(dir)) {
        if (!/\.(json|toml|ya?ml)$/i.test(entry)) continue;
        candidates.push(path.join(dir, entry).replace(/\\/g, "/"));
        if (candidates.length >= 5) return candidates;
      }
    } catch (error: unknown) {
      logger.warn("[Zavorth Dynamic CLI Discovery] config probe failed", error);
    }
  }
  return candidates;
}

export type DiscoverProposalSummary = {
  proposalId: string;
  verdict: AdjudicationVerdict;
  expiresAt: string;
  recommendedIndex: number | null;
};

export type DiscoverLlmOptions = {
  port: import("./cliDiscoveryLlmPort").LlmCompletionPort | null;
  maxRequeries?: number;
  budgetMs?: number;
  llmTimeoutMs?: number;
  llmMaxTokens?: number;
  federation?: DiscoverFederationOptions | null;
};

export type DiscoverFederationOptions = {
  transport: FederatedDiscoveryTransport | null;
  budgetMs?: number;
};

export async function discoverCliToolByName(
  rawName: string,
  options: {
    timeoutMs?: number;
    homeDir?: string;
    env?: NodeJS.ProcessEnv;
    issueProposal?: boolean;
    llm?: DiscoverLlmOptions | null;
    federation?: DiscoverFederationOptions | null;
  } = {},
): Promise<DiscoveredCliTool> {
  // LLM-assisted path: expansion + grounded adjudication with deterministic
  // fallback at every step. Explicit opt-in only; default stays deterministic.
  if (options.llm?.port) {
    return discoverWithLlm(rawName, options.llm, options);
  }
  const toolId = normalizeDynamicToolId(rawName);
  if (!toolId) {
    return {
      toolId: String(rawName || "").trim().toLowerCase(),
      command: null,
      commandPath: null,
      version: null,
      runnable: false,
      reason: "invalid_name",
      configCandidates: [],
      evidence: null,
      alternatives: [],
      sourcesQueried: [],
      proposal: null,
    };
  }

  const env = (options.env ?? getLookupEnv()) as Record<string, string | undefined>;
  const timeoutMs = options.timeoutMs ?? 15000;

  // Multi-source parallel search with early-exit: the rigid PATH-only lookup
  // is replaced by ranked evidence from every registered source.
  const search = await searchCliToolCandidates(toolId, {
    env: options.env,
    homeDir: options.homeDir,
    timeoutMs,
  });

  // Federated fan-out flies concurrently with the probe below, carrying the
  // computed variants so remote nodes search the same name space.
  const federatedPromise = options.federation?.transport
    ? searchWithFederation(rawName, search.variants, options.federation.transport, {
      budgetMs: options.federation.budgetMs ?? 12000,
      timeoutMs,
    }).catch(() => null)
    : Promise.resolve(null);
  const best = bestCandidateFor(search);
  if (!best) {
    return {
      toolId,
      command: toolId,
      commandPath: null,
      version: null,
      runnable: false,
      reason: "not_found",
      configCandidates: [],
      evidence: null,
      alternatives: [],
      sourcesQueried: search.sourcesQueried,
      proposal: null,
      federated: await federatedPromise,
    };
  }

  const runnableInfo = await checkRunnable(best.candidatePath, env, timeoutMs);

  let proposal: DiscoverProposalSummary | null = null;
  if (options.issueProposal === true) {
    const created = createDiscoveryProposal(
      {
        toolId,
        variants: search.variants,
        candidates: search.candidates,
        sourcesQueried: search.sourcesQueried,
        bestRunnable: runnableInfo.runnable,
      },
    );
    const adjudicated = adjudicateCandidates(search.candidates, runnableInfo.runnable);
    proposal = {
      proposalId: created.proposalId,
      verdict: adjudicated.verdict,
      expiresAt: created.expiresAt,
      recommendedIndex: adjudicated.recommendedIndex,
    };
  }

  return {
    toolId,
    command: toolId,
    commandPath: best.candidatePath,
    version: runnableInfo.version ?? null,
    runnable: runnableInfo.runnable,
    reason: runnableInfo.runnable ? null : runnableInfo.reason,
    configCandidates: discoverConfigCandidates(toolId, options.homeDir || os.homedir()),
    evidence: collectPassiveCliEvidence(best.candidatePath),
    alternatives: search.candidates.slice(1, 6).map((candidate) => ({
      observedName: candidate.observedName,
      commandPath: candidate.candidatePath,
      score: Math.round(candidate.score * 100) / 100,
      source: candidate.evidences[0]?.sourceId || "unknown",
    })),
    sourcesQueried: search.sourcesQueried,
    proposal,
    llm: null,
  };
}

async function discoverWithLlm(
  rawName: string,
  llm: DiscoverLlmOptions,
  options: {
    timeoutMs?: number;
    homeDir?: string;
    env?: NodeJS.ProcessEnv;
    issueProposal?: boolean;
    federation?: DiscoverFederationOptions | null;
  },
): Promise<DiscoveredCliTool> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const piped = await searchWithLlm(rawName, {
    port: llm.port,
    env: options.env,
    homeDir: options.homeDir,
    timeoutMs,
    budgetMs: llm.budgetMs,
    maxRequeries: llm.maxRequeries,
    llmTimeoutMs: llm.llmTimeoutMs,
    llmMaxTokens: llm.llmMaxTokens,
    federation: options.federation?.transport
      ? { transport: options.federation.transport, budgetMs: options.federation.budgetMs }
      : null,
  });

  const best = piped.candidates[0] || null;
  if (!best || !piped.toolId) {
    return {
      toolId: piped.toolId || String(rawName || "").trim().toLowerCase(),
      command: piped.toolId || null,
      commandPath: null,
      version: null,
      runnable: false,
      reason: piped.toolId ? "not_found" : "invalid_name",
      configCandidates: [],
      evidence: null,
      alternatives: [],
      sourcesQueried: piped.sourcesQueried,
      proposal: null,
      llm: { ...piped.llm, adjudicatorUsed: piped.adjudication.usedLlm },
      federated: piped.federated,
    };
  }

  let proposal: DiscoverProposalSummary | null = null;
  if (options.issueProposal === true) {
    const created = createDiscoveryProposal({
      toolId: piped.toolId,
      variants: piped.variants,
      candidates: piped.candidates,
      sourcesQueried: piped.sourcesQueried,
      bestRunnable: piped.bestRunnable,
    });
    const verdict = piped.adjudication.verdict === "requery" || piped.adjudication.verdict === "clarify"
      ? "ambiguous"
      : piped.adjudication.verdict;
    proposal = {
      proposalId: created.proposalId,
      verdict,
      expiresAt: created.expiresAt,
      recommendedIndex: piped.adjudication.recommendedIndex,
    };
  }

  return {
    toolId: piped.toolId,
    command: piped.toolId,
    commandPath: best.candidatePath,
    version: piped.bestVersion,
    runnable: piped.bestRunnable === true,
    reason: piped.bestRunnable === true ? null : "healthcheck_failed",
    configCandidates: discoverConfigCandidates(piped.toolId, options.homeDir || os.homedir()),
    evidence: collectPassiveCliEvidence(best.candidatePath),
    alternatives: piped.candidates.slice(1, 6).map((candidate) => ({
      observedName: candidate.observedName,
      commandPath: candidate.candidatePath,
      score: Math.round(candidate.score * 100) / 100,
      source: candidate.evidences[0]?.sourceId || "unknown",
    })),
    sourcesQueried: piped.sourcesQueried,
    proposal,
    llm: { ...piped.llm, adjudicatorUsed: piped.adjudication.usedLlm },
    federated: piped.federated,
  };
}

export type DynamicConfirmOptions = {
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  proposalId?: string | null;
};

export async function confirmDynamicCliTool(
  rawName: string,
  commandPath: string | null,
  options: DynamicConfirmOptions = {},
): Promise<DynamicConfirmResult> {
  const toolId = normalizeDynamicToolId(rawName);
  if (!toolId) {
    return { ok: false, registration: null, status: null, reason: "invalid_name" };
  }

  let resolvedPath: string | null = commandPath && commandPath.trim() ? commandPath.trim() : null;
  let resolveReason: string | null = null;
  if (!resolvedPath) {
    const search = await searchCliToolCandidates(toolId, { env: options.env, timeoutMs: options.timeoutMs });
    const best = bestCandidateFor(search);
    resolvedPath = best?.candidatePath || null;
    resolveReason = best ? null : "not_found";
  }

  if (!resolvedPath) {
    return { ok: false, registration: null, status: null, reason: resolveReason || "not_found" };
  }

  return finalizeDynamicConfirmation(toolId, resolvedPath, options);
}

export type DynamicConfirmResult = {
  ok: boolean;
  registration: DynamicToolRegistration | null;
  status: DiscoveredCliTool | null;
  reason: string | null;
};

async function finalizeDynamicConfirmation(
  toolId: string,
  resolvedPath: string,
  options: DynamicConfirmOptions,
): Promise<DynamicConfirmResult> {
  const env = (options.env ?? getLookupEnv()) as Record<string, string | undefined>;
  const health = await checkRunnable(resolvedPath, env, options.timeoutMs ?? 15000);

  const existing = getCliToolDefinition(toolId);
  const definition: DynamicToolRegistration["definition"] = {
    defaultCommand: toolId,
    envBinKey: `CLI_${toolId.replace(/-/g, "_").toUpperCase()}_BIN`,
    requiresBinary: true,
    healthcheckTimeoutMs: options.timeoutMs ?? 15000,
    paths: existing?.paths && Object.keys(existing.paths).length > 0 ? { ...existing.paths } : {},
    configFormat: existing?.configFormat === "toml" ? "toml" : "json",
    guideMergeStrategy: "generic",
  };

  const saved = saveExternalCliToolDefinition(toolId, definition, {
    provenance: {
      source: "operator-confirmed-dynamic-discovery",
      confirmedBy: "operator",
      confirmedAt: new Date().toISOString(),
      proposalId: options.proposalId || null,
    },
  });
  if (!saved) {
    return { ok: false, registration: null, status: null, reason: "registry_write_failed" };
  }
  resetCliToolsRegistryCache();

  // Learning: when the confirmed binary answers to a different name than the
  // requested one, bind them so either name resolves next time.
  const observedAlias = normalizeDynamicToolId(
    resolvedPath.split(/[\\/]/).pop()?.replace(/\.(exe|cmd|bat|com|ps1)$/i, "") || "",
  );
  if (observedAlias && observedAlias !== toolId) {
    recordLearnedAlias(observedAlias, toolId);
  }

  // Stage-2 closes the loop: the chosen candidate is pinned by content hash
  // at confirmation time. Any later drift forces mandatory re-verification.
  const integrity = recordIntegrityPin(toolId, resolvedPath);

  return {
    ok: true,
    reason: null,
    registration: {
      toolId,
      command: toolId,
      definition,
      source: "operator-confirmed-dynamic-discovery",
      registeredAt: new Date().toISOString(),
      integrity,
      provenance: {
        source: "operator-confirmed-dynamic-discovery",
        confirmedBy: "operator",
        confirmedAt: new Date().toISOString(),
        proposalId: options.proposalId || null,
      },
    },
    status: {
      toolId,
      command: toolId,
      commandPath: resolvedPath,
      version: health.version ?? null,
      runnable: health.runnable,
      reason: health.reason,
      configCandidates: discoverConfigCandidates(toolId),
      evidence: collectPassiveCliEvidence(resolvedPath),
      alternatives: [],
      sourcesQueried: [],
      proposal: null,
    },
  };
}

/**
 * Re-verifies a previously confirmed tool: pin integrity plus a fresh cached
 * probe. Returns `changed` when the binary drifted since confirmation.
 */
export async function verifyConfirmedCliTool(
  rawName: string,
  options: { timeoutMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<{
  ok: boolean;
  toolId: string;
  integrity: { status: string; expected: string | null; actual: string | null };
  probe: { runnable: boolean; version: string | null; reason: string | null };
  evidence: PassiveCliEvidence | null;
}> {
  const toolId = normalizeDynamicToolId(rawName);
  const env = (options.env ?? getLookupEnv()) as Record<string, string | undefined>;
  const definition = toolId ? getCliToolDefinition(toolId) : null;
  const pin = toolId ? readIntegrityPin(toolId) : null;
  if (!toolId || (!definition?.defaultCommand && !pin)) {
    return {
      ok: false,
      toolId: toolId || String(rawName || "").trim().toLowerCase(),
      integrity: { status: "missing-pin", expected: null, actual: null },
      probe: { runnable: false, version: null, reason: "not_registered" },
      evidence: null,
    };
  }

  // Pin-centric: the pinned path is the locator (no multi-source search).
  // Verification stays fast and deterministic: one hash read plus one
  // cached probe of the exact bytes that were confirmed.
  const pinnedPath = pin?.commandPath || null;
  const integrity = pinnedPath
    ? verifyIntegrityPin(toolId, pinnedPath)
    : { status: "missing-pin" as const, expected: null as string | null, actual: null as string | null };
  const probe = pinnedPath && integrity.status !== "unreadable"
    ? await checkRunnable(pinnedPath, env, options.timeoutMs ?? 15000)
    : { runnable: false, version: null, reason: integrity.status === "unreadable" ? "not_found" : "missing-pin" };

  return {
    ok: integrity.status === "ok",
    toolId,
    integrity,
    probe: { runnable: probe.runnable, version: probe.version ?? null, reason: probe.reason ?? null },
    evidence: pinnedPath ? collectPassiveCliEvidence(pinnedPath) : null,
  };
}

export type ProposalConfirmResult = DynamicConfirmResult & {
  proposalId: string | null;
  evidenceChanged: boolean;
};

/**
 * Confirms through a proposal contract: the operator approves a specific
 * candidate the harness showed, not a bare name. Single-use (consumed on
 * success), expiring, and TOCTOU-checked — if the bytes changed between the
 * proposal and the confirmation, the pin still records the new bytes but
 * evidenceChanged reports the drift honestly.
 */
export async function confirmDiscoveryProposal(
  proposalId: string,
  selection: ProposalSelection,
  options: DynamicConfirmOptions = {},
): Promise<ProposalConfirmResult> {
  const bound = consumeProposalForConfirm(proposalId, selection);
  if (!bound) {
    return {
      ok: false,
      registration: null,
      status: null,
      reason: "proposal-invalid",
      proposalId: String(proposalId || "").trim() || null,
      evidenceChanged: false,
    };
  }
  const finalized = await finalizeDynamicConfirmation(bound.proposal.toolId, bound.candidate.commandPath, {
    ...options,
    proposalId: bound.proposal.proposalId,
  });
  if (!finalized.ok) {
    return { ...finalized, proposalId: bound.proposal.proposalId, evidenceChanged: bound.evidenceChanged };
  }
  finalizeProposalConsumption(bound.proposal.proposalId);
  return { ...finalized, proposalId: bound.proposal.proposalId, evidenceChanged: bound.evidenceChanged };
}

export type { DiscoveryProposal, ProposalSelection, AdjudicationVerdict };
