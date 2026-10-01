/**
 * Type-2 Speculative Reflection Service (F4 Type-2 Speculative Autonomy).
 *
 * For irreversible actions (e.g. major file updates, destructive commands, migrations):
 * 1. Evaluates 3–5 deterministic plan candidates in sandbox dry-runs.
 * 2. Checks each candidate with declarative WorkspaceInvariantChecker.
 * 3. Selects the safest viable plan.
 * 4. Generates an interactive Diff Approval Card supporting Approve, Reject, Defer, Custom Feedback.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createTwoFilesPatch } from 'diff';
import { WorkspaceInvariantChecker, type WorkspaceInvariantReport } from './WorkspaceInvariantChecker.js';
import type {
  ZavorthSpeculativeWorkspaceWrite,
  ZavorthSpeculativeWorkspacePatch,
} from './ZavorthSpeculativeAutonomyService.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import type {
  SpeculativeSandboxRunnerPort,
  SpeculativeValidationPolicy,
} from './domain/SpeculativePorts.js';
import { AsyncSandboxRunnerAdapter } from '../../../infrastructure/autonomy/AsyncSandboxRunnerAdapter.js';
import { ReflectIrreversibleUseCase } from './application/ReflectIrreversibleUseCase.js';

export interface SpeculativeHunk {
  readonly search?: string;
  readonly replace?: string;
}

export type SpeculativePatchInput = ZavorthSpeculativeWorkspacePatch & {
  readonly replacements?: readonly SpeculativeHunk[];
};

export interface Type2SpeculativePlanCandidate {
  readonly planId: string;
  readonly label: string;
  readonly strategy: 'conservative' | 'balanced' | 'minimal-surgical';
  readonly writes?: ZavorthSpeculativeWorkspaceWrite[];
  readonly patches?: SpeculativePatchInput[];
  readonly validationCommands?: string[];
  readonly description: string;
}

export type ValidationCommandPolicy = SpeculativeValidationPolicy;

export interface Type2ReflectionInput {
  readonly workspaceRoot: string;
  readonly task: string;
  readonly candidates: Type2SpeculativePlanCandidate[];
  readonly dryRunTimeoutMs?: number;
  readonly validationPolicy?: ValidationCommandPolicy;
}

export interface DiffApprovalCardOption {
  readonly action: 'approve' | 'reject' | 'defer' | 'custom_feedback';
  readonly planId?: string;
  readonly label: string;
}

export interface DiffApprovalCard {
  readonly cardId: string;
  readonly recommendedPlanId: string | null;
  readonly summary: string;
  readonly invariantPassed: boolean;
  readonly dryRunExecuted?: boolean;
  readonly options: DiffApprovalCardOption[];
  readonly diffPreview: string;
}

export interface EvaluatedPlanCandidate {
  readonly planId: string;
  readonly label: string;
  readonly strategy: string;
  readonly invariantReport: WorkspaceInvariantReport;
  readonly viable: boolean;
  readonly diffPreview: string;
  readonly dryRunExecuted?: boolean;
  readonly dryRunPassed?: boolean;
  readonly dryRunError?: string | null;
}

export interface Type2ReflectionResult {
  readonly reflectionId: string;
  readonly task: string;
  readonly evaluatedCount: number;
  readonly viableCount: number;
  readonly candidateResults: EvaluatedPlanCandidate[];
  readonly recommendedPlan: Type2SpeculativePlanCandidate | null;
  readonly approvalCard: DiffApprovalCard;
}

function buildCandidateDiffPreview(
  workspaceRoot: string,
  writes?: readonly ZavorthSpeculativeWorkspaceWrite[],
  patches?: readonly SpeculativePatchInput[],
): string {
  const diffParts: string[] = [];

  if (writes && writes.length > 0) {
    for (const write of writes) {
      const fullPath = path.resolve(workspaceRoot, write.path);
      let originalContent = '';
      if (fs.existsSync(fullPath)) {
        try {
          originalContent = fs.readFileSync(fullPath, 'utf8');
        } catch (err: unknown) {
          logger.warn('[Type2SpeculativeReflectionService] Failed to read original write file for diff', {
            path: fullPath,
            error: asErrorLike(err).message,
          });
          originalContent = '';
        }
      }
      diffParts.push(
        createTwoFilesPatch(
          `a/${write.path}`,
          `b/${write.path}`,
          originalContent,
          write.content,
          originalContent ? 'original' : 'empty',
          'write',
        ),
      );
    }
  }

  if (patches && patches.length > 0) {
    for (const patch of patches) {
      const fullPath = path.resolve(workspaceRoot, patch.path);
      let originalContent = '';
      if (fs.existsSync(fullPath)) {
        try {
          originalContent = fs.readFileSync(fullPath, 'utf8');
        } catch (err: unknown) {
          logger.warn('[Type2SpeculativeReflectionService] Failed to read original patch file for diff', {
            path: fullPath,
            error: asErrorLike(err).message,
          });
          originalContent = '';
        }
      }
      let patchedContent = originalContent;
      if (patch.hunks && patch.hunks.length > 0) {
        for (const hunk of patch.hunks) {
          if (hunk.search) {
            patchedContent = applyHunkReplacement(patchedContent, hunk.search, hunk.replace ?? '');
          }
        }
      } else if (patch.replacements && patch.replacements.length > 0) {
        for (const rep of patch.replacements) {
          if (rep.search) {
            patchedContent = applyHunkReplacement(patchedContent, rep.search, rep.replace ?? '');
          }
        }
      } else if (patch.search) {
        patchedContent = applyHunkReplacement(patchedContent, patch.search, patch.replace ?? '');
      }
      diffParts.push(
        createTwoFilesPatch(
          `a/${patch.path}`,
          `b/${patch.path}`,
          originalContent,
          patchedContent,
          'original',
          'patch',
        ),
      );
    }
  }

  return diffParts.filter(Boolean).join('\n\n');
}

export function applyHunkReplacement(content: string, search: string, replace: string): string {
  if (!search) return content;
  const firstIdx = content.indexOf(search);
  if (firstIdx === -1) {
    const normContent = content.replaceAll('\r\n', '\n');
    const normSearch = search.replaceAll('\r\n', '\n');
    const normReplace = replace.replaceAll('\r\n', '\n');
    const normIdx = normContent.indexOf(normSearch);
    if (normIdx !== -1) {
      return (
        normContent.substring(0, normIdx) +
        normReplace +
        normContent.substring(normIdx + normSearch.length)
      );
    }
    return content;
  }
  return content.substring(0, firstIdx) + replace + content.substring(firstIdx + search.length);
}

export const DEFAULT_FORBIDDEN_SHELL_CHARS: readonly string[] = ['&', ';', '|', '>', '<', '`', '$'];

export const DEFAULT_ALLOWED_VALIDATION_PREFIXES: readonly string[] = [
  'npm test',
  'npm run ',
  'npx jest',
  'npx tsc',
  'npx vitest',
  'cargo test',
  'pytest',
  'node ',
];

export interface Type2SpeculativeReflectionServiceOptions {
  readonly invariantChecker?: WorkspaceInvariantChecker;
  readonly validationPolicy?: ValidationCommandPolicy;
  readonly sandboxRunner?: SpeculativeSandboxRunnerPort;
}

export class Type2SpeculativeReflectionService {
  private readonly invariantChecker: WorkspaceInvariantChecker;
  private readonly defaultValidationPolicy?: ValidationCommandPolicy;
  private readonly sandbox: SpeculativeSandboxRunnerPort;

  constructor(
    optionsOrChecker?: WorkspaceInvariantChecker | Type2SpeculativeReflectionServiceOptions,
  ) {
    if (optionsOrChecker instanceof WorkspaceInvariantChecker) {
      this.invariantChecker = optionsOrChecker;
      this.sandbox = new AsyncSandboxRunnerAdapter();
    } else if (optionsOrChecker) {
      this.invariantChecker = optionsOrChecker.invariantChecker ?? new WorkspaceInvariantChecker();
      this.defaultValidationPolicy = optionsOrChecker.validationPolicy;
      this.sandbox = optionsOrChecker.sandboxRunner ?? new AsyncSandboxRunnerAdapter();
    } else {
      this.invariantChecker = new WorkspaceInvariantChecker();
      this.sandbox = new AsyncSandboxRunnerAdapter();
    }
  }

  public async evaluate(input: Type2ReflectionInput): Promise<Type2ReflectionResult> {
    const reflectionId = `refl-${crypto.randomUUID().slice(0, 8)}`;

    const invariantByPlan = new Map<string, WorkspaceInvariantReport>();
    const diffByPlan = new Map<string, string>();
    for (const candidate of input.candidates) {
      invariantByPlan.set(candidate.planId, this.invariantChecker.check({
        workspaceRoot: input.workspaceRoot,
        writes: candidate.writes,
        patches: candidate.patches,
      }));
      diffByPlan.set(candidate.planId, buildCandidateDiffPreview(
        input.workspaceRoot,
        candidate.writes,
        candidate.patches,
      ));
    }

    const activePolicy = input.validationPolicy ?? this.defaultValidationPolicy;
    const useCase = new ReflectIrreversibleUseCase({
      sandbox: this.sandbox,
      timeoutMs: input.dryRunTimeoutMs ?? 5000,
      policy: {
        allowedPrefixes: activePolicy?.allowedPrefixes ?? DEFAULT_ALLOWED_VALIDATION_PREFIXES,
        forbiddenShellChars: activePolicy?.forbiddenShellChars ?? DEFAULT_FORBIDDEN_SHELL_CHARS,
        customValidator: activePolicy?.customValidator,
      },
    });
    const reflection = await useCase.evaluate({
      workspaceRoot: input.workspaceRoot,
      candidates: input.candidates.map((candidate) => ({
        planId: candidate.planId,
        label: candidate.label,
        strategy: candidate.strategy,
        validationCommands: candidate.validationCommands,
      })),
      viableFilter: (candidate) => invariantByPlan.get(candidate.planId)?.passed === true,
    });

    const candidateResults: EvaluatedPlanCandidate[] = input.candidates.map((candidate) => {
      const entry = reflection.evaluated.find((evaluated) => evaluated.planId === candidate.planId);
      return {
        planId: candidate.planId,
        label: candidate.label,
        strategy: candidate.strategy,
        invariantReport: invariantByPlan.get(candidate.planId) as WorkspaceInvariantReport,
        viable: entry?.viable === true,
        diffPreview: diffByPlan.get(candidate.planId) || '',
        dryRunExecuted: entry?.dryRunExecuted === true,
        dryRunPassed: entry?.dryRunPassed !== false,
        dryRunError: entry?.dryRunError ?? null,
      };
    });

    const recommended = input.candidates.find((candidate) => candidate.planId === reflection.recommendedPlanId) || null;
    const recommendedResult = recommended
      ? candidateResults.find((r) => r.planId === recommended.planId)
      : null;

    const dryRunSuffix = recommendedResult?.dryRunExecuted
      ? ' (dry-run verified)'
      : '';

    const approvalCard: DiffApprovalCard = {
      cardId: `card-${reflectionId}`,
      recommendedPlanId: recommended ? recommended.planId : null,
      summary: recommended
        ? `Selected Plan '${recommended.label}' (${recommended.strategy}) satisfies all invariants${dryRunSuffix}.`
        : 'No plan candidate satisfied all workspace invariants.',
      invariantPassed: Boolean(recommendedResult?.invariantReport.passed),
      dryRunExecuted: Boolean(recommendedResult?.dryRunExecuted),
      options: [
        { action: 'approve', planId: recommended?.planId, label: 'Approve & Execute' },
        { action: 'reject', planId: recommended?.planId, label: 'Reject Change' },
        { action: 'defer', planId: recommended?.planId, label: 'Defer For Review' },
        { action: 'custom_feedback', label: 'Custom Instructions' },
      ],
      diffPreview: recommendedResult?.diffPreview || '',
    };

    return {
      reflectionId,
      task: input.task,
      evaluatedCount: input.candidates.length,
      viableCount: candidateResults.filter((entry) => entry.viable).length,
      candidateResults,
      recommendedPlan: recommended,
      approvalCard,
    };
  }
}

