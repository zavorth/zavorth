/**
 * Call-a-call resource bounds enforcement for plan approval envelopes.
 *
 * Every tool call routed through the executor is checked against the signed
 * resource bounds (ADR C) carried by its approval envelope: directory-glob
 * containment, capability-tag containment and the numeric call quota. The
 * tiniest deviation from the approved bounds fails closed immediately,
 * records the violation in the proof ledger and emits a new specific
 * approval card for the deviating call.
 *
 * Envelopes without signed resource bounds are left to the legacy
 * approval/policy machinery — bounds only ever constrain, never relax — so
 * existing behavior is preserved. The drift sinks default to the existing
 * approval-presentation and proof-ledger infrastructure; both are lazy so
 * clean calls pay nothing and tests can inject mocks at the boundary.
 */

import type { ApprovalPresentationCard } from '../../../../contracts/approval/ApprovalPresentationContract.js';
import type { ProofEvent } from '../../../../contracts/proof/ProofLedgerContract.js';
import { ApprovalPresentationService, type LooseApprovalRequestInput } from '../../../governance/infrastructure/approvals/ApprovalPresentationService.js';
import {
  describeToolResourceBounds,
  extractToolSecurityApprovalEnvelope,
  readToolApprovalEnvelope,
  verifyToolSecurityApprovalEnvelopeIntegrity,
  type ToolResourceBounds,
  type ToolSecurityApprovalEnvelope,
  type ToolSecurityBatchApprovalEnvelope,
} from '../../../security/ToolApprovalEnvelope.js';
import { ProofLedgerService, type ProofEventAppendInput } from '../proof/ProofLedgerService.js';
import { logger } from '../../../../logger.js';

/** Arg keys whose string values are treated as filesystem targets. */
const PATH_LIKE_ARG_KEY = /^(?:path|paths|file|files|filePath|file_path|target_file|targetFile|target|dir|directory|workspace|root|basePath|base_path)$/i;

export type PlanResourceBoundsRule =
  | 'bounds-envelope-signature-invalid'
  | 'approval-expired'
  | 'bounds-tool-not-in-plan'
  | 'bounds-capability-not-authorized'
  | 'bounds-path-outside-approved-globs'
  | 'bounds-call-cap-exhausted';

export type PlanResourceBoundsViolation = {
  rule: PlanResourceBoundsRule;
  toolName: string;
  detail: string;
};

export type PlanResourceBoundsDecision = {
  ok: boolean;
  reason: string;
  violation: PlanResourceBoundsViolation | null;
};

export type PlanResourceBoundsGateDeps = {
  now?: () => Date;
  /** Overrides the drift approval-card sink (defaults to ApprovalPresentationService). */
  cardPresenter?: { fromLooseRequest: (input: LooseApprovalRequestInput) => ApprovalPresentationCard } | null;
  /** Overrides the drift proof-ledger sink (defaults to an in-memory ProofLedgerService). */
  proofLedger?: { append: (input: ProofEventAppendInput) => ProofEvent } | null;
};

/** True when the candidate path is contained in at least one allowed glob. */
export function isPathWithinGlobs(candidatePath: string, globs: readonly string[]): boolean {
  const candidate = normalizePathForMatch(candidatePath);
  if (!candidate) {
    return false;
  }
  return globs.some((glob) => globContainsPath(normalizePathForMatch(glob), candidate));
}

/** Collects path-like string values from the call args (root level only). */
export function collectPathLikeArgValues(args: Record<string, unknown>): string[] {
  const paths: string[] = [];
  for (const [key, value] of Object.entries(args)) {
    if (!PATH_LIKE_ARG_KEY.test(key)) {
      continue;
    }
    if (typeof value === 'string') {
      paths.push(value);
      continue;
    }
    if (Array.isArray(value)) {
      paths.push(...value.filter((entry): entry is string => typeof entry === 'string'));
    }
  }
  return paths;
}

export class ToolPlanResourceBoundsGate {
  private readonly now: () => Date;
  private readonly injectedCardPresenter: { fromLooseRequest: (input: LooseApprovalRequestInput) => ApprovalPresentationCard } | null;
  private readonly injectedProofLedger: { append: (input: ProofEventAppendInput) => ProofEvent } | null;
  private readonly callCounts = new Map<string, number>();
  private lazyCardPresenter: { fromLooseRequest: (input: LooseApprovalRequestInput) => ApprovalPresentationCard } | null = null;
  private lazyProofLedger: { append: (input: ProofEventAppendInput) => ProofEvent } | null = null;

  public constructor(deps: PlanResourceBoundsGateDeps = {}) {
    this.now = deps.now ?? (() => new Date());
    this.injectedCardPresenter = deps.cardPresenter ?? null;
    this.injectedProofLedger = deps.proofLedger ?? null;
  }

  public resetForTests(): void {
    this.callCounts.clear();
  }

  /**
   * Validates one plan call against the envelope's signed resource bounds.
   * Passes through when no bounds-bearing envelope is attached: the legacy
   * approval and policy machinery keeps governing those calls.
   */
  public authorizeCall(input: {
    toolName: string;
    args: Record<string, unknown>;
    metadata: Record<string, unknown>;
    capabilityTags: readonly string[];
  }): PlanResourceBoundsDecision {
    const envelopeValue = extractToolSecurityApprovalEnvelope(input.args, input.metadata);
    if (!envelopeValue) {
      return passDecision('no-bounds-envelope');
    }
    const envelope = readToolApprovalEnvelope(envelopeValue);
    if (!envelope) {
      return passDecision('envelope-without-resource-bounds');
    }
    const bounds = describeToolResourceBounds(envelope);
    if (!bounds) {
      return passDecision('envelope-without-resource-bounds');
    }

    const integrity = verifyToolSecurityApprovalEnvelopeIntegrity({ envelope });
    if (!integrity.ok) {
      return this.failDecision(envelope, bounds, input, 'bounds-envelope-signature-invalid', 'the envelope signature did not verify');
    }

    const expiresAtMs = envelope.expiresAt ? Date.parse(envelope.expiresAt) : null;
    if (expiresAtMs !== null && (!Number.isFinite(expiresAtMs) || expiresAtMs < this.now().getTime())) {
      this.callCounts.delete(counterKeyFor(envelope));
      return this.failDecision(envelope, bounds, input, 'approval-expired', `envelope expired at ${envelope.expiresAt}`);
    }

    if (isBatchEnvelope(envelope) && !envelope.allowedToolNames.includes(normalizeToolName(input.toolName))) {
      return this.failDecision(envelope, bounds, input, 'bounds-tool-not-in-plan', `tool "${input.toolName}" is not part of the approved plan`);
    }

    const unauthorizedTag = firstUnauthorizedCapabilityTag(input.capabilityTags, bounds);
    if (unauthorizedTag) {
      return this.failDecision(envelope, bounds, input, 'bounds-capability-not-authorized', `capability "${unauthorizedTag}" is outside the approved scope`);
    }

    const offendingPath = firstPathOutsideGlobs(input.args, bounds.allowedDirectoryGlobs);
    if (offendingPath) {
      return this.failDecision(envelope, bounds, input, 'bounds-path-outside-approved-globs', `path "${offendingPath}" is outside the approved directory globs`);
    }

    const counterKey = counterKeyFor(envelope);
    const callsUsed = this.callCounts.get(counterKey) ?? 0;
    if (callsUsed + 1 > bounds.callCap) {
      return this.failDecision(envelope, bounds, input, 'bounds-call-cap-exhausted', `call ${callsUsed + 1} exceeds the approved cap of ${bounds.callCap}`);
    }
    this.callCounts.set(counterKey, callsUsed + 1);

    return passDecision('call-within-bounds');
  }

  private failDecision(
    envelope: ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope,
    bounds: ToolResourceBounds,
    input: { toolName: string; metadata: Record<string, unknown> },
    rule: PlanResourceBoundsRule,
    detail: string,
  ): PlanResourceBoundsDecision {
    this.recordDrift(envelope, bounds, input, rule, detail);
    return {
      ok: false,
      reason: rule,
      violation: {
        rule,
        toolName: input.toolName,
        detail,
      },
    };
  }

  /**
   * Records the drift in the proof ledger and emits the specific approval
   * card for the deviating call. Observability failures must never soften
   * the fail-closed denial, so both sinks are guarded.
   */
  private recordDrift(
    envelope: ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope,
    bounds: ToolResourceBounds,
    input: { toolName: string; metadata: Record<string, unknown> },
    rule: PlanResourceBoundsRule,
    detail: string,
  ): void {
    let proofEventId: string | null = null;
    const ledger = this.resolveProofLedger();
    if (ledger) {
      try {
        const event = ledger.append({
          runId: null,
          kind: 'approval',
          surface: 'tool-executor',
          title: `Plan resource bounds violation: ${rule}`,
          summary: `Tool "${input.toolName}" deviated from the signed plan resource bounds. ${detail}`,
          status: 'pending',
          riskLevel: 'high',
          approvalId: envelope.approvalId,
          artifacts: [],
          source: 'plan-resource-bounds-gate',
          metadata: {
            violationRule: rule,
            toolName: input.toolName,
            boundsCallCap: bounds.callCap,
            boundsAllowedCapabilityTags: [...bounds.allowedCapabilityTags],
            envelopeIssuedAt: envelope.issuedAt,
            envelopeExpiresAt: envelope.expiresAt,
          },
        });
        proofEventId = event.id;
      } catch (error) { logger.debug('A ledger failure must not soften the fail-closed denial.', error); }
    }

    const presenter = this.resolveCardPresenter();
    if (presenter) {
      try {
        presenter.fromLooseRequest({
          title: `Approve out-of-bounds tool call: ${input.toolName}`,
          summary: `Plan resource bounds violation (${rule}): ${detail}. A specific approval is required before this deviation can run.`,
          risk: 'high',
          stage: 'pending',
          status: 'pending',
          surface: 'tool-executor',
          toolName: input.toolName,
          metadata: {
            boundsViolation: rule,
            boundsCallCap: bounds.callCap,
            boundsAllowedCapabilityTags: [...bounds.allowedCapabilityTags],
            ...(proofEventId ? { proofEventId } : {}),
          },
        });
      } catch (error) { logger.debug('A card sink failure must not soften the fail-closed denial.', error); }
    }
  }

  private resolveCardPresenter(): { fromLooseRequest: (input: LooseApprovalRequestInput) => ApprovalPresentationCard } {
    if (this.injectedCardPresenter) {
      return this.injectedCardPresenter;
    }
    this.lazyCardPresenter ??= new ApprovalPresentationService({ now: this.now });
    return this.lazyCardPresenter;
  }

  private resolveProofLedger(): { append: (input: ProofEventAppendInput) => ProofEvent } {
    if (this.injectedProofLedger) {
      return this.injectedProofLedger;
    }
    this.lazyProofLedger ??= new ProofLedgerService({ now: this.now });
    return this.lazyProofLedger;
  }
}

function passDecision(reason: string): PlanResourceBoundsDecision {
  return { ok: true, reason, violation: null };
}

function normalizeToolName(value: string): string {
  return String(value || '').trim().toLowerCase();
}

function isBatchEnvelope(
  envelope: ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope,
): envelope is ToolSecurityBatchApprovalEnvelope {
  return 'allowedToolNames' in envelope && Array.isArray(envelope.allowedToolNames) && envelope.allowedToolNames.length > 0;
}

function firstUnauthorizedCapabilityTag(capabilityTags: readonly string[], bounds: ToolResourceBounds): string | null {
  for (const rawTag of capabilityTags) {
    const tag = normalizeToolName(rawTag);
    if (!tag) {
      continue;
    }
    if (!bounds.allowedCapabilityTags.some((allowed) => normalizeToolName(allowed) === tag)) {
      return tag;
    }
  }
  return null;
}

function firstPathOutsideGlobs(args: Record<string, unknown>, globs: readonly string[]): string | null {
  for (const candidatePath of collectPathLikeArgValues(args)) {
    if (!isPathWithinGlobs(candidatePath, globs)) {
      return candidatePath;
    }
  }
  return null;
}

function counterKeyFor(envelope: ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope): string {
  return `${envelope.approvalId || 'anonymous'}:${envelope.signature}`;
}

function normalizePathForMatch(value: string): string {
  return String(value || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function globContainsPath(glob: string, candidate: string): boolean {
  if (!glob) {
    return false;
  }
  if (globToRegExp(glob).test(candidate)) {
    return true;
  }
  // A literal directory glob authorizes the directory itself and descendants.
  if (!glob.includes('*') && !glob.includes('?')) {
    return candidate === glob || candidate.startsWith(`${glob}/`);
  }
  // `root/**` also authorizes the bare root directory (e.g. the workspace).
  if (glob.endsWith('/**')) {
    return candidate === glob.slice(0, -3);
  }
  return false;
}

function globToRegExp(glob: string): RegExp {
  let pattern = '';
  let index = 0;
  while (index < glob.length) {
    const char = glob[index];
    if (char === '*') {
      if (glob[index + 1] === '*') {
        // `**` spans directory separators.
        pattern += '.*';
        index += 2;
        if (glob[index] === '/') {
          index += 1;
        }
        continue;
      }
      pattern += '[^/]*';
      index += 1;
      continue;
    }
    if (char === '?') {
      pattern += '[^/]';
      index += 1;
      continue;
    }
    pattern += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    index += 1;
  }
  return new RegExp(`^${pattern}$`);
}
