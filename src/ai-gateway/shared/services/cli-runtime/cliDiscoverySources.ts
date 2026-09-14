import os from "os";
import { locateCommand } from "./cliRuntimeDiscovery";
import { getLookupEnv } from "./cliRuntimeTools";
import { logger } from "../../utils/logger";

/**
 * Pluggable discovery sources. Each source answers one question — "what on
 * this machine looks like the requested tool?" — with evidence, never with
 * decisions. Sources are data-driven contracts: new ones register via
 * registerDiscoverySource() without touching the orchestrator.
 */

export type EvidenceMatchKind = "exact" | "alias" | "variant";

export type DiscoveryEvidence = {
  sourceId: string;
  candidatePath: string;
  observedName: string;
  matchKind: EvidenceMatchKind;
  hint: string | null;
};

export type DiscoverySourceContext = {
  variants: string[];
  toolId: string;
  env: Record<string, string | undefined>;
  homeDir: string;
  timeoutMs: number;
};

export type DiscoverySource = {
  readonly id: string;
  /** 0..1 — how much an evidence from this source is worth by default. */
  readonly reliability: number;
  /** Fast tier runs first and may trigger early-exit; slow tier runs after. */
  readonly tier: "fast" | "slow";
  discover: (context: DiscoverySourceContext) => Promise<DiscoveryEvidence[]>;
};

const SOURCES = new Map<string, DiscoverySource>();

export function registerDiscoverySource(source: DiscoverySource): void {
  if (!source || typeof source.id !== "string" || typeof source.discover !== "function") return;
  const id = source.id.trim().toLowerCase();
  if (!id || !/^[a-z0-9][a-z0-9-]{1,31}$/.test(id)) return;
  SOURCES.set(id, { ...source, id, tier: source.tier === "slow" ? "slow" : "fast" });
}

export function unregisterDiscoverySource(id: string): boolean {
  return SOURCES.delete(String(id || "").trim().toLowerCase());
}

export function listDiscoverySources(): DiscoverySource[] {
  const only = String(process.env.ZAVORTH_DISCOVERY_SOURCES || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const all = [...SOURCES.values()];
  if (only.length === 0) return all;
  return all.filter((source) => only.includes(source.id));
}

const GENERIC_SUFFIXES = ["-cli", "-tool", "-app", "-bin"];

export function expandNameVariants(toolId: string): string[] {
  const base = String(toolId || "").trim().toLowerCase();
  if (!base) return [];
  const variants = new Set<string>([base]);
  for (const suffix of GENERIC_SUFFIXES) {
    if (base.endsWith(suffix) && base.length > suffix.length + 1) {
      variants.add(base.slice(0, -suffix.length));
    } else {
      variants.add(`${base}${suffix}`);
    }
  }
  return [...variants].slice(0, 9);
}

export function classifyEvidenceMatch(observedName: string, variants: string[]): EvidenceMatchKind | null {
  const observed = String(observedName || "").trim().toLowerCase();
  if (!observed || variants.length === 0) return null;
  if (variants[0] === observed) return "exact";
  if (variants.includes(observed)) return "variant";
  for (const variant of variants) {
    if (observed.replace(/[_.\s]+/g, "-") === variant) return "alias";
  }
  return null;
}

function matchKindFor(observedName: string, variants: string[]): EvidenceMatchKind | null {
  return classifyEvidenceMatch(observedName, variants);
}

export async function pathDiscoverySource(
  context: DiscoverySourceContext,
): Promise<DiscoveryEvidence[]> {
  const found: DiscoveryEvidence[] = [];
  for (const variant of context.variants) {
    try {
      const located = await locateCommand(variant, context.env);
      if (!located.installed || !located.commandPath) continue;
      const observed = variant;
      const kind = matchKindFor(observed, context.variants);
      if (!kind) continue;
      found.push({
        sourceId: "path",
        candidatePath: located.commandPath,
        observedName: observed,
        matchKind: kind,
        hint: null,
      });
    } catch (error: unknown) {
      logger.warn("[Zavorth Discovery Source:path] probe failed", error);
    }
  }
  return found;
}

export function defaultDiscoverySourceContext(
  toolId: string,
  options: { env?: NodeJS.ProcessEnv; homeDir?: string; timeoutMs?: number } = {},
): DiscoverySourceContext {
  return {
    toolId,
    variants: expandNameVariants(toolId),
    env: (options.env ?? getLookupEnv()) as Record<string, string | undefined>,
    homeDir: options.homeDir || os.homedir(),
    timeoutMs: options.timeoutMs ?? 15000,
  };
}
