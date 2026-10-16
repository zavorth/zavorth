import type { UniversalAgentRequest, UniversalAgentRun } from './UniversalAgentRuntimeTypes.js';
import { CanonicalSkillLoader, type SkillMetadata } from '../../../../domain/ecosystem/skills/CanonicalSkillLoader.js';
import type { SkillSelection } from '../../../../domain/ecosystem/skills/SkillRouter.js';
import { UniversalSkillBridgeRuntimeService } from '../../../../domain/ecosystem/skills/UniversalSkillBridgeRuntimeService.js';
import {
  getUnifiedApprovalHarness,
  type UnifiedApprovalHarnessService,
} from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { LocalEmbeddingService } from '../../../../domain/memory/infrastructure/embeddings/LocalEmbeddingService.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
import {
  cosineSimilarity,
  type SemanticEmbedder,
} from '../../../../shared/runtime/agent/tools/SemanticIntentMatcher.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export type AgentRunAutomaticSkillInvocationSnapshot = {
  contractVersion: 'agent-run-automatic-skill-invocation/1';
  source: 'AgentRunAutomaticSkillInvocationService';
  generatedAt: string;
  status: 'selected' | 'skipped' | 'blocked' | 'failed';
  selectedSkillName: string | null;
  supportSkillName: string | null;
  /** Live executions only (F4). Legacy persisted snapshots may still carry 'dry-run'. */
  mode: 'live' | 'dry-run';
  bridgeStatus: string | null;
  receiptIds: string[];
  promptEnvelopeText: string | null;
  rawSecretsSerialized: false;
  reason: string;
  skillCount: number;
};

/**
 * Semantic affinity floor for auto-selection — mirrors the canonical
 * capability-discovery threshold (F2) so tool and skill selection share one
 * semantic contract.
 */
export const AUTO_SKILL_SEMANTIC_THRESHOLD = 0.04;

type SkillSelector = (requestText: string, skills: SkillMetadata[]) => Promise<SkillSelection>;

type ApplyInput = {
  run: UniversalAgentRun;
  request: UniversalAgentRequest;
};

type Runtime = {
  now?: () => Date;
  skillLoader?: Pick<CanonicalSkillLoader, 'loadAll'>;
  skillSelector?: SkillSelector;
  skillBridge?: Pick<UniversalSkillBridgeRuntimeService, 'invoke'>;
  approvalHarness?: Pick<UnifiedApprovalHarnessService, 'evaluateAutoApproval'>;
  embedder?: SemanticEmbedder;
};

/** Declarative skill descriptor: name, description, frontmatter aliases and bundle tags. */
function buildSkillDescriptor(skill: SkillMetadata): string {
  return [skill.name, skill.description, ...(skill.aliases || []), ...(skill.bundleTags || [])]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');
}

function normalizePhrase(text: string): string {
  return collapseWhitespace(text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' '))
    .trim();
}

/** Explicit skill id/alias mention scan — declarative short-circuit, same semantics as SkillRouter. */
function findExplicitSkillMentions(userMessage: string, skills: SkillMetadata[]): string[] {
  const normalizedMessage = ` ${normalizePhrase(userMessage)} `;
  const mentions: Array<{ skillName: string; index: number }> = [];
  for (const skill of skills) {
    const aliases = new Set<string>([skill.name, skill.name.replaceAll('-', ' ')]);
    for (const declaredAlias of skill.aliases || []) {
      aliases.add(declaredAlias);
      aliases.add(declaredAlias.replaceAll('-', ' '));
    }
    let bestIndex = Number.POSITIVE_INFINITY;
    for (const alias of aliases) {
      const index = normalizedMessage.indexOf(` ${normalizePhrase(alias)} `);
      if (index !== -1 && index < bestIndex) {
        bestIndex = index;
      }
    }
    if (bestIndex !== Number.POSITIVE_INFINITY) {
      mentions.push({ skillName: skill.name, index: bestIndex });
    }
  }
  mentions.sort((a, b) => a.index - b.index);
  return Array.from(new Set(mentions.map((mention) => mention.skillName)));
}

/**
 * Default declarative skill selector (F4): explicit skill id/alias mentions
 * short-circuit; otherwise selection runs by semantic affinity between the
 * request text and each skill's declared descriptor through the canonical F2
 * embedding pipeline (deterministic offline backend by default). No LLM stub:
 * the null-returning dry router was eliminated.
 */
export function selectSkillsBySemanticAffinity(embedder: SemanticEmbedder): SkillSelector {
  return async (requestText, skills) => {
    const explicit = findExplicitSkillMentions(requestText, skills);
    if (explicit.length > 0) {
      return { primarySkillName: explicit[0] ?? null, supportSkillName: explicit[1] ?? null };
    }
    const requestVector = embedder(requestText);
    if (!requestVector) {
      return { primarySkillName: null, supportSkillName: null };
    }
    let best: { name: string; score: number } | null = null;
    for (const skill of skills) {
      const descriptorVector = embedder(buildSkillDescriptor(skill));
      if (!descriptorVector) continue;
      const score = cosineSimilarity(requestVector, descriptorVector);
      if (score >= AUTO_SKILL_SEMANTIC_THRESHOLD && (!best || score > best.score)) {
        best = { name: skill.name, score };
      }
    }
    return { primarySkillName: best?.name ?? null, supportSkillName: null };
  };
}

export class AgentRunAutomaticSkillInvocationService {
  private readonly now: () => Date;
  private readonly skillLoader: Pick<CanonicalSkillLoader, 'loadAll'>;
  private readonly skillSelector: SkillSelector;
  private readonly skillBridge: Pick<UniversalSkillBridgeRuntimeService, 'invoke'>;
  private readonly approvalHarness: Pick<UnifiedApprovalHarnessService, 'evaluateAutoApproval'>;

  constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.skillLoader = runtime.skillLoader || new CanonicalSkillLoader({ quiet: true });
    const embedder: SemanticEmbedder = runtime.embedder
      || ((text: string) => new LocalEmbeddingService().embedSync(text));
    this.skillSelector = runtime.skillSelector || selectSkillsBySemanticAffinity(embedder);
    this.skillBridge = runtime.skillBridge || new UniversalSkillBridgeRuntimeService({ now: this.now });
    this.approvalHarness = runtime.approvalHarness || getUnifiedApprovalHarness();
  }

  public async apply(input: ApplyInput): Promise<AgentRunAutomaticSkillInvocationSnapshot> {
    const generatedAt = this.now().toISOString();
    const existing = readSnapshot(input.run.metadata.autoSkillInvocation);
    if (existing && (existing.status === 'selected' || existing.status === 'blocked' || existing.status === 'failed')) {
      return existing;
    }

    const skills = this.skillLoader.loadAll({ includeSupportFiles: false, quiet: true });
    if (skills.length === 0) {
      return this.finalizeSnapshot({
        run: input.run,
        generatedAt,
        status: 'skipped',
        selectedSkillName: null,
        supportSkillName: null,
        bridgeStatus: null,
        receiptIds: [],
        promptEnvelopeText: null,
        reason: 'No native skill available for auto-selection.',
        skillCount: 0,
      });
    }

    const selection = await this.skillSelector(input.request.text, skills);
    const selectedSkill = selection.primarySkillName
      ? skills.find((skill) => skill.name === selection.primarySkillName) || null
      : null;

    if (!selectedSkill) {
      return this.finalizeSnapshot({
        run: input.run,
        generatedAt,
        status: 'skipped',
        selectedSkillName: null,
        supportSkillName: selection.supportSkillName || null,
        bridgeStatus: null,
        receiptIds: [],
        promptEnvelopeText: null,
        reason: 'No governed skill matched this turn with enough semantic affinity.',
        skillCount: skills.length,
      });
    }

    // F4 governance invariant: auto-invocation only proceeds when the active
    // workspace mandate (standing grant) covers the skill namespace.
    const governance = this.approvalHarness.evaluateAutoApproval({
      actionName: `skill.invoke:${selectedSkill.name}`,
      riskLevel: 'low',
      sessionId: input.run.sessionId,
    });
    if (!governance.autoApproved) {
      return this.finalizeSnapshot({
        run: input.run,
        generatedAt,
        status: 'blocked',
        selectedSkillName: selectedSkill.name,
        supportSkillName: selection.supportSkillName || null,
        bridgeStatus: 'approval-required',
        receiptIds: [],
        promptEnvelopeText: null,
        reason: `Auto-skill invocation blocked by the UnifiedApprovalHarness: ${governance.reason || 'no active workspace mandate covers this skill.'}`,
        skillCount: skills.length,
      });
    }

    try {
      const bridgeSnapshot = await this.skillBridge.invoke({
        skillName: selectedSkill.name,
        intent: input.request.text,
        mode: 'live',
        channel: input.request.channel,
        sessionId: input.run.sessionId,
        actorId: input.run.userId,
        persistReceipt: true,
      });
      const receiptIds = Array.isArray((bridgeSnapshot as { receipts?: Array<{ id?: string }> }).receipts) ? ((bridgeSnapshot as { receipts?: Array<{ id?: string }> }).receipts || [])
          .map((receipt) => String(receipt?.id || '').trim())
          .filter(Boolean)
        : [];

      const bridgeStatus = normalizeText((bridgeSnapshot as { status?: unknown }).status);
      const blockedByBridge = ['denied', 'not-found', 'approval-required'].includes(bridgeStatus);

      return this.finalizeSnapshot({
        run: input.run,
        generatedAt,
        status: blockedByBridge ? 'blocked' : 'selected',
        selectedSkillName: selectedSkill.name,
        supportSkillName: selection.supportSkillName || null,
        bridgeStatus: bridgeStatus || (blockedByBridge ? 'blocked' : 'selected'),
        receiptIds,
        promptEnvelopeText: blockedByBridge
          ? null
          : normalizeText((bridgeSnapshot as { promptEnvelope?: { text?: unknown } | null }).promptEnvelope?.text) || null,
        reason: blockedByBridge ? `Auto-skill invocation blocked by governed bridge (${bridgeStatus || 'blocked'}).`
          : `Auto-selected governed skill "${selectedSkill.name}" invoked live under the active workspace mandate.`,
        skillCount: skills.length,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      return this.finalizeSnapshot({
        run: input.run,
        generatedAt,
        status: 'failed',
        selectedSkillName: selectedSkill.name,
        supportSkillName: selection.supportSkillName || null,
        bridgeStatus: 'error',
        receiptIds: [],
        promptEnvelopeText: null,
        reason: error instanceof Error ? err.message : String(error),
        skillCount: skills.length,
      });
    }
  }

  private finalizeSnapshot(input: {
    run: UniversalAgentRun;
    generatedAt: string;
    status: AgentRunAutomaticSkillInvocationSnapshot['status'];
    selectedSkillName: string | null;
    supportSkillName: string | null;
    bridgeStatus: string | null;
    receiptIds: string[];
    promptEnvelopeText: string | null;
    reason: string;
    skillCount: number;
  }): AgentRunAutomaticSkillInvocationSnapshot {
    const snapshot: AgentRunAutomaticSkillInvocationSnapshot = {
      contractVersion: 'agent-run-automatic-skill-invocation/1',
      source: 'AgentRunAutomaticSkillInvocationService',
      generatedAt: input.generatedAt,
      status: input.status,
      selectedSkillName: input.selectedSkillName,
      supportSkillName: input.supportSkillName,
      mode: 'live',
      bridgeStatus: input.bridgeStatus,
      receiptIds: input.receiptIds,
      promptEnvelopeText: input.promptEnvelopeText,
      rawSecretsSerialized: false,
      reason: input.reason,
      skillCount: input.skillCount,
    };

    input.run.metadata = {
      ...input.run.metadata,
      autoSkillInvocation: snapshot,
    };

    if (!input.run.events.some((event) => event.kind === 'planning' && event.title === 'Skill auto-selected')) {
      input.run.events.push({
        id: `${input.run.id}:auto-skill`,
        runId: input.run.id,
        kind: 'planning',
        title: 'Skill auto-selected',
        detail: snapshot.reason,
        status: snapshot.status === 'failed' ? 'pending' : 'done',
        createdAt: input.generatedAt,
        metadata: {
          source: snapshot.source,
          contractVersion: snapshot.contractVersion,
          status: snapshot.status,
          selectedSkillName: snapshot.selectedSkillName,
          supportSkillName: snapshot.supportSkillName,
          bridgeStatus: snapshot.bridgeStatus,
          receiptIds: snapshot.receiptIds,
          skillCount: snapshot.skillCount,
          rawSecretsSerialized: false,
        },
      });
    }

    return snapshot;
  }
}

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function readSnapshot(value: unknown): AgentRunAutomaticSkillInvocationSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const status = normalizeStatus(record.status);
  if (!status) {
    return null;
  }
  const legacyMode = String(record.mode || '').trim() === 'dry-run' ? 'dry-run' : 'live';
  return {
    contractVersion: 'agent-run-automatic-skill-invocation/1',
    source: 'AgentRunAutomaticSkillInvocationService',
    generatedAt: String(record.generatedAt || '').trim() || new Date().toISOString(),
    status,
    selectedSkillName: normalizeNullable(record.selectedSkillName),
    supportSkillName: normalizeNullable(record.supportSkillName),
    mode: legacyMode,
    bridgeStatus: normalizeNullable(record.bridgeStatus),
    receiptIds: Array.isArray(record.receiptIds) ? record.receiptIds.map((item) => String(item ?? '').trim()).filter(Boolean) : [],
    promptEnvelopeText: normalizeNullable(record.promptEnvelopeText),
    rawSecretsSerialized: false,
    reason: String(record.reason || '').trim() || 'existing snapshot',
    skillCount: Number.isFinite(Number(record.skillCount)) ? Number(record.skillCount) : 0,
  };
}

function normalizeNullable(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = String(value).trim();
  return text || null;
}

function normalizeStatus(value: unknown): AgentRunAutomaticSkillInvocationSnapshot['status'] | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = String(value).trim();
  if (text === 'selected' || text === 'skipped' || text === 'blocked' || text === 'failed') {
    return text;
  }
  return null;
}
