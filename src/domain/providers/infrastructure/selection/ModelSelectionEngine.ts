import { scoreCandidates } from './ScoringPolicy.js';
import { TombstoneStore } from './TombstoneStore.js';
import type {
  CandidateModel,
  ModelPin,
  ScoredCandidate,
  SelectionRequest,
  SelectionResult,
  SelectionStrategy,
} from './types.js';

export interface SelectionEngineDeps {
  readonly loadCandidates: () => CandidateModel[];
  readonly tombstones?: TombstoneStore;
  readonly history?: (providerId: string, modelId: string) => number | null;
  readonly env?: Record<string, string | undefined>;
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const PROVIDER_SCOPE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  gemini: ['google'],
};

function matchesProviderScope(candidateProviderId: string, scope: string): boolean {
  if (candidateProviderId === scope) return true;
  return (PROVIDER_SCOPE_ALIASES[scope] ?? []).includes(candidateProviderId);
}

function envPinKeys(task: string, providerId?: string): string[] {
  const keys: string[] = [];
  const taskToken = task.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  keys.push(`ZAVORTH_${taskToken}_MODEL`);
  if (providerId) {
    const providerToken = providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    if (task === 'default') {
      keys.push(`${providerToken}_MODEL`);
    } else {
      keys.push(`${providerToken}_${taskToken}_MODEL`);
    }
  }
  return keys;
}

export function resolveEnvModelPin(
  task: string,
  providerId: string | undefined,
  env: Record<string, string | undefined>,
  extraKeys: readonly string[] = [],
): string | undefined {
  for (const key of [...envPinKeys(task, providerId), ...extraKeys]) {
    if (key.endsWith('_PROVIDER')) continue;
    const value = nonEmpty(env[key]);
    if (value) return value;
  }
  return undefined;
}

function hasCredential(candidate: CandidateModel, env: Record<string, string | undefined>): boolean {
  if (candidate.apiKeyEnvs.length === 0) return true;
  return candidate.apiKeyEnvs.some((key) => nonEmpty(env[key]) !== undefined);
}

function matchesFilter(candidate: CandidateModel, req: SelectionRequest): boolean {
  const require = req.require;
  if (!require) return true;
  if (require.attachment !== undefined && candidate.capabilities.attachment !== require.attachment) {
    return false;
  }
  if (require.reasoning !== undefined && candidate.capabilities.reasoning !== require.reasoning) {
    return false;
  }
  if (require.toolCall !== undefined && candidate.capabilities.toolCall !== require.toolCall) {
    return false;
  }
  if (require.outputText === true && candidate.capabilities.outputText === false) {
    return false;
  }
  if (
    require.minContextLength !== undefined &&
    candidate.capabilities.contextLength !== undefined &&
    candidate.capabilities.contextLength < require.minContextLength
  ) {
    return false;
  }
  if (require.tags && require.tags.length > 0) {
    for (const tag of require.tags) {
      if (!candidate.capabilities.tags.includes(tag)) return false;
    }
  }
  return true;
}

export class ModelSelectionEngine {
  private readonly deps: SelectionEngineDeps;
  private readonly tombstones: TombstoneStore;

  constructor(deps: SelectionEngineDeps) {
    this.deps = deps;
    this.tombstones = deps.tombstones ?? new TombstoneStore();
  }

  select(req: SelectionRequest): SelectionResult {
    const strategy: SelectionStrategy = req.strategy ?? 'balanced';
    const env = req.env ?? this.deps.env ?? process.env;
    const warnings: string[] = [];
    const explanation: string[] = [];
    const providerScope = req.providerId?.toLowerCase().trim();
    const pin = this.resolvePin(req, env);

    let candidates: CandidateModel[];
    try {
      candidates = this.deps.loadCandidates();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (pin) {
        warnings.push(`catalog unavailable: ${message}; honoring unvalidated pin`);
        return unvalidatedPinResult(req, strategy, pin, providerScope, explanation, warnings);
      }
      warnings.push(`catalog unavailable: ${message}`);
      return {
        task: req.task,
        strategy,
        source: 'none',
        winner: null,
        ranked: [],
        explanation,
        warnings,
        error: { code: 'CATALOG_UNAVAILABLE', message },
      };
    }

    if (pin && candidates.length === 0) {
      warnings.push(`empty catalog; honoring unvalidated pin ${pin.modelId}`);
      return unvalidatedPinResult(req, strategy, pin, providerScope, explanation, warnings);
    }

    const scoped = providerScope
      ? candidates.filter((c) => matchesProviderScope(c.providerId, providerScope))
      : candidates;
    const eligible = scoped.filter(
      (c) =>
        !this.tombstones.isDead(c.providerId, c.modelId) &&
        hasCredential(c, env) &&
        matchesFilter(c, req),
    );

    if (pin) {
      const pinned = eligible.find(
        (c) =>
          c.modelId === pin.modelId &&
          (pin.providerId === undefined ||
            matchesProviderScope(c.providerId, pin.providerId.toLowerCase().trim())),
      );
      if (pinned) {
        explanation.push(`pinned ${pinned.providerId}/${pinned.modelId} via ${pin.source}`);
        const ranked = this.rank(eligible, strategy, pinned);
        return {
          task: req.task,
          strategy,
          source: 'pin',
          winner: ranked[0] ?? toScored(pinned, 1),
          ranked: limit(ranked, req.limit),
          explanation,
          warnings,
        };
      }
      const reason = describePinMiss(pin, candidates, env);
      warnings.push(reason);
      explanation.push(`pin rejected (${reason}); using engine selection`);
    }

    if (eligible.length === 0) {
      const message = `no eligible candidates for task "${req.task}"${req.providerId ? ` on provider "${req.providerId}"` : ''}`;
      warnings.push(message);
      return {
        task: req.task,
        strategy,
        source: 'none',
        winner: null,
        ranked: [],
        explanation,
        warnings,
        error: { code: pin ? 'PIN_UNUSABLE' : 'NO_CANDIDATES', message },
      };
    }

    const enriched = eligible.map((c) => this.withHistory(c, env));
    const ranked = scoreCandidates(enriched, strategy);
    explanation.push(`selected by ${strategy} scoring from ${ranked.length} candidate(s)`);
    return {
      task: req.task,
      strategy,
      source: 'engine',
      winner: ranked[0] ?? null,
      ranked: limit(ranked, req.limit),
      explanation,
      warnings,
    };
  }

  private resolvePin(req: SelectionRequest, env: Record<string, string | undefined>): ModelPin | undefined {
    if (req.pin) return req.pin;

    const modelId = resolveEnvModelPin(req.task, req.providerId, env, req.pinEnvKeys);
    if (modelId) {
      const providerKey = envPinKeys(req.task, req.providerId)
        .map((key) => key.replace(/_MODEL$/, '_PROVIDER'))
        .find((key) => nonEmpty(env[key]) !== undefined);
      const providerId = (providerKey ? nonEmpty(env[providerKey]) : undefined) ?? req.providerId;
      return { modelId, providerId, source: 'env' };
    }

    return undefined;
  }

  private withHistory(candidate: CandidateModel, _env: Record<string, string | undefined>): CandidateModel {
    const historyRate = this.deps.history?.(candidate.providerId, candidate.modelId) ?? null;
    if (historyRate === candidate.historyRate) return candidate;
    return { ...candidate, historyRate };
  }

  private rank(pool: readonly CandidateModel[], strategy: SelectionStrategy, pinned: CandidateModel): ScoredCandidate[] {
    const scored = scoreCandidates(pool, strategy);
    const index = scored.findIndex((c) => c.providerId === pinned.providerId && c.modelId === pinned.modelId);
    if (index <= 0) return scored;
    const without = scored.slice();
    const [entry] = without.splice(index, 1);
    if (!entry) return scored;
    return [entry, ...without];
  }
}

function toScored(candidate: CandidateModel, score: number): ScoredCandidate {
  return { ...candidate, score };
}

function unvalidatedPinResult(
  req: SelectionRequest,
  strategy: SelectionStrategy,
  pin: ModelPin,
  providerScope: string | undefined,
  explanation: string[],
  warnings: string[],
): SelectionResult {
  const providerId = pin.providerId?.toLowerCase().trim() ?? providerScope ?? 'unknown';
  const winner = toScored(
    {
      providerId,
      modelId: pin.modelId,
      costInput: null,
      costOutput: null,
      freshnessDays: null,
      historyRate: null,
      tombstoned: false,
      capabilities: { attachment: false, reasoning: false, toolCall: false, tags: [] },
      apiKeyEnvs: [],
    },
    1,
  );
  explanation.push(`pinned ${winner.providerId}/${winner.modelId} via ${pin.source} (unvalidated)`);
  return {
    task: req.task,
    strategy,
    source: 'pin',
    winner,
    ranked: [winner],
    explanation,
    warnings,
  };
}

function limit(ranked: readonly ScoredCandidate[], max?: number): ScoredCandidate[] {
  if (max === undefined || max >= ranked.length) return ranked.slice();
  return ranked.slice(0, Math.max(0, max));
}

function describePinMiss(
  pin: ModelPin,
  candidates: readonly CandidateModel[],
  env: Record<string, string | undefined>,
): string {
  const known = candidates.find(
    (c) =>
      c.modelId === pin.modelId &&
      (pin.providerId === undefined ||
        matchesProviderScope(c.providerId, pin.providerId.toLowerCase().trim())),
  );
  if (!known) {
    return `pinned model "${pin.modelId}" not found in catalog; falling back to engine selection`;
  }
  if (
    pin.providerId &&
    !matchesProviderScope(known.providerId, pin.providerId.toLowerCase().trim())
  ) {
    return `pinned provider "${pin.providerId}" does not match model "${pin.modelId}"; falling back to engine selection`;
  }
  if (!hasCredential(known, env)) {
    const keys = known.apiKeyEnvs.join(', ') || 'provider credentials';
    return `pinned provider "${known.providerId}" has no credential (${keys}); falling back to engine selection`;
  }
  return `pinned model "${pin.modelId}" is unavailable (dead or filtered); falling back to engine selection`;
}
