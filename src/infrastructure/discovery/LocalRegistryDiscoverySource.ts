import fs from 'node:fs';
import path from 'node:path';
import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';

export interface LocalRegistryDiscoverySourceRuntime {
  readonly projectRoot?: string;
  /** Defaults to <projectRoot>/data/runtime/external-agent-profiles.json (gateway registryFile). */
  readonly registryFile?: string;
  readonly existsSync?: typeof fs.existsSync;
  readonly readFileSync?: typeof fs.readFileSync;
}

function firstNonEmpty(...values: ReadonlyArray<unknown>): string | null {
  for (const value of values) {
    const normalized = value === null || value === undefined ? '' : String(value).trim();
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

/**
 * Discovery source 3/8 (Phase P1.b.2): local-registry.
 *
 * Thin wrapper over the gateway's persisted registry file
 * (data/runtime/external-agent-profiles.json): every registered profile is
 * projected onto the canonical candidate contract, keeping the profile as
 * the raw manifest so LLM triage (P1.b.3) sees the full registration
 * context. Offline registry (missing or corrupt file) degrades into
 * warnings — discovery never aborts.
 */
export class LocalRegistryDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'local-registry' as const;

  private readonly registryFile: string;
  private readonly existsSync: typeof fs.existsSync;
  private readonly readFileSync: typeof fs.readFileSync;

  constructor(runtime: LocalRegistryDiscoverySourceRuntime = {}) {
    const projectRoot = runtime.projectRoot ?? process.cwd();
    this.registryFile =
      runtime.registryFile ?? path.join(projectRoot, 'data', 'runtime', 'external-agent-profiles.json');
    this.existsSync = runtime.existsSync ?? fs.existsSync.bind(fs);
    this.readFileSync = runtime.readFileSync ?? fs.readFileSync.bind(fs);
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    if (!this.existsSync(this.registryFile)) {
      return { candidates: [], warnings: [`local registry file not found: ${this.registryFile}`] };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(this.readFileSync(this.registryFile, 'utf8') as string);
    } catch (error: unknown) {
      return {
        candidates: [],
        warnings: [
          `local registry file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }

    const rawProfiles = (parsed as { profiles?: unknown } | null)?.profiles;
    if (!Array.isArray(rawProfiles)) {
      return { candidates: [], warnings: ['local registry file has no profiles array'] };
    }

    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];
    let skipped = 0;
    for (const raw of rawProfiles) {
      const candidate = this.mapProfile(raw);
      if (candidate) {
        candidates.push(candidate);
      } else {
        skipped += 1;
      }
    }
    if (skipped > 0) {
      warnings.push(`local registry skipped ${skipped} unanchored profile(s) fail-closed`);
    }
    return { candidates, warnings };
  }

  private mapProfile(raw: unknown): DiscoveredAgentCandidate | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    const record = raw as Record<string, unknown>;
    const transport = firstNonEmpty(record.adapter);
    const endpoint = firstNonEmpty(record.endpoint, record.command, record.root, record.id);
    if (!transport || !endpoint) {
      return null;
    }
    const root = firstNonEmpty(record.root);
    const fingerprint = computeDiscoveredAgentFingerprint({
      transport,
      endpoint,
      resourcePath: root ?? undefined,
    });
    if (!fingerprint) {
      return null;
    }
    const id = firstNonEmpty(record.id) ?? endpoint;
    const status = firstNonEmpty(record.status) ?? 'unknown';
    const allowed = Array.isArray(record.allowedCapabilities)
      ? record.allowedCapabilities.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
    return {
      fingerprint,
      sourceKind: this.sourceKind,
      evidence: [`local registry entry "${id}" (adapter=${transport}, status=${status})`],
      rawManifest: raw,
      declaredCapabilities: allowed.length > 0 ? allowed : undefined,
    };
  }
}
