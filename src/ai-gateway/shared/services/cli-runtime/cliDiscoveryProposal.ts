import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getCliToolsConfigDir } from "./cliToolsRegistry";
import type { RankedCliCandidate } from "./cliDiscoveryOrchestrator";
import { logger } from "../../utils/logger";

/**
 * Proposal-as-data: a discovery result becomes an explicit, expiring,
 * single-use contract between the harness and the operator. Confirmation
 * binds to a proposal id — never to a bare name — so the exact bytes the
 * operator saw are the bytes that get pinned (TOCTOU-safe by re-check).
 */

export type AdjudicationVerdict = "single-clear" | "ambiguous" | "unverified" | "none";

export type ProposalCandidateSnapshot = {
  observedName: string;
  commandPath: string;
  realpath: string | null;
  score: number;
  source: string;
  sizeBytes: number | null;
  mtimeMs: number | null;
};

export type DiscoveryProposalStatus = "pending" | "consumed" | "revoked";

export type DiscoveryProposal = {
  proposalId: string;
  toolId: string;
  variants: string[];
  verdict: AdjudicationVerdict;
  candidates: ProposalCandidateSnapshot[];
  sourcesQueried: string[];
  status: DiscoveryProposalStatus;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
};

export type ProposalSelection = { index: number } | { commandPath: string };

type ProposalDocument = { version: 1; proposals: Record<string, DiscoveryProposal> };

const DEFAULT_CLEAR_THRESHOLD = 0.85;
const DEFAULT_AMBIGUITY_MARGIN = 0.15;
const DEFAULT_PROPOSAL_TTL_MS = 15 * 60 * 1000;
const MAX_STORED_PROPOSALS = 20;

function readThreshold(envName: string, fallback: number, min: number, max: number): number {
  const raw = String(process.env[envName] ?? "").trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function adjudicationThresholds(): { clearThreshold: number; ambiguityMargin: number } {
  return {
    clearThreshold: readThreshold("ZAVORTH_DISCOVERY_CLEAR_THRESHOLD", DEFAULT_CLEAR_THRESHOLD, 0, 1),
    ambiguityMargin: readThreshold("ZAVORTH_DISCOVERY_AMBIGUITY_MARGIN", DEFAULT_AMBIGUITY_MARGIN, 0, 1),
  };
}

export function adjudicateCandidates(
  candidates: RankedCliCandidate[],
  bestRunnable: boolean | null,
  options: { clearThreshold?: number; ambiguityMargin?: number } = {},
): { verdict: AdjudicationVerdict; recommendedIndex: number | null } {
  if (candidates.length === 0) return { verdict: "none", recommendedIndex: null };
  const thresholds = adjudicationThresholds();
  const clearThreshold = options.clearThreshold ?? thresholds.clearThreshold;
  const ambiguityMargin = options.ambiguityMargin ?? thresholds.ambiguityMargin;

  const [best, second] = candidates;
  const gap = second ? best.score - second.score : Number.POSITIVE_INFINITY;
  if (best.score >= clearThreshold && gap >= ambiguityMargin) {
    if (bestRunnable === false) return { verdict: "unverified", recommendedIndex: 0 };
    return { verdict: "single-clear", recommendedIndex: 0 };
  }
  return { verdict: "ambiguous", recommendedIndex: null };
}

function proposalsFile(): string {
  return path.join(getCliToolsConfigDir(), "proposals.json");
}

function readDocument(): ProposalDocument {
  try {
    const parsed = JSON.parse(fs.readFileSync(proposalsFile(), "utf8")) as ProposalDocument;
    if (parsed && parsed.version === 1 && parsed.proposals && typeof parsed.proposals === "object") {
      return parsed;
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Proposal] read failed", error);
  }
  return { version: 1, proposals: {} };
}

function writeDocument(document: ProposalDocument): boolean {
  try {
    fs.mkdirSync(path.dirname(proposalsFile()), { recursive: true });
    const tmp = `${proposalsFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    fs.renameSync(tmp, proposalsFile());
    return true;
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Proposal] write failed", error);
    return false;
  }
}

function statIdentity(target: string): { sizeBytes: number | null; mtimeMs: number | null } {
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) return { sizeBytes: null, mtimeMs: null };
    return { sizeBytes: stat.size, mtimeMs: stat.mtimeMs };
  } catch {
    return { sizeBytes: null, mtimeMs: null };
  }
}

function pruneProposals(document: ProposalDocument, now: number): void {
  for (const [id, proposal] of Object.entries(document.proposals)) {
    if (proposal.status === "pending" && Date.parse(proposal.expiresAt) <= now) {
      delete document.proposals[id];
    }
  }
  const ids = Object.keys(document.proposals);
  if (ids.length <= MAX_STORED_PROPOSALS) return;
  const byAge = ids
    .map((id) => document.proposals[id])
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const removable = byAge.filter((proposal) => proposal.status !== "pending");
  const victims = removable.length > 0 ? removable : byAge;
  for (const victim of victims.slice(0, ids.length - MAX_STORED_PROPOSALS)) {
    delete document.proposals[victim.proposalId];
  }
}

export function createDiscoveryProposal(
  input: {
    toolId: string;
    variants: string[];
    candidates: RankedCliCandidate[];
    sourcesQueried: string[];
    bestRunnable: boolean | null;
  },
  options: { ttlMs?: number } = {},
): DiscoveryProposal {
  const now = new Date();
  const ttlMs = options.ttlMs ?? DEFAULT_PROPOSAL_TTL_MS;
  const { verdict, recommendedIndex } = adjudicateCandidates(input.candidates, input.bestRunnable);
  void recommendedIndex;
  const proposal: DiscoveryProposal = {
    proposalId: `prop_${crypto.randomBytes(6).toString("hex")}`,
    toolId: input.toolId,
    variants: [...input.variants],
    verdict,
    candidates: input.candidates.slice(0, 10).map((candidate) => {
      const identity = statIdentity(candidate.candidatePath);
      return {
        observedName: candidate.observedName,
        commandPath: candidate.candidatePath,
        realpath: candidate.realpath,
        score: Math.round(candidate.score * 10000) / 10000,
        source: candidate.evidences[0]?.sourceId || "unknown",
        sizeBytes: identity.sizeBytes,
        mtimeMs: identity.mtimeMs,
      };
    }),
    sourcesQueried: [...input.sourcesQueried],
    status: "pending",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
    consumedAt: null,
  };
  const document = readDocument();
  pruneProposals(document, now.getTime());
  document.proposals[proposal.proposalId] = proposal;
  writeDocument(document);
  return proposal;
}

export function getDiscoveryProposal(proposalId: string): DiscoveryProposal | null {
  const id = String(proposalId || "").trim();
  if (!id) return null;
  const document = readDocument();
  const proposal = document.proposals[id];
  if (!proposal || proposal.status !== "pending") return null;
  if (Date.parse(proposal.expiresAt) <= Date.now()) {
    delete document.proposals[id];
    writeDocument(document);
    return null;
  }
  return proposal;
}

export function revokeDiscoveryProposal(proposalId: string): boolean {
  const id = String(proposalId || "").trim();
  if (!id) return false;
  const document = readDocument();
  const proposal = document.proposals[id];
  if (!proposal || proposal.status !== "pending") return false;
  proposal.status = "revoked";
  return writeDocument(document);
}

function markProposalConsumed(proposalId: string): boolean {
  const document = readDocument();
  const proposal = document.proposals[proposalId];
  if (!proposal || proposal.status !== "pending") return false;
  if (Date.parse(proposal.expiresAt) <= Date.now()) {
    delete document.proposals[proposalId];
    writeDocument(document);
    return false;
  }
  proposal.status = "consumed";
  proposal.consumedAt = new Date().toISOString();
  return writeDocument(document);
}

export function resolveProposalSelection(
  proposal: DiscoveryProposal,
  selection: ProposalSelection,
): ProposalCandidateSnapshot | null {
  if ("index" in selection && typeof selection.index === "number") {
    const candidate = proposal.candidates[selection.index];
    return candidate || null;
  }
  if ("commandPath" in selection && typeof selection.commandPath === "string") {
    const wanted = selection.commandPath.trim().toLowerCase();
    return (
      proposal.candidates.find((candidate) => candidate.commandPath.trim().toLowerCase() === wanted) ||
      null
    );
  }
  return null;
}

export function detectProposalDrift(
  snapshot: ProposalCandidateSnapshot,
): { changed: boolean; current: { sizeBytes: number | null; mtimeMs: number | null; realpath: string | null } } {
  let realpath: string | null = null;
  try {
    realpath = fs.realpathSync(snapshot.commandPath);
  } catch {
    realpath = null;
  }
  const identity = statIdentity(snapshot.commandPath);
  const changed =
    realpath !== snapshot.realpath ||
    identity.sizeBytes !== snapshot.sizeBytes ||
    identity.mtimeMs !== snapshot.mtimeMs;
  return { changed, current: { ...identity, realpath } };
}

export function consumeProposalForConfirm(
  proposalId: string,
  selection: ProposalSelection,
): { proposal: DiscoveryProposal; candidate: ProposalCandidateSnapshot; evidenceChanged: boolean } | null {
  const proposal = getDiscoveryProposal(proposalId);
  if (!proposal) return null;
  const candidate = resolveProposalSelection(proposal, selection);
  if (!candidate) return null;
  const drift = detectProposalDrift(candidate);
  return { proposal, candidate, evidenceChanged: drift.changed };
}

export function finalizeProposalConsumption(proposalId: string): boolean {
  return markProposalConsumed(proposalId);
}
