import crypto from 'node:crypto';
import vm from 'node:vm';
import type { ZavorthCatalogEntry } from '../../../contracts/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../../contracts/catalog/ZavorthCatalogManifestContract.js';
import { LocalEmbeddingService } from '../../memory/infrastructure/embeddings/LocalEmbeddingService.js';

export interface IntentPrimitive {
  readonly rawIntent: string;
  readonly action: string;
  readonly target: string;
  readonly constraints: readonly string[];
  readonly requiredEffects: readonly string[];
}

export interface IntentMatchCandidate {
  readonly capability: ZavorthCatalogEntry;
  readonly score: number;
  readonly matchedParts: readonly string[];
  readonly missingParts: readonly string[];
  readonly explanation: string;
}

export interface IntentResolutionResult {
  readonly intent: IntentPrimitive;
  readonly isExactMatch: boolean;
  readonly topCandidate?: IntentMatchCandidate;
  readonly candidates: readonly IntentMatchCandidate[];
  readonly deltaSynthesisRequired: boolean;
  readonly missingRequirements: readonly string[];
}

export interface CompensationStep {
  readonly kind: string;
  readonly inverse: string;
}

export interface DeltaSynthesisInput {
  readonly intent: IntentPrimitive;
  readonly missingRequirements: readonly string[];
  readonly baseCapability?: ZavorthCatalogEntry;
  readonly operatorConsent: boolean;
  readonly executeInSandboxFirst: boolean;
  readonly compensationPlan: readonly CompensationStep[];
}

export interface DeltaSynthesisResult {
  readonly synthesizedEntry?: ZavorthCatalogEntry;
  readonly synthesizedArtifactSource?: string;
  readonly sandboxExecutionReceipt?: {
    readonly sandboxPassed: boolean;
    readonly executionId: string;
    readonly logs: string;
  };
  readonly canonized: boolean;
  readonly reason: string;
}

export interface OutcomeFeedback {
  readonly capabilityId: string;
  readonly intent: string;
  readonly success: boolean;
  readonly latencyMs: number;
  readonly costUsd?: number;
  readonly error?: string;
}

export interface CapabilityReputation {
  readonly capabilityId: string;
  score: number;
  totalRuns: number;
  successCount: number;
  consecutiveFailures: number;
}

export interface CatalogIntentResolverOptions {
  readonly sandboxRunner?: (
    entry: ZavorthCatalogEntry,
    compensationPlan: readonly CompensationStep[],
  ) => Promise<{ ok: boolean; logs: string }>;
  readonly minExactMatchScore?: number;
  readonly embeddingService?: LocalEmbeddingService;
}

function computeCosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return Math.max(0, Math.min(1.0, dot));
}

const SEMANTIC_GROUPS: readonly (readonly string[])[] = [
  ['fetch', 'get', 'download', 'obtain', 'retrieve', 'pull'],
  ['send', 'post', 'dispatch', 'push', 'transmit', 'deliver'],
  ['delete', 'remove', 'erase', 'drop', 'purge'],
  ['create', 'add', 'make', 'generate', 'build'],
  ['update', 'edit', 'modify', 'change', 'amend'],
  ['run', 'start', 'launch', 'execute', 'invoke'],
  ['stop', 'kill', 'halt', 'terminate', 'abort'],
  ['read', 'load', 'open', 'view', 'display'],
  ['write', 'save', 'store', 'persist', 'commit'],
  ['deploy', 'ship', 'release', 'publish', 'rollout'],
  ['migrate', 'migration', 'migrator', 'move', 'transfer', 'shift', 'relocate'],
  ['encrypt', 'cipher', 'seal', 'protect'],
  ['validate', 'verify', 'check', 'ensure', 'confirm'],
  ['sync', 'synchronize', 'reconcile', 'align'],
  ['schedule', 'plan', 'queue', 'arrange'],
  ['search', 'find', 'query', 'lookup', 'scan'],
  ['notify', 'alert', 'inform', 'ping', 'remind'],
  ['backup', 'archive', 'snapshot', 'dump'],
  ['login', 'authenticate', 'authorize', 'signin'],
  ['config', 'configure', 'settings', 'preferences', 'options'],
  ['compress', 'shrink', 'minify', 'squeeze'],
  ['resize', 'scale', 'thumbnail'],
  ['image', 'photo', 'picture'],
  ['message', 'text', 'chat'],
  ['database', 'db', 'sql', 'postgres', 'mysql'],
  ['file', 'document', 'artifact'],
  ['user', 'person', 'account'],
  ['metric', 'telemetry', 'analytics'],
  ['error', 'failure', 'fault'],
  ['upload', 'attach'],
];

const SEMANTIC_CANONICAL = new Map<string, string>();
for (const group of SEMANTIC_GROUPS) {
  const canonical = group[0];
  for (const token of group) {
    if (!SEMANTIC_CANONICAL.has(token)) {
      SEMANTIC_CANONICAL.set(token, canonical);
    }
  }
}

function tokenizeSemantic(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9_]+/)
    .filter((token) => token.length >= 2)
    .slice(0, 512);
}

function expandSemanticTokens(tokens: readonly string[]): string[] {
  const expanded: string[] = [];
  for (const token of tokens) {
    expanded.push(token);
    const canonical = SEMANTIC_CANONICAL.get(token);
    if (canonical && canonical !== token) {
      expanded.push(canonical);
    }
    if (token.length >= 5) {
      for (let i = 0; i + 3 <= token.length; i += 1) {
        expanded.push(token.slice(i, i + 3));
      }
    }
  }
  return expanded;
}

function semanticTokenMatches(token: string, capabilityTokens: ReadonlySet<string>): boolean {
  if (capabilityTokens.has(token)) return true;
  const canonical = SEMANTIC_CANONICAL.get(token);
  return canonical !== undefined && capabilityTokens.has(canonical);
}

function buildDeltaArtifactSource(
  deltaId: string,
  intent: IntentPrimitive,
  compensationPlan: readonly CompensationStep[],
): string {
  const manifest = JSON.stringify(
    {
      id: deltaId,
      action: intent.action,
      target: intent.target,
      constraints: intent.constraints,
      effects: compensationPlan.map((step) => ({ kind: step.kind, inverse: step.inverse })),
    },
    null,
    2,
  );

  return [
    '"use strict";',
    `const DELTA_MANIFEST = ${manifest};`,
    'function run(context) {',
    '  if (!context || typeof context !== "object") {',
    '    return { ok: false, reason: "missing execution context" };',
    '  }',
    '  const incoming = context.intent || context;',
    '  if (incoming.action !== DELTA_MANIFEST.action || incoming.target !== DELTA_MANIFEST.target) {',
    '    return { ok: false, reason: "intent contract mismatch" };',
    '  }',
    '  if (typeof process !== "undefined" || typeof require !== "undefined" || typeof fetch !== "undefined") {',
    '    return { ok: false, reason: "sandbox containment breach: ambient runtime visible" };',
    '  }',
    '  const steps = DELTA_MANIFEST.effects;',
    '  if (!Array.isArray(steps) || steps.length === 0) {',
    '    return { ok: false, reason: "compensation plan missing inside artifact" };',
    '  }',
    '  for (const step of steps) {',
    '    if (!step || typeof step.kind !== "string" || !step.kind || typeof step.inverse !== "string" || !step.inverse) {',
    '      return { ok: false, reason: "invalid compensation step inside artifact" };',
    '    }',
    '  }',
    '  return { ok: true, action: DELTA_MANIFEST.action, target: DELTA_MANIFEST.target, compensatedEffects: steps.length };',
    '}',
    'globalThis.__synthesizedDelta = { manifest: DELTA_MANIFEST, run: run };',
  ].join('\n');
}

export class CatalogIntentResolver {
  private readonly sandboxRunner?: CatalogIntentResolverOptions['sandboxRunner'];
  private readonly minExactMatchScore: number;
  private readonly embeddingService: LocalEmbeddingService;
  private readonly reputations = new Map<string, CapabilityReputation>();

  constructor(options: CatalogIntentResolverOptions = {}) {
    this.sandboxRunner = options.sandboxRunner;
    this.minExactMatchScore = options.minExactMatchScore ?? 0.6;
    this.embeddingService = options.embeddingService ?? new LocalEmbeddingService();
  }

  public decomposeIntent(prompt: string): IntentPrimitive {
    const raw = String(prompt || '').trim();
    if (!raw) {
      return {
        rawIntent: '',
        action: '',
        target: '',
        constraints: [],
        requiredEffects: [],
      };
    }

    const tokens = raw
      .toLowerCase()
      .split(/[\s,.;:!?]+/)
      .filter((t) => t.length > 1);

    const action = tokens[0] ?? 'execute';
    const remaining = tokens.slice(1);
    const target = remaining.slice(0, 3).join('-') || 'general';

    const constraintCandidates = ['local', 'remote', 'fast', 'secure', 'encrypted', 'readonly'];
    const constraints: string[] = [];
    for (const t of tokens) {
      const match = constraintCandidates.find((c) => t === c || t.startsWith(c) || c.startsWith(t));
      if (match && !constraints.includes(match)) {
        constraints.push(match);
      }
    }

    return {
      rawIntent: raw,
      action,
      target,
      constraints,
      requiredEffects: [action],
    };
  }

  public resolveIntent(
    prompt: string,
    capabilities: readonly ZavorthCatalogEntry[],
  ): IntentResolutionResult {
    const intent = this.decomposeIntent(prompt);
    if (!intent.rawIntent) {
      return {
        intent,
        isExactMatch: false,
        candidates: [],
        deltaSynthesisRequired: false,
        missingRequirements: [],
      };
    }

    const candidates: IntentMatchCandidate[] = [];
    const queryTokensRaw = tokenizeSemantic(intent.rawIntent).filter((t) => t.length > 2);
    const queryVector = this.embeddingService.embedSync(
      expandSemanticTokens(tokenizeSemantic(intent.rawIntent)).join(' '),
    );

    for (const cap of capabilities) {
      const rep = this.reputations.get(cap.id);
      const repMultiplier = rep ? Math.max(0.2, Math.min(1.2, rep.score)) : 1.0;

      const capabilityText = [
        cap.name,
        cap.description,
        ...cap.tags,
        ...cap.effects.map((e) => `${e.kind} ${e.inverse ?? ''}`),
        ...cap.blastRadius,
      ].join(' ');

      const capabilityTokens = tokenizeSemantic(capabilityText);
      const capabilityTokenSet = new Set(expandSemanticTokens(capabilityTokens));
      const capVector = this.embeddingService.embedSync(expandSemanticTokens(capabilityTokens).join(' '));
      const semanticScore = queryVector && capVector ? computeCosineSimilarity(queryVector, capVector) : 0;

      const matchedTokens: string[] = [];
      const missingTokens: string[] = [];

      const capLower = capabilityText.toLowerCase();

      for (const tok of queryTokensRaw) {
        if (semanticTokenMatches(tok, capabilityTokenSet) || capLower.includes(tok)) {
          matchedTokens.push(tok);
        } else {
          missingTokens.push(tok);
        }
      }

      const coverage = queryTokensRaw.length > 0 ? matchedTokens.length / queryTokensRaw.length : 0;
      const hasSemanticVectors = Boolean(queryVector && capVector);
      const blendedScore = hasSemanticVectors
        ? Math.min(1.0, 0.6 * semanticScore + 0.4 * coverage)
        : coverage;
      const finalScore = Math.min(1.0, blendedScore * repMultiplier);

      const matchedParts: string[] = [];
      const missingParts: string[] = [];

      if (matchedTokens.length > 0) {
        matchedParts.push(`Matches semantic coverage for [${matchedTokens.join(', ')}]`);
      }
      if (missingTokens.length > 0) {
        missingParts.push(`Missing intent elements [${missingTokens.join(', ')}]`);
      }

      const explanation =
        finalScore >= this.minExactMatchScore
          ? `High confidence semantic resolution for "${intent.rawIntent}" (${(finalScore * 100).toFixed(0)}%).`
          : `Partial semantic coverage (${(finalScore * 100).toFixed(0)}%): covers [${matchedTokens.join(', ')}], missing [${missingTokens.join(', ')}].`;

      candidates.push({
        capability: cap,
        score: finalScore,
        matchedParts,
        missingParts,
        explanation,
      });
    }

    candidates.sort((a, b) => b.score - a.score);

    const top = candidates[0];
    const isExact = top ? top.score >= this.minExactMatchScore : false;
    const deltaRequired = !isExact;
    const missingRequirements = top ? top.missingParts : [intent.rawIntent];

    return {
      intent,
      isExactMatch: isExact,
      topCandidate: top,
      candidates: candidates.slice(0, 5),
      deltaSynthesisRequired: deltaRequired,
      missingRequirements,
    };
  }

  public async synthesizeDelta(input: DeltaSynthesisInput): Promise<DeltaSynthesisResult> {
    if (!input.operatorConsent) {
      return {
        canonized: false,
        reason: 'Synthesis aborted: operator consent is mandatory before synthesizing capability delta.',
      };
    }

    if (!input.executeInSandboxFirst) {
      return {
        canonized: false,
        reason: 'Security violation: synthesized capabilities must execute in sandbox before canonization.',
      };
    }

    if (!input.compensationPlan || input.compensationPlan.length === 0) {
      return {
        canonized: false,
        reason: 'Resilience violation: mandatory compensation plan missing for synthesized capability.',
      };
    }

    for (const step of input.compensationPlan) {
      if (!step.kind?.trim() || !step.inverse?.trim()) {
        return {
          canonized: false,
          reason: 'Resilience violation: invalid compensation step without declared inverse action.',
        };
      }
    }

    const deltaId = `synth-delta-${input.intent.action}-${crypto.randomBytes(4).toString('hex')}`;
    const artifactSource = buildDeltaArtifactSource(deltaId, input.intent, input.compensationPlan);
    const contentHash = computeContentHash(artifactSource);

    const synthesizedEntry: ZavorthCatalogEntry = {
      id: deltaId,
      name: `Synthesized: ${input.intent.rawIntent}`,
      description: `Delta synthesized for action "${input.intent.action}" target "${input.intent.target}"`,
      source: 'synthesized://local/delta',
      kind: 'skill',
      version: '0.1.0',
      contentHash,
      permissions: ['fs_write', 'network_outbound'],
      secrets: [],
      blastRadius: ['fs_write'],
      compat: ['zavorth>=1.0'],
      effects: input.compensationPlan.map((s) => ({ kind: s.kind, inverse: s.inverse })),
      lane: 'experimental',
      tier: 'probation',
      tags: ['synthesized', 'delta', input.intent.action],
    };

    let sandboxPassed = false;
    let logs = '';

    if (this.sandboxRunner) {
      try {
        const trial = await this.sandboxRunner(synthesizedEntry, input.compensationPlan);
        sandboxPassed = trial.ok;
        logs = trial.logs;
      } catch (err: unknown) {
        sandboxPassed = false;
        logs = `Custom sandbox runner threw: ${err instanceof Error ? err.message : String(err)}`;
      }
    } else {
      try {
        const vmContext = vm.createContext({}) as vm.Context & Record<string, unknown>;
        new vm.Script(artifactSource, { filename: `${deltaId}.artifact.js` }).runInContext(vmContext, {
          timeout: 1000,
        });
        const intentLiteral = JSON.stringify(input.intent);
        new vm.Script(
          `globalThis.__hostResult = JSON.stringify(__synthesizedDelta.run(${intentLiteral}));`,
        ).runInContext(vmContext, { timeout: 1000 });

        const rawResult = vmContext.__hostResult;
        if (typeof rawResult !== 'string') {
          sandboxPassed = false;
          logs = 'Sandbox artifact execution produced no result payload.';
        } else {
          const parsed = JSON.parse(rawResult) as {
            ok?: boolean;
            action?: string;
            target?: string;
            compensatedEffects?: number;
          };
          const artifactValid =
            parsed.ok === true &&
            parsed.action === input.intent.action &&
            parsed.target === input.intent.target &&
            parsed.compensatedEffects === input.compensationPlan.length;
          if (artifactValid) {
            sandboxPassed = true;
            logs = `Isolated node:vm sandbox trial executed safely; synthesized artifact "${deltaId}" validated in-context (compensation steps: ${input.compensationPlan.length}).`;
          } else {
            sandboxPassed = false;
            logs = `Sandbox artifact validation failed: ${rawResult}`;
          }
        }
      } catch (err: unknown) {
        sandboxPassed = false;
        logs = `Isolated sandbox error: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    if (!sandboxPassed) {
      return {
        canonized: false,
        synthesizedArtifactSource: artifactSource,
        sandboxExecutionReceipt: {
          sandboxPassed: false,
          executionId: `trial-${crypto.randomUUID()}`,
          logs,
        },
        reason: `Sandbox verification failed: ${logs}`,
      };
    }

    return {
      synthesizedEntry,
      synthesizedArtifactSource: artifactSource,
      sandboxExecutionReceipt: {
        sandboxPassed: true,
        executionId: `trial-${crypto.randomUUID()}`,
        logs,
      },
      canonized: true,
      reason: 'Delta capability synthesized and validated in sandbox. Registered to private user catalog.',
    };
  }

  public recordOutcome(feedback: OutcomeFeedback): void {
    let rep = this.reputations.get(feedback.capabilityId);
    if (!rep) {
      rep = {
        capabilityId: feedback.capabilityId,
        score: 1.0,
        totalRuns: 0,
        successCount: 0,
        consecutiveFailures: 0,
      };
      this.reputations.set(feedback.capabilityId, rep);
    }

    rep.totalRuns += 1;
    if (feedback.success) {
      rep.successCount += 1;
      rep.consecutiveFailures = 0;
      rep.score = Math.min(1.2, rep.score + 0.05);
    } else {
      rep.consecutiveFailures += 1;
      const penalty = rep.consecutiveFailures >= 3 ? 0.3 : 0.1;
      rep.score = Math.max(0.1, rep.score - penalty);
    }
  }

  public getReputation(capabilityId: string): CapabilityReputation {
    return (
      this.reputations.get(capabilityId) ?? {
        capabilityId,
        score: 1.0,
        totalRuns: 0,
        successCount: 0,
        consecutiveFailures: 0,
      }
    );
  }
}
