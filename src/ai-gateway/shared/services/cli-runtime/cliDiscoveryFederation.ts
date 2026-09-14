import crypto from "crypto";
import { searchCliToolCandidates } from "./cliDiscoveryOrchestrator";
import { redactCandidatesForLlm } from "./cliDiscoveryRedaction";
import { logger } from "../../utils/logger";
/**
 * Federated discovery: paired nodes run the pipeline on their own machines
 * and answer through the mesh. Remote candidates NEVER carry executable
 * paths — only a fingerprint, platform and node attribution — so a remote
 * result can never be probed, executed or registered locally by accident.
 * Cross-boundary tools (WSL, containers, VMs) become visible without
 * crossing the boundary.
 */

export type FederatedNodeTarget = {
  nodeId: string;
  label: string;
  platform: string;
};

export type RemoteCliCandidate = {
  nodeId: string;
  nodeLabel: string;
  platform: string;
  observedName: string;
  score: number;
  sourceKind: string;
  versionHint: string | null;
  /** sha256(candidatePath) truncated: dedup/display only, never executable. */
  pathFingerprint: string;
  runnable: boolean | null;
};

export type RemoteSearchResult = {
  nodeId: string;
  nodeLabel: string;
  platform: string;
  candidates: RemoteCliCandidate[];
  sourcesQueried: string[];
  elapsedMs: number;
  error: string | null;
};

export type FederatedSearchRequest = {
  utterance: string;
  variants: string[];
  budgetMs?: number;
  timeoutMs?: number;
};

export interface FederatedDiscoveryTransport {
  listEligibleNodes(): Promise<FederatedNodeTarget[]>;
  requestRemoteSearch(nodeId: string, request: FederatedSearchRequest): Promise<RemoteSearchResult>;
  requestRemoteExec?(nodeId: string, request: {
    toolId: string;
    expectedSha256: string | null;
    args: string[];
    timeoutMs?: number;
    requestedBy?: string | null;
  }): Promise<{ ok: boolean; reason: string | null; result: Record<string, unknown> | null; elapsedMs: number }>;
}

function fingerprintPath(candidatePath: string): string {
  return crypto.createHash("sha256").update(String(candidatePath || "")).digest("hex").slice(0, 12);
}

/**
 * Node-side handler: the canonical implementation a node runs when it claims
 * a cli.discover invocation. Evidence-only (stage-1 passive collection plus
 * cached probes happen on the node itself); everything crossing the wire is
 * already redacted.
 */
export async function handleFederatedDiscoveryRequest(
  request: FederatedSearchRequest,
  options: { nodeLabel?: string; timeoutMs?: number; budgetMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<Omit<RemoteSearchResult, "nodeId" | "nodeLabel"> & { candidates: RemoteCliCandidate[] }> {
  const startedAt = Date.now();
  const variants = Array.isArray(request.variants) && request.variants.length > 0
    ? request.variants.slice(0, 12)
    : [];
  const platform = process.platform;
  try {
    const merged: RemoteCliCandidate[] = [];
    for (const variant of variants.length > 0 ? variants : [String(request.utterance || "")]) {
      if (Date.now() - startedAt > (options.budgetMs ?? 20000)) break;
      const found = await searchCliToolCandidates(variant, {
        env: options.env,
        timeoutMs: options.timeoutMs ?? 10000,
        budgetMs: Math.max(2000, (options.budgetMs ?? 20000) - (Date.now() - startedAt)),
      });
      const redacted = redactCandidatesForLlm(found.candidates);
      for (const entry of redacted) {
        const local = found.candidates[entry.index];
        if (!local) continue;
        merged.push({
          nodeId: "",
          nodeLabel: options.nodeLabel || "",
          platform,
          observedName: entry.observedName,
          score: entry.score,
          sourceKind: entry.sourceKind,
          versionHint: entry.versionHint,
          pathFingerprint: fingerprintPath(local.candidatePath),
          runnable: entry.runnable,
        });
      }
      if (merged.length >= 10) break;
    }
    return {
      platform,
      candidates: merged.slice(0, 10),
      sourcesQueried: [],
      elapsedMs: Date.now() - startedAt,
      error: null,
    };
  } catch (error: unknown) {
    logger.warn("[Zavorth Federated Discovery] node-side search failed", error);
    return { platform, candidates: [], sourcesQueried: [], elapsedMs: Date.now() - startedAt, error: "node-search-failed" };
  }
}

export type FederatedSearchOutcome = {
  remote: RemoteCliCandidate[];
  nodesQueried: string[];
  nodesFailed: Array<{ nodeId: string; reason: string }>;
  elapsedMs: number;
};

export async function searchWithFederation(
  utterance: string,
  variants: string[],
  transport: FederatedDiscoveryTransport | null,
  options: { budgetMs?: number; timeoutMs?: number } = {},
): Promise<FederatedSearchOutcome> {  const startedAt = Date.now();
  const empty: FederatedSearchOutcome = { remote: [], nodesQueried: [], nodesFailed: [], elapsedMs: 0 };
  if (!transport) return empty;
  const budgetMs = Math.max(2000, options.budgetMs ?? 15000);

  let targets: FederatedNodeTarget[] = [];
  try {
    targets = await transport.listEligibleNodes();
  } catch (error: unknown) {
    logger.warn("[Zavorth Federated Discovery] node listing failed", error);
    return { ...empty, elapsedMs: Date.now() - startedAt };
  }
  if (targets.length === 0) return { ...empty, elapsedMs: Date.now() - startedAt };

  const deadlineAt = startedAt + budgetMs;
  const settled = await Promise.allSettled(
    targets.map((target) =>
      transport.requestRemoteSearch(target.nodeId, {
        utterance: String(utterance || "").slice(0, 300),
        variants: variants.slice(0, 12),
        budgetMs: Math.max(2000, deadlineAt - Date.now()),
        timeoutMs: options.timeoutMs ?? 10000,
      }),
    ),
  );

  const remote: RemoteCliCandidate[] = [];
  const nodesFailed: Array<{ nodeId: string; reason: string }> = [];
  settled.forEach((outcome, index) => {
    const target = targets[index];
    if (outcome.status !== "fulfilled" || !outcome.value) {
      nodesFailed.push({ nodeId: target.nodeId, reason: "transport-error" });
      return;
    }
    if (outcome.value.error) {
      nodesFailed.push({ nodeId: target.nodeId, reason: outcome.value.error });
      return;
    }
    for (const candidate of outcome.value.candidates) {
      remote.push({ ...candidate, nodeId: target.nodeId, nodeLabel: target.label });
    }
  });
  remote.sort((a, b) => b.score - a.score);
  return {
    remote: remote.slice(0, 15),
    nodesQueried: targets.map((target) => target.nodeId),
    nodesFailed,
    elapsedMs: Date.now() - startedAt,
  };
}

export const CLI_DISCOVER_CAPABILITY_ID = "cli.discover";
export const CLI_DISCOVER_ACTION = "search";
export const CLI_EXEC_CAPABILITY_ID = "cli.execute";
export const CLI_EXEC_ACTION = "exec";

type MeshRegistryNode = {
  id: string;
  label?: string | null;
  paired?: boolean | null;
  pairingStatus?: string | null;
  status?: string | null;
  capabilityIds?: string[] | null;
  approvedCapabilityIds?: string[] | null;
};

type MeshInvokeRequest = {
  nodeId: string;
  capabilityId: string;
  action: string;
  payload?: Record<string, unknown> | null;
  requestedBy?: string | null;
  surface?: string | null;
};

type MeshInvokeResult = {
  ok: boolean;
  status: string;
  invocationId?: string | null;
  reason?: string | null;
};

type MeshRecordLike = {
  id: string;
  status: string;
  output?: { data?: Record<string, unknown> | null } | null;
};

export type MeshDiscoveryDeps = {
  registry?: { listNodes(): MeshRegistryNode[] };
  invoker?: {
    invoke(request: MeshInvokeRequest): MeshInvokeResult;
    listRecent(nodeId?: string | null, limit?: number): MeshRecordLike[];
  };
  pollIntervalMs?: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(50, ms)));
}

function sanitizeRemoteCandidates(input: unknown): RemoteCliCandidate[] {
  if (!Array.isArray(input)) return [];
  const cleaned: RemoteCliCandidate[] = [];
  for (const entry of input.slice(0, 15)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.observedName !== "string" || !record.observedName) continue;
    // Remote entries must never carry executable paths: only the fingerprint.
    if ("commandPath" in record || "candidatePath" in record) continue;
    cleaned.push({
      nodeId: "",
      nodeLabel: "",
      platform: typeof record.platform === "string" ? record.platform : "unknown",
      observedName: String(record.observedName).slice(0, 64),
      score: typeof record.score === "number" && Number.isFinite(record.score) ? record.score : 0.5,
      sourceKind: typeof record.sourceKind === "string" ? record.sourceKind.slice(0, 32) : "unknown",
      versionHint: typeof record.versionHint === "string" ? record.versionHint.slice(0, 64) : null,
      pathFingerprint: typeof record.pathFingerprint === "string" ? record.pathFingerprint.slice(0, 32) : "",
      runnable: typeof record.runnable === "boolean" ? record.runnable : null,
    });
  }
  return cleaned;
}

/**
 * Production transport over the node mesh: enqueues a cli.discover
 * invocation per eligible node, then polls completions until the deadline.
 * Eligibility is strict — paired, online/idle, with cli.discover explicitly
 * approved — so federation never talks to strangers.
 */
export class MeshDiscoveryTransport implements FederatedDiscoveryTransport {
  private readonly registry: MeshDiscoveryDeps["registry"] | undefined;
  private readonly invoker: MeshDiscoveryDeps["invoker"] | undefined;
  private readonly pollIntervalMs: number;

  constructor(deps: MeshDiscoveryDeps = {}) {
    this.registry = deps.registry;
    this.invoker = deps.invoker;
    this.pollIntervalMs = deps.pollIntervalMs ?? 750;
  }

  async listEligibleNodes(): Promise<FederatedNodeTarget[]> {
    if (!this.registry) return [];
    try {
      return this.registry
        .listNodes()
        .filter((node) => {
          if (!node || !node.id || node.paired !== true) return false;
          if (node.pairingStatus && node.pairingStatus !== "paired") return false;
          if (node.status !== "online" && node.status !== "idle") return false;
          const approved = node.approvedCapabilityIds;
          if (Array.isArray(approved)) return approved.includes(CLI_DISCOVER_CAPABILITY_ID);
          return (node.capabilityIds || []).includes(CLI_DISCOVER_CAPABILITY_ID);
        })
        .map((node) => ({
          nodeId: node.id,
          label: node.label || node.id,
          platform: "unknown",
        }));
    } catch (error: unknown) {
      logger.warn("[Zavorth Federated Discovery] node listing failed", error);
      return [];
    }
  }

  async requestRemoteSearch(nodeId: string, request: FederatedSearchRequest): Promise<RemoteSearchResult> {
    const startedAt = Date.now();
    const empty: RemoteSearchResult = {
      nodeId,
      nodeLabel: nodeId,
      platform: "unknown",
      candidates: [],
      sourcesQueried: [],
      elapsedMs: 0,
      error: "mesh-unavailable",
    };
    if (!this.invoker) return { ...empty, elapsedMs: Date.now() - startedAt };
    const budgetMs = Math.max(2000, request.budgetMs ?? 15000);
    const record = await this.invokeAndPoll(
      nodeId,
      {
        capabilityId: CLI_DISCOVER_CAPABILITY_ID,
        action: CLI_DISCOVER_ACTION,
        payload: {
          utterance: request.utterance,
          variants: request.variants,
          budgetMs,
          timeoutMs: request.timeoutMs ?? 10000,
        },
      },
      budgetMs,
    );
    if (!record.ok) {
      return { ...empty, elapsedMs: Date.now() - startedAt, error: record.reason };
    }
    const data = record.data;
    return {
      nodeId,
      nodeLabel: nodeId,
      platform: typeof data.platform === "string" ? data.platform : "unknown",
      candidates: sanitizeRemoteCandidates(data.candidates),
      sourcesQueried: Array.isArray(data.sourcesQueried)
        ? (data.sourcesQueried as unknown[]).filter((entry): entry is string => typeof entry === "string").slice(0, 12)
        : [],
      elapsedMs: Date.now() - startedAt,
      error: null,
    };
  }

  async requestRemoteExec(
    nodeId: string,
    request: {
      toolId: string;
      expectedSha256: string | null;
      args: string[];
      timeoutMs?: number;
      requestedBy?: string | null;
    },
    budgetMs = 60000,
  ): Promise<{ ok: boolean; reason: string | null; result: Record<string, unknown> | null; elapsedMs: number }> {
    const startedAt = Date.now();
    if (!this.invoker) return { ok: false, reason: "mesh-unavailable", result: null, elapsedMs: 0 };
    const record = await this.invokeAndPoll(
      nodeId,
      {
        capabilityId: CLI_EXEC_CAPABILITY_ID,
        action: CLI_EXEC_ACTION,
        payload: {
          toolId: request.toolId,
          expectedSha256: request.expectedSha256,
          args: request.args,
          timeoutMs: request.timeoutMs ?? 30000,
          requestedBy: request.requestedBy || "zavorth-discovery",
        },
      },
      Math.max(5000, budgetMs),
    );
    if (!record.ok) {
      return { ok: false, reason: record.reason, result: null, elapsedMs: Date.now() - startedAt };
    }
    return { ok: true, reason: null, result: record.data, elapsedMs: Date.now() - startedAt };
  }

  private async invokeAndPoll(
    nodeId: string,
    invocation: { capabilityId: string; action: string; payload: Record<string, unknown> },
    budgetMs: number,
  ): Promise<{ ok: boolean; reason: string; data: Record<string, unknown> }> {
    const deadlineAt = Date.now() + Math.max(2000, budgetMs);
    let invocationId: string | null = null;
    try {
      const result = this.invoker!.invoke({
        nodeId,
        capabilityId: invocation.capabilityId,
        action: invocation.action,
        payload: invocation.payload,
        requestedBy: "zavorth-discovery",
        surface: "zavorth-discovery",
      });
      if (!result || !result.ok || !result.invocationId) {
        return { ok: false, reason: result?.reason || "invoke-rejected", data: {} };
      }
      invocationId = result.invocationId;
    } catch (error: unknown) {
      logger.warn("[Zavorth Federated Discovery] invoke failed", error);
      return { ok: false, reason: "invoke-failed", data: {} };
    }

    while (Date.now() < deadlineAt) {
      await sleep(this.pollIntervalMs);
      let records: MeshRecordLike[] = [];
      try {
        records = this.invoker!.listRecent(nodeId, 12) || [];
      } catch (error: unknown) {
        logger.warn("[Zavorth Federated Discovery] completion poll failed", error);
        break;
      }
      const record = records.find((entry) => entry && entry.id === invocationId);
      if (!record) continue;
      if (record.status !== "completed" && record.status !== "failed" && record.status !== "cancelled") {
        continue;
      }
      if (record.status !== "completed" || !record.output?.data) {
        return { ok: false, reason: `remote-${record.status}`, data: {} };
      }
      return { ok: true, reason: "", data: record.output.data as Record<string, unknown> };
    }
    return { ok: false, reason: "remote-timeout", data: {} };
  }
}
