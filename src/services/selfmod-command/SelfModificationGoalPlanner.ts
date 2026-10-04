import fs from 'fs';
import path from 'path';
import type { ChatMessage, ILlmProvider } from '../../providers/ILlmProvider.js';
import {
  type GoalPlannerResponse,
  type GoalPlannerResult,
} from './SelfModificationCommandTypes.js';
import {
  SelfModificationPathPolicyService,
  type SelfmodPathCheckResult,
  type SelfmodPathTier,
} from './SelfModificationPathPolicyService.js';
import {
  SANDBOX_MARKDOWN_EXTENSIONS,
  SANDBOX_TYPECHECK_EXTENSIONS,
  SANDBOX_YAML_EXTENSIONS,
} from './SelfModificationValidationSandbox.js';
import {
  extractSelfModificationPathFromGoal,
  tryParseSelfModificationJson,
} from './SelfModificationCommandUtils.js';

/**
 * Extension-agnostic goal planner. Candidate paths come from goal semantics
 * (LLM proposal or goal-text heuristic) and are gated exclusively by the
 * self-modification path policy (`pathPolicy.check`): permitted tiers become
 * candidates, blocked paths are reported with the policy reason. The planner
 * keeps no allowlist of its own - neither extensions nor folders.
 */

/** Candidate state after the consultative policy + validator-coverage gate. */
export type SelfmodPlannerCandidateStatus = 'suggested' | 'approval-required';

/** Structured reason when a policy-permitted candidate cannot be auto-validated. */
export type SelfmodPlannerApprovalReason = {
  kind: 'no-validator-for-extension';
  extension: string;
  filePath: string;
  /** Stable human-readable sentence, e.g. "no validator for extension .lock". */
  message: string;
};

/** A policy-permitted planned change (superset of GoalPlannerChange). */
export type SelfmodPlannedChange = {
  filePath: string;
  instruction: string;
  status: SelfmodPlannerCandidateStatus;
  policyTier: SelfmodPathTier;
  requiresApproval: boolean;
  approvalReason: SelfmodPlannerApprovalReason | null;
  /** Policy note carried to the preview stage (e.g. core-tier requirements). */
  policyNote: string | null;
};

/** A candidate rejected by the path policy, with the policy reason. */
export type SelfmodPlannerBlockedCandidate = {
  filePath: string;
  tier: 'blocked';
  reason: string;
};

/** Policy-gated goal plan: a structural superset of GoalPlannerResult. */
export type SelfmodGoalPlan = GoalPlannerResult & {
  changes: SelfmodPlannedChange[];
  /** True when at least one candidate needs operator approval before apply. */
  requiresApproval: boolean;
  approvalReasons: SelfmodPlannerApprovalReason[];
  blockedCandidates: SelfmodPlannerBlockedCandidate[];
};

type SelfModificationGoalPlannerOptions = {
  projectRoot: string;
  getProvider: () => ILlmProvider;
  toRelativePath: (targetPath: string) => string;
  /** Optional policy instance; defaults to the workspace policy for this root. */
  pathPolicy?: SelfModificationPathPolicyService;
};

/**
 * Extensions with a sandbox validator, from the sandbox's public contract.
 * The inline `.json` and `.ps1` branches have no exported constant and are
 * mirrored here; the sandbox remains the single validation authority.
 */
const SANDBOX_VALIDATED_EXTENSIONS: ReadonlySet<string> = new Set([
  ...SANDBOX_TYPECHECK_EXTENSIONS,
  ...SANDBOX_MARKDOWN_EXTENSIONS,
  ...SANDBOX_YAML_EXTENSIONS,
  '.json',
  '.ps1',
]);

const MAX_PLANNER_CHANGES = 6;
const MAX_PROMPT_CANDIDATES = 120;

export class SelfModificationGoalPlanner {
  private readonly projectRoot: string;
  private readonly getProvider: () => ILlmProvider;
  private readonly toRelativePath: (targetPath: string) => string;
  private readonly pathPolicy: SelfModificationPathPolicyService;

  constructor(options: SelfModificationGoalPlannerOptions) {
    this.projectRoot = options.projectRoot;
    this.getProvider = options.getProvider;
    this.toRelativePath = options.toRelativePath;
    this.pathPolicy =
      options.pathPolicy || new SelfModificationPathPolicyService({ projectRoot: this.projectRoot });
  }

  public async planGoalChanges(goal: string): Promise<SelfmodGoalPlan> {
    const messages = this.buildGoalPlannerMessages(goal);
    const response = await this.getProvider().chat(messages);
    const parsed = tryParseSelfModificationJson(
      String(response.content || '').trim(),
    ) as GoalPlannerResponse | null;
    const heuristicPath = this.extractPathFromGoal(goal);

    const rawChanges =
      Array.isArray(parsed?.changes) && parsed?.changes.length > 0
        ? parsed.changes
            .map((change) => ({
              filePath: String(change.filePath || '').trim(),
              instruction: String(change.instruction || '').trim(),
            }))
            .filter((change) => change.filePath && change.instruction)
            .slice(0, MAX_PLANNER_CHANGES)
        : heuristicPath
          ? [{ filePath: heuristicPath, instruction: goal }]
          : [];

    const gated = this.gatePlannerCandidates(rawChanges);

    return {
      summary:
        String(parsed?.summary || '').trim() ||
        `Planned changeset for the objective: ${goal}`,
      validationPlan:
        Array.isArray(parsed?.validationPlan) && parsed.validationPlan.length > 0
          ? parsed.validationPlan.map((entry) => String(entry).trim()).filter(Boolean)
          : [
              'Validate the syntax of each changed file.',
              'Run the local project build.',
              'Run tests related to the changed domain.',
            ],
      resourceImpact: {
        ramIdleMb: Number(parsed?.resourceImpact?.ramIdleMb || 64),
        diskMb: Number(parsed?.resourceImpact?.diskMb || 32),
        processCount: Number(parsed?.resourceImpact?.processCount || 0),
        notes: String(
          parsed?.resourceImpact?.notes || 'Changeset in preview, without additional sidecars.',
        ).trim(),
      },
      changes: gated.changes,
      requiresApproval: gated.requiresApproval,
      approvalReasons: gated.approvalReasons,
      blockedCandidates: gated.blockedCandidates,
    };
  }

  public buildGoalPlannerMessages(goal: string): ChatMessage[] {
    const candidateFiles = this.collectCandidateFiles().slice(0, MAX_PROMPT_CANDIDATES);
    return [
      {
        role: 'system',
        content: [
          'You plan safe changesets for the Zavorth workspace.',
          'Return only valid JSON.',
          `At most ${MAX_PLANNER_CHANGES} changes per response.`,
          'Each change must contain a relative filePath and an objective instruction.',
          'Only propose files that appear in the candidate list. The workspace self-modification path policy governs which paths may change; candidates outside it are rejected before preview.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          `Objective: ${goal}`,
          '',
          'Candidate files:',
          candidateFiles.join('\n'),
          '',
          'Return JSON in this format:',
          '{',
          '  "summary": "short plan summary",',
          '  "validationPlan": ["step 1", "step 2"],',
          '  "resourceImpact": {',
          '    "ramIdleMb": 64,',
          '    "diskMb": 32,',
          '    "processCount": 0,',
          '    "notes": "expected impact"',
          '  },',
          '  "changes": [',
          '    { "filePath": "docs/example.md", "instruction": "concrete instruction" }',
          '  ]',
          '}',
        ].join('\n'),
      },
    ];
  }

  /**
   * Policy-driven candidate enumeration: walk the policy rule roots and keep
   * only files the path policy permits. No folder or extension list lives here.
   */
  public collectCandidateFiles(): string[] {
    const results: string[] = [];
    for (const root of this.pathPolicy.listCandidateRoots()) {
      this.walkCandidateFiles(path.join(this.projectRoot, root), results);
    }
    return results.map((entry) => this.toRelativePath(entry)).sort();
  }

  public walkCandidateFiles(currentDir: string, results: string[]): void {
    if (!fs.existsSync(currentDir)) {
      return;
    }

    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        this.walkCandidateFiles(absolutePath, results);
        continue;
      }
      const check = this.pathPolicy.check(this.toRelativePath(absolutePath));
      if (!this.isPlannerPermitted(check)) {
        continue;
      }
      results.push(absolutePath);
    }
  }

  public extractPathFromGoal(goal: string): string | null {
    return extractSelfModificationPathFromGoal(goal);
  }

  /**
   * Consultative gate over proposed candidates:
   * - tier `standard`/`core` (permitted) becomes a candidate - core-tier auth
   *   requirements stay enforced at preview/apply with the caller's context;
   * - tier `blocked` is reported with the policy reason, never silently dropped;
   * - a permitted candidate whose extension has no sandbox validator is kept,
   *   but the plan result requires approval with a typed reason instead of a
   *   silent deep-validation skip or a hard per-file failure.
   */
  private gatePlannerCandidates(
    rawChanges: Array<{ filePath: string; instruction: string }>,
  ): {
    changes: SelfmodPlannedChange[];
    approvalReasons: SelfmodPlannerApprovalReason[];
    blockedCandidates: SelfmodPlannerBlockedCandidate[];
    requiresApproval: boolean;
  } {
    const changes: SelfmodPlannedChange[] = [];
    const approvalReasons: SelfmodPlannerApprovalReason[] = [];
    const blockedCandidates: SelfmodPlannerBlockedCandidate[] = [];

    for (const raw of rawChanges) {
      const check = this.pathPolicy.check(raw.filePath);
      if (!this.isPlannerPermitted(check)) {
        blockedCandidates.push({
          filePath: raw.filePath,
          tier: 'blocked',
          reason: check.reason,
        });
        continue;
      }

      const relativePath = check.relativePath || raw.filePath;
      const extension = path.extname(relativePath).toLowerCase();
      const approvalReason: SelfmodPlannerApprovalReason | null = SANDBOX_VALIDATED_EXTENSIONS.has(
        extension,
      )
        ? null
        : {
            kind: 'no-validator-for-extension',
            extension: extension || '[none]',
            filePath: relativePath,
            message: `no validator for extension ${extension || '[none]'}`,
          };
      if (approvalReason) {
        approvalReasons.push(approvalReason);
      }

      changes.push({
        filePath: relativePath,
        instruction: raw.instruction,
        status: approvalReason ? 'approval-required' : 'suggested',
        policyTier: check.tier,
        requiresApproval: approvalReason !== null,
        approvalReason,
        policyNote: this.describePolicyNote(check),
      });
    }

    return {
      changes,
      approvalReasons,
      blockedCandidates,
      requiresApproval: approvalReasons.length > 0,
    };
  }

  /**
   * Planner-level permission: standard and core tiers are planable (the core
   * tier's BUILD/owner requirements are enforced at preview/apply); only the
   * `blocked` tier removes a candidate at planning time.
   */
  private isPlannerPermitted(check: SelfmodPathCheckResult): boolean {
    return check.allowed || check.tier === 'core';
  }

  private describePolicyNote(check: SelfmodPathCheckResult): string | null {
    if (check.requiresBuildMode || check.requiresOwnerOrTrusted) {
      return 'Core path: BUILD mode and owner/trusted are enforced at preview/apply.';
    }
    return null;
  }
}
