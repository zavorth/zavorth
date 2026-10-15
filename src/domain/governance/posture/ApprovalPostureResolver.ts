import {
  APPROVAL_POSTURE_CONTRACT_VERSION,
  ALWAYS_BLOCKED_TOOL_IDENTIFIERS,
  ALWAYS_BLOCKED_TOOL_PATTERNS,
  type ApprovalPostureActiveLease,
  type ApprovalPostureDelegationCard,
  type ApprovalPostureDecision,
  type ApprovalPostureEvaluationInput,
  type ApprovalPostureEvaluationResult,
  type ApprovalPostureRiskLevel,
  type ApprovalPostureSource,
} from './ApprovalPostureContract.js';
import { evaluateDelegationLineage } from './DelegationLineagePolicy.js';

function normalizeToolName(value: string): string {
  return String(value || '').trim().toLowerCase();
}

function matchesCapabilityPattern(tool: string, pattern: string): boolean {
  const normTool = normalizeToolName(tool);
  const normPattern = normalizeToolName(pattern);
  if (normPattern === '*' || normPattern === normTool) {
    return true;
  }
  if (normPattern.endsWith('.*')) {
    const prefix = normPattern.slice(0, -2);
    return normTool.startsWith(prefix) || normTool.startsWith(`${prefix}.`);
  }
  if (normPattern.endsWith('*')) {
    const prefix = normPattern.slice(0, -1);
    return normTool.startsWith(prefix);
  }
  return false;
}

function matchesAnyPattern(tool: string, aliases: string[], patterns: readonly string[] | string[]): boolean {
  const candidates = [tool, ...aliases];
  for (const candidate of candidates) {
    for (const pattern of patterns) {
      if (matchesCapabilityPattern(candidate, pattern)) {
        return true;
      }
    }
  }
  return false;
}

function isAlwaysBlocked(toolName: string, aliases: string[], riskLevel: ApprovalPostureRiskLevel): boolean {
  if (riskLevel === 'critical') {
    return true;
  }
  const normName = normalizeToolName(toolName);
  if (ALWAYS_BLOCKED_TOOL_IDENTIFIERS.has(normName)) {
    return true;
  }
  for (const alias of aliases) {
    if (ALWAYS_BLOCKED_TOOL_IDENTIFIERS.has(normalizeToolName(alias))) {
      return true;
    }
  }
  return matchesAnyPattern(toolName, aliases, ALWAYS_BLOCKED_TOOL_PATTERNS);
}

function isLeaseValid(
  lease: ApprovalPostureActiveLease | null | undefined,
  toolName: string,
  aliases: string[],
  currentTimeIso: string,
): boolean {
  if (!lease || lease.revokedAt) {
    return false;
  }
  const now = new Date(currentTimeIso).getTime();
  const expires = new Date(lease.expiresAt).getTime();
  if (Number.isNaN(expires) || expires <= now) {
    return false;
  }
  const targetTool = normalizeToolName(lease.toolQualifiedName);
  if (targetTool === '*' || targetTool === normalizeToolName(toolName)) {
    return true;
  }
  return aliases.some((alias) => normalizeToolName(alias) === targetTool);
}

function generateReceiptId(toolName: string, timestampIso: string): string {
  const randomSuffix = Math.random().toString(36).substring(2, 9);
  const cleanStamp = timestampIso.replace(/[:.]/g, '-');
  return `receipt-posture-${cleanStamp}-${normalizeToolName(toolName).slice(0, 16)}-${randomSuffix}`;
}

/**
 * Pure, deterministic domain service that resolves approval posture for tool execution.
 * Enforces the 7 fail-closed invariant rules without any I/O or network dependencies.
 */
export class ApprovalPostureResolver {
  public static resolve(input: ApprovalPostureEvaluationInput): ApprovalPostureEvaluationResult {
    const generatedAt = input.currentTimeIso || new Date().toISOString();
    const toolName = String(input.toolName || '').trim();
    const aliases = (input.toolAliases || []).map((alias) => String(alias).trim());
    const riskLevel: ApprovalPostureRiskLevel = input.riskLevel || 'unknown';
    const receiptId = generateReceiptId(toolName, generatedAt);

    // Rule 1: Inviolable ALWAYS_BLOCKED invariant (Critical safety boundary)
    if (isAlwaysBlocked(toolName, aliases, riskLevel)) {
      return {
        contractVersion: APPROVAL_POSTURE_CONTRACT_VERSION,
        toolName,
        decision: 'blocked',
        reason: 'Execution strictly prohibited by inviolable security policy (ALWAYS_BLOCKED).',
        source: 'always_blocked',
        riskLevel,
        receiptId,
        generatedAt,
        lease: null,
      };
    }

    if (input.profile?.deniedCapabilities && matchesAnyPattern(toolName, aliases, input.profile.deniedCapabilities)) {
      return {
        contractVersion: APPROVAL_POSTURE_CONTRACT_VERSION,
        toolName,
        decision: 'blocked',
        reason: `Tool "${toolName}" is explicitly denied by active profile (${input.profile.profileId}).`,
        source: 'always_blocked',
        riskLevel,
        receiptId,
        generatedAt,
        lease: null,
      };
    }

    // Rule 2: Active User Lease / Scoped Temporary Grant
    if (isLeaseValid(input.activeLease, toolName, aliases, generatedAt)) {
      const lease = input.activeLease!;
      return {
        contractVersion: APPROVAL_POSTURE_CONTRACT_VERSION,
        toolName,
        decision: 'allow',
        reason: `Authorized by active temporary user lease (${lease.leaseId}).`,
        source: 'user_lease',
        riskLevel,
        receiptId,
        generatedAt,
        lease: {
          leaseId: lease.leaseId,
          expiresAt: lease.expiresAt,
          durationMs: lease.durationMs,
        },
      };
    }

    // Rule 3: Risk Budget Autopilot Mode
    if (input.riskBudgetMode === 'autopilot' && !input.riskBudgetFrozen) {
      if (riskLevel === 'safe' || riskLevel === 'low') {
        return {
          contractVersion: APPROVAL_POSTURE_CONTRACT_VERSION,
          toolName,
          decision: 'allow',
          reason: 'Authorized automatically under risk-budget autopilot mode for low-risk operation.',
          source: 'autopilot',
          riskLevel,
          receiptId,
          generatedAt,
          lease: null,
        };
      }
    }

    // Rule 4: Active Profile Policy Resolution
    let candidateDecision: ApprovalPostureDecision = 'requires_approval';
    let candidateSource: ApprovalPostureSource = 'fail_closed_default';
    let candidateReason = 'Default policy requires human operator approval.';

    const profile = input.profile;
    if (profile) {
      const isExplicitlyAllowed = profile.allowedCapabilities
        ? matchesAnyPattern(toolName, aliases, profile.allowedCapabilities)
        : false;
      const isExplicitlyApprovalRequired = profile.requireApprovalCapabilities
        ? matchesAnyPattern(toolName, aliases, profile.requireApprovalCapabilities)
        : false;

      if (isExplicitlyAllowed && !isExplicitlyApprovalRequired) {
        candidateDecision = 'allow';
        candidateSource = 'profile_allow';
        candidateReason = `Tool "${toolName}" is explicitly permitted in active profile allow-list.`;
      } else if (isExplicitlyApprovalRequired) {
        candidateDecision = 'requires_approval';
        candidateSource = 'profile_allow';
        candidateReason = `Tool "${toolName}" is explicitly marked for human confirmation in active profile.`;
      } else {
        const mode = profile.approvalMode || 'risk-based';
        if (mode === 'minimal') {
          if (riskLevel === 'safe' || riskLevel === 'low') {
            candidateDecision = 'allow';
            candidateSource = 'profile_risk_based';
            candidateReason = 'Minimal approval mode allows safe/low-risk routine tools automatically.';
          } else {
            candidateDecision = 'requires_approval';
            candidateSource = 'profile_risk_based';
            candidateReason = 'Minimal approval mode requests confirmation for higher-risk actions.';
          }
        } else if (mode === 'risk-based') {
          if (riskLevel === 'safe' || riskLevel === 'low') {
            candidateDecision = 'allow';
            candidateSource = 'profile_risk_based';
            candidateReason = 'Risk-based mode allows low-risk routine tools without prompting.';
          } else {
            candidateDecision = 'requires_approval';
            candidateSource = 'profile_risk_based';
            candidateReason = 'Risk-based mode requires confirmation for medium/high risk tools.';
          }
        } else {
          candidateDecision = 'requires_approval';
          candidateSource = 'fail_closed_default';
          candidateReason = 'Profile approval mode is set to "always"; human operator confirmation required.';
        }
      }
    } else {
      if (riskLevel === 'safe') {
        candidateDecision = 'allow';
        candidateSource = 'profile_risk_based';
        candidateReason = 'Safe read-only operation permitted by baseline policy.';
      }
    }

    // Rule 5: Autonomy Slider Adjustment
    const autonomy = input.autonomyLevel || 'balanced';
    if (autonomy === 'conservative' && candidateDecision === 'allow') {
      if (riskLevel !== 'safe') {
        candidateDecision = 'requires_approval';
        candidateSource = 'autonomy_slider';
        candidateReason = 'Conservative autonomy slider restricts automatic execution to purely safe operations.';
      }
    } else if ((autonomy === 'advanced' || autonomy === 'owner') && candidateDecision === 'requires_approval') {
      if (riskLevel === 'safe' || riskLevel === 'low') {
        candidateDecision = 'allow';
        candidateSource = 'autonomy_slider';
        candidateReason = 'Elevated autonomy slider level permits routine diagnostic and dry-run execution.';
      }
    }

    // Rule 6: Agentic Delegation Lineage Attenuation
    // The real delegation chain (root first, acting agent last) replaces the
    // rigid agent-kind enum. A child link may only restrict or keep the
    // attenuated subset of its parent; amplification or an out-of-subset
    // capability never yields `allow` — it degrades to `requires_approval`
    // with a delegation-of-mandate card the caller must register on an
    // approval spine (fail-closed, no dry veto).
    let delegationCard: ApprovalPostureDelegationCard | null = null;
    const lineage = input.agentLineage || null;
    if (lineage && lineage.length > 0) {
      const lineageEvaluation = evaluateDelegationLineage({
        lineage,
        capability: toolName,
        capabilityAliases: aliases,
      });
      if (!lineageEvaluation.withinScope) {
        delegationCard = lineageEvaluation.card;
        candidateDecision = 'requires_approval';
        candidateSource = 'delegation_lineage';
        candidateReason = `${lineageEvaluation.reason} Human delegation card required.`;
      }
    }

    // Rule 7: Effort Cost Degradation
    if (candidateDecision === 'allow') {
      const estimated = input.estimatedCostCents;
      const ceiling = input.effortApprovalAboveCents;
      if (typeof estimated === 'number' && typeof ceiling === 'number' && estimated > ceiling) {
        candidateDecision = 'requires_approval';
        candidateSource = 'effort_ceiling';
        candidateReason = `Estimated cost (${estimated}¢) exceeds effort approval ceiling (${ceiling}¢).`;
      }
    }

    return {
      contractVersion: APPROVAL_POSTURE_CONTRACT_VERSION,
      toolName,
      decision: candidateDecision,
      reason: candidateReason,
      source: candidateSource,
      riskLevel,
      receiptId,
      generatedAt,
      lease: null,
      delegationCard,
    };
  }
}
