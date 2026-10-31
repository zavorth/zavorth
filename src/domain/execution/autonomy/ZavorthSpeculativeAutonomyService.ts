import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { redactSecretValue } from '../../../domain/security/SecretRedactionService.js';
import type { IContainerRuntimeManager } from '../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import { config } from '../../../shared/config/index.js';
import type { ZavorthMutationPlan, ZavorthReadinessGate } from '../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import { ZavorthMutationPlaneService } from '../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import {
  buildAstContextGraph,
  inspectSourceFile,
  symbolFromNode,
  resolveRelativeImport,
  normalizeRelativeSourcePath
} from './ZavorthSpeculativeAstAnalysis.js';
import {
  copyWorkspace,
  shouldSkipCopy,
  applyWrite,
  applyPatch,
  validateWrite,
  validatePatch,
  buildUnifiedDiff,
  findUnsafeOriginalPath,
  safeReadWorkspaceTextFile
} from './ZavorthSpeculativeWorkspaceOperations.js';
import {
  runValidationCommands,
  buildValidationEnv,
  resolveSandboxBackend,
  buildLocalSandboxReceipt,
  runDockerValidationCommand,
  canUseDockerForSpeculativeValidation,
  defaultCommandRunner,
  defaultDockerValidationRunner
} from './ZavorthSpeculativeSandboxRunner.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { IsolationPlane, type IsolationBackendKind } from '../../workspace/isolation/isolationPlane.js';
import { SandboxServiceExecutionAdvisor } from '../../workspace/isolation/executionAdvisor.js';
import { ContextPlane } from '../../memory/application/context/contextPlane.js';
import { RunSteeringBus } from '../loop/steeringBus.js';

import {
  WorkspaceInvariantChecker,
  type WorkspaceInvariantReport,
  type InvariantViolation,
} from './WorkspaceInvariantChecker.js';
import {
  Type2SpeculativeReflectionService,
  type Type2ReflectionInput,
  type Type2ReflectionResult,
  type Type2SpeculativePlanCandidate,
  type DiffApprovalCard,
  type DiffApprovalCardOption,
} from './Type2SpeculativeReflectionService.js';

export {
  buildSpeculativeDockerValidationArgs,
  parseSpeculativeValidationCommand,
} from './ZavorthSpeculativeSandboxRunner.js';

export {
  WorkspaceInvariantChecker,
  Type2SpeculativeReflectionService,
  buildSpeculativeAutonomyReceipt,
  type WorkspaceInvariantReport,
  type InvariantViolation,
  type Type2ReflectionInput,
  type Type2ReflectionResult,
  type Type2SpeculativePlanCandidate,
  type DiffApprovalCard,
  type DiffApprovalCardOption,
};

import {
  DEFAULT_AUTO_HEALING_TIME_BUDGET_MS,
  MAX_DIFF_CHARS,
  MAX_STDIO_CHARS,
  clampText,
  normalizeText,
  redactSensitiveText,
  redactValidationResult,
  sha256,
  resolveAutoHealingTimeBudget,
  resolveNullableBudget,
  resolveAutoHealingStopReason,
  buildAutoHealingReceipt,
  createMutationPlan,
  summarizeResult,
  reviewAttempt,
  buildReadinessGate,
  buildSpeculativeAutonomyReceipt,
} from './ZavorthSpeculativePlanBuilder.js';

export type ZavorthSpeculativeWorkspaceWrite = {
  path: string;
  content: string;
  actionId?: string | null;
  description?: string | null;
};

export type ZavorthSpeculativeWorkspacePatchHunk = {
  search: string;
  replace: string;
  description?: string | null;
};

export type ZavorthSpeculativeWorkspacePatch = {
  path: string;
  search?: string;
  replace?: string;
  hunks: ZavorthSpeculativeWorkspacePatchHunk[];
  actionId?: string | null;
  description?: string | null;
};

export type ZavorthAstContextGraphSymbol = {
  name: string;
  kind: 'class' | 'function' | 'interface' | 'type' | 'enum' | 'variable';
  exported: boolean;
  line: number;
};

export type ZavorthAstContextGraphFile = {
  path: string;
  imports: Array<{
    specifier: string;
    resolvedPath: string | null;
    external: boolean;
  }>;
  symbols: ZavorthAstContextGraphSymbol[];
  referencedIdentifiers: string[];
  parseErrors: string[];
};

export type ZavorthAstContextGraph = {
  generatedAt: string;
  workspaceRoot: string;
  entryFiles: string[];
  files: ZavorthAstContextGraphFile[];
  edges: Array<{
    from: string;
    to: string;
    kind: 'relative-import' | 'external-import';
  }>;
  summary: {
    fileCount: number;
    edgeCount: number;
    symbolCount: number;
    parseErrorCount: number;
  };
};

export type ZavorthSpeculativeValidationResult = {
  command: string;
  status: 'passed' | 'failed' | 'blocked' | 'skipped';
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut?: boolean;
  aborted?: boolean;
};

export type ZavorthSpeculativeSandboxIsolation = 'auto' | 'local-copy' | 'container' | 'microvm';

export type ZavorthSpeculativeSandboxBackendReceipt = {
  kind: 'local-copy' | 'container' | 'microvm';
  requested: ZavorthSpeculativeSandboxIsolation;
  validationExecution: 'host' | 'container' | 'microvm' | 'skipped' | 'blocked';
  runtime: string;
  hardened: boolean;
  detail: string;
  fallbackFrom?: 'container' | 'microvm' | null;
  crm: IContainerRuntimeManager | null;
  docker?: {
    image: string;
    sandboxRuntime: string;
    daemonReachable: boolean;
    canRun: boolean;
    network: 'none';
    readOnlyRootfs: boolean;
  } | null;
};

export type ZavorthSpeculativeCriticFinding = {
  id: string;
  severity: 'info' | 'warning' | 'high' | 'critical';
  summary: string;
};

export type ZavorthSpeculativeAttempt = {
  id: string;
  round: number;
  sandboxWorkspace: string;
  status: 'approved' | 'needs_correction' | 'blocked' | 'failed';
  summary: string;
  touchedFiles: string[];
  diffText: string;
  diffHash: string | null;
  astGraph: ZavorthAstContextGraph;
  validationResults: ZavorthSpeculativeValidationResult[];
  sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
  critic: {
    approved: boolean;
    findings: ZavorthSpeculativeCriticFinding[];
  };
  readinessGate: ZavorthReadinessGate;
  blockedReasons: string[];
};

export type ZavorthSpeculativeCommandRunnerInput = {
  command: string;
  cwd: string;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal | null;
};

export type ZavorthSpeculativeCommandRunner = (
  input: ZavorthSpeculativeCommandRunnerInput,
) => Promise<ZavorthSpeculativeValidationResult>;

export type ZavorthSpeculativeDockerValidationRunnerInput = {
  command: string;
  args: string[];
  timeoutMs: number;
  originalCommand: string;
  signal?: AbortSignal | null;
};

export type ZavorthSpeculativeDockerValidationRunner = (
  input: ZavorthSpeculativeDockerValidationRunnerInput,
) => Promise<ZavorthSpeculativeValidationResult>;

export type ZavorthSpeculativeCorrectionInput = {
  task: string;
  workspaceRoot: string;
  attempt: ZavorthSpeculativeAttempt;
};

export type ZavorthSpeculativeCorrection = {
  writes?: ZavorthSpeculativeWorkspaceWrite[];
  patches?: ZavorthSpeculativeWorkspacePatch[];
  summary?: string | null;
};

export type ZavorthSpeculativeCorrectionProvider = (
  input: ZavorthSpeculativeCorrectionInput,
) => Promise<ZavorthSpeculativeCorrection | null>;

export type ZavorthSpeculativeCancellationCheckInput = {
  runId: string;
  sourceRunId: string | null;
  round: number;
  elapsedMs: number;
};

export type ZavorthSpeculativeCancellationCheck = (
  input: ZavorthSpeculativeCancellationCheckInput,
) => boolean | Promise<boolean>;

export type PrepareZavorthSpeculativeAutonomyInput = {
  workspaceRoot: string;
  task: string;
  writes?: ZavorthSpeculativeWorkspaceWrite[];
  patches?: ZavorthSpeculativeWorkspacePatch[];
  validationCommands?: string[];
  validationMode?: 'auto' | 'provided' | 'skip';
  runId?: string | null;
  traceId?: string | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
  createMutationPlan?: boolean;
  approvalRequired?: boolean;
  maxCorrectionRounds?: number;
  timeBudgetMs?: number | null;
  tokenBudget?: number | null;
  shouldCancel?: ZavorthSpeculativeCancellationCheck | null;
  sandboxIsolation?: ZavorthSpeculativeSandboxIsolation | null;
  workspaceIsolation?: 'copy' | 'worktree' | 'auto' | null;
  condenseCorrectionLogs?: boolean | null;
  correctionProvider?: ZavorthSpeculativeCorrectionProvider | null;
};

export type ZavorthSpeculativeAutoHealingReceipt = {
  status: 'idle' | 'running' | 'passed' | 'failed' | 'blocked';
  attempt: number;
  maxAttempts: number;
  lastErrorSummary: string | null;
  proposedCorrection: string | null;
  validationCommand: string | null;
  startedAt: string;
  completedAt: string;
  elapsedMs: number;
  maxElapsedMs: number;
  tokenBudget: number | null;
  tokensUsed: number | null;
  estimatedCostUsd: number | null;
  cancellable: boolean;
  cancelRequested: boolean;
  timedOut: boolean;
};

export type ZavorthSpeculativeAutonomyResult = {
  id: string;
  status: 'approved' | 'needs_correction' | 'blocked' | 'failed';
  summary: string;
  workspaceRoot: string;
  runRoot: string;
  attempts: ZavorthSpeculativeAttempt[];
  finalAttempt: ZavorthSpeculativeAttempt | null;
  mutationPlan: ZavorthMutationPlan | null;
  validationCommands: string[];
  receipts: string[];
  autoHealing: ZavorthSpeculativeAutoHealingReceipt;
};

export class ZavorthSpeculativeAutonomyCancellationRegistry {
  private readonly cancelled = new Map<string, { requestedAt: string; reason: string }>();

  public requestCancel(runId: string | null | undefined, reason = 'user-requested'): void {
    const normalized = normalizeText(runId);
    if (!normalized) return;
    this.cancelled.set(normalized, {
      requestedAt: new Date().toISOString(),
      reason: normalizeText(reason, 'user-requested'),
    });
  }

  public isCancelled(runId: string | null | undefined): boolean {
    const normalized = normalizeText(runId);
    return Boolean(normalized && this.cancelled.has(normalized));
  }

  public clear(runId?: string | null): void {
    const normalized = normalizeText(runId);
    if (normalized) {
      this.cancelled.delete(normalized);
      return;
    }
    this.cancelled.clear();
  }
}

export const defaultZavorthSpeculativeAutonomyCancellationRegistry =
  new ZavorthSpeculativeAutonomyCancellationRegistry();

type SpeculativeAutonomyRuntime = {
  runRoot?: string;
  now?: () => Date;
  mutationPlane?: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
  commandRunner?: ZavorthSpeculativeCommandRunner;
  dockerRunner?: ZavorthSpeculativeDockerValidationRunner;
  crm?: IContainerRuntimeManager | null;
  sandboxIsolation?: ZavorthSpeculativeSandboxIsolation | null;
  workspaceIsolation?: 'copy' | 'worktree' | 'auto' | null;
  condenseCorrectionLogs?: boolean | null;
  maxCopyFiles?: number;
  maxCopyBytes?: number;
  validationTimeoutMs?: number;
  cancellationRegistry?: (Pick<ZavorthSpeculativeAutonomyCancellationRegistry, 'isCancelled'> & {
    requestCancel?: (runId: string | null | undefined, reason?: string) => void;
  }) | null;
};

export type WorkspaceCopyStats = {
  files: number;
  bytes: number;
  skipped: string[];
};

export type ParsedSpeculativeValidationCommand = {
  executable: string;
  args: string[];
};

type EditCandidate = {
  writes: ZavorthSpeculativeWorkspaceWrite[];
  patches: ZavorthSpeculativeWorkspacePatch[];
  sourceSummary: string | null;
};

const DEFAULT_MAX_COPY_FILES = 4500;
const DEFAULT_MAX_COPY_BYTES = 180 * 1024 * 1024;
const DEFAULT_VALIDATION_TIMEOUT_MS = 120000;
const MAX_VALIDATION_COMMANDS = 3;

export class ZavorthSpeculativeAutonomyService {
  private readonly runRoot: string;
  private readonly now: () => Date;
  private readonly mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
  private readonly commandRunner: ZavorthSpeculativeCommandRunner;
  private readonly dockerRunner: ZavorthSpeculativeDockerValidationRunner;
  private readonly crm: IContainerRuntimeManager | null;
  private readonly sandboxIsolation: ZavorthSpeculativeSandboxIsolation;
  private readonly maxCopyFiles: number;
  private readonly maxCopyBytes: number;
  private readonly validationTimeoutMs: number;
  private readonly cancellationRegistry: (Pick<ZavorthSpeculativeAutonomyCancellationRegistry, 'isCancelled'> & {
    requestCancel?: (runId: string | null | undefined, reason?: string) => void;
  }) | null;
  private readonly workspaceIsolation: 'copy' | 'worktree' | 'auto' | null;
  private readonly isolationPlane: IsolationPlane;
  private readonly attemptIsolation = new Map<string, IsolationBackendKind>();
  private readonly contextPlane: ContextPlane;
  private readonly condenseCorrectionLogs: boolean;
  private readonly liveBuses = new Map<string, RunSteeringBus>();
  private readonly liveIdsBySeed = new Map<string, Set<string>>();

  constructor(runtime: SpeculativeAutonomyRuntime = {}) {
    this.runRoot = runtime.runRoot || path.resolve(config.projectRoot, 'data', 'runtime', 'speculative-runs');
    this.now = runtime.now || (() => new Date());
    this.mutationPlane = runtime.mutationPlane === null
      ? null
      : runtime.mutationPlane || new ZavorthMutationPlaneService();
    this.commandRunner = runtime.commandRunner || defaultCommandRunner;
    this.dockerRunner = runtime.dockerRunner || defaultDockerValidationRunner;
    this.crm = runtime.crm ?? null;
    this.sandboxIsolation = this.normalizeSandboxIsolation(
      runtime.sandboxIsolation
      || (runtime.commandRunner ? 'local-copy' : null)
      || process.env.ZAVORTH_SPECULATIVE_SANDBOX_ISOLATION
      || (config.dockerSandboxRequired ? 'container' : 'auto'),
    );
    this.maxCopyFiles = Math.max(50, runtime.maxCopyFiles || DEFAULT_MAX_COPY_FILES);
    this.maxCopyBytes = Math.max(1024 * 1024, runtime.maxCopyBytes || DEFAULT_MAX_COPY_BYTES);
    this.validationTimeoutMs = Math.max(1000, runtime.validationTimeoutMs || DEFAULT_VALIDATION_TIMEOUT_MS);
    this.cancellationRegistry = runtime.cancellationRegistry === null
      ? null
      : runtime.cancellationRegistry || defaultZavorthSpeculativeAutonomyCancellationRegistry;
    this.workspaceIsolation = this.normalizeWorkspaceIsolation(runtime.workspaceIsolation);
    this.isolationPlane = new IsolationPlane({
      mode: this.workspaceIsolation || undefined,
      projectRoot: config.projectRoot,
      runRoot: this.runRoot,
      maxCopyFiles: this.maxCopyFiles,
      maxCopyBytes: this.maxCopyBytes,
      executionAdvisor: new SandboxServiceExecutionAdvisor({
        isDockerAvailable: async () => {
          if (!this.crm) return false;
          const engines = await this.crm.listEngines();
          const docker = engines.find(e => e.name === 'docker' && e.available);
          return docker !== undefined;
        },
        isFirecrackerAvailable: () => false,
      }),
    });
    this.condenseCorrectionLogs = runtime.condenseCorrectionLogs !== false;
    this.contextPlane = new ContextPlane();
  }

  public async reflectIrreversibleAction(input: Type2ReflectionInput): Promise<Type2ReflectionResult> {
    const reflectionService = new Type2SpeculativeReflectionService();
    return reflectionService.evaluate(input);
  }

  public async prepare(input: PrepareZavorthSpeculativeAutonomyInput): Promise<ZavorthSpeculativeAutonomyResult> {
    const id = this.buildRunId(input.runId);
    const steering = new RunSteeringBus(id);
    this.liveBuses.set(id, steering);
    const seed = normalizeText(input.runId, 'run');
    const seeded = this.liveIdsBySeed.get(seed) || new Set<string>();
    seeded.add(id);
    this.liveIdsBySeed.set(seed, seeded);
    const workspaceRoot = path.resolve(input.workspaceRoot);
    const initialCandidate: EditCandidate = {
      writes: this.normalizeWrites(input.writes || []),
      patches: this.normalizePatches(input.patches || []),
      sourceSummary: 'initial-llm-draft',
    };
    const validationCommands = this.resolveValidationCommands(workspaceRoot, input);
    const attempts: ZavorthSpeculativeAttempt[] = [];
    const maxCorrectionRounds = Math.max(0, Math.min(input.maxCorrectionRounds ?? 1, 3));
    const startedAt = this.now();
    const controlState = {
      startedAt,
      maxElapsedMs: this.resolveAutoHealingTimeBudget(input.timeBudgetMs),
      tokenBudget: this.resolveNullableBudget(input.tokenBudget),
      cancelRequested: false,
      timedOut: false,
    };
    let candidate = initialCandidate;

    let workspaceStat: ReturnType<typeof fs.lstatSync> | null = null;
    try {
      workspaceStat = fs.lstatSync(workspaceRoot);
    } catch (error: unknown) {workspaceStat = null;
    }
    if (!workspaceStat?.isDirectory() || workspaceStat.isSymbolicLink()) {
      const attempt = this.blockedAttempt({
        id,
        workspaceRoot,
        round: 0,
        reason: `Speculative workspace is invalid, missing, or a symbolic link: ${workspaceRoot}.`,
      });
      return this.finishPrepare({
        id,
        workspaceRoot,
        validationCommands,
        attempts: [attempt],
        input,
        controlState,
      });
    }

    if (candidate.writes.length === 0 && candidate.patches.length === 0) {
      const attempt = this.blockedAttempt({
        id,
        workspaceRoot,
        round: 0,
        reason: 'No structured write or patch was provided for the speculative rehearsal.',
      });
      return this.finishPrepare({
        id,
        workspaceRoot,
        validationCommands,
        attempts: [attempt],
        input,
        controlState,
      });
    }

    for (let round = 0; round <= maxCorrectionRounds; round += 1) {
      const stopReason = await this.resolveAutoHealingStopReason({
        id,
        sourceRunId: input.runId || null,
        round,
        input,
        controlState,
      });
      if (stopReason) {
        attempts.push(this.blockedAttempt({
          id,
          workspaceRoot,
          round,
          reason: stopReason,
        }));
        break;
      }
      const attempt = await this.runAttempt({
        id,
        workspaceRoot,
        task: input.task,
        round,
        candidate,
        validationCommands,
        validationMode: input.validationMode || 'auto',
        sandboxIsolation: this.normalizeSandboxIsolation(input.sandboxIsolation || this.sandboxIsolation),
        workspaceIsolation: this.normalizeWorkspaceIsolation(input.workspaceIsolation || this.workspaceIsolation),
        signal: steering.signal,
      });
      attempts.push(attempt);
      if (attempt.status === 'approved' || attempt.status === 'blocked') {
        break;
      }
      if (!input.correctionProvider || round >= maxCorrectionRounds) {
        break;
      }

      const correctionStopReason = await this.resolveAutoHealingStopReason({
        id,
        sourceRunId: input.runId || null,
        round: round + 1,
        input,
        controlState,
      });
      if (correctionStopReason) {
        attempts.push(this.blockedAttempt({
          id,
          workspaceRoot,
          round: round + 1,
          reason: correctionStopReason,
        }));
        break;
      }

      const condense = input.condenseCorrectionLogs !== false && this.condenseCorrectionLogs;
      const correction = await input.correctionProvider({
        task: input.task,
        workspaceRoot,
        attempt: condense ? this.contextPlane.condenseCorrectionAttempt(attempt) : attempt,
      });
      const nextCandidate: EditCandidate = {
        writes: this.normalizeWrites(correction?.writes || []),
        patches: this.normalizePatches(correction?.patches || []),
        sourceSummary: normalizeText(correction?.summary, 'self-correction'),
      };
      if (nextCandidate.writes.length === 0 && nextCandidate.patches.length === 0) {
        break;
      }
      candidate = nextCandidate;
    }

    return this.finishPrepare({
      id,
      workspaceRoot,
      validationCommands,
      attempts,
      input,
      controlState,
    });
  }

  /**
   * Cancels a live rehearsal by run id or by the original run seed.
   * Aborts in-flight validation commands within milliseconds; the run
   * settles as blocked instead of timing out.
   */
  public cancelRun(runId: string, reason = 'operator-requested'): boolean {
    const targets = new Set<string>();
    if (this.liveBuses.has(runId)) {
      targets.add(runId);
    }
    const seeded = this.liveIdsBySeed.get(normalizeText(runId, 'run'));
    if (seeded) {
      for (const id of seeded) {
        if (this.liveBuses.has(id)) {
          targets.add(id);
        }
      }
    }
    if (targets.size === 0) {
      return false;
    }
    for (const id of targets) {
      this.liveBuses.get(id)?.abort(reason);
    }
    try {
      this.cancellationRegistry?.requestCancel?.(runId, reason);
    } catch {
      // Registry propagation is best effort; the abort signal is authoritative.
    }
    return true;
  }

  private finishPrepare(input: {
    id: string;
    workspaceRoot: string;
    validationCommands: string[];
    attempts: ZavorthSpeculativeAttempt[];
    input: PrepareZavorthSpeculativeAutonomyInput;
    controlState: {
      startedAt: Date;
      maxElapsedMs: number;
      tokenBudget: number | null;
      cancelRequested: boolean;
      timedOut: boolean;
    };
  }): ZavorthSpeculativeAutonomyResult {
    this.liveBuses.delete(input.id);
    for (const [seed, ids] of this.liveIdsBySeed) {
      ids.delete(input.id);
      if (ids.size === 0) {
        this.liveIdsBySeed.delete(seed);
      }
    }
    return this.resultFromAttempts(input);
  }

  private async runAttempt(input: {
    id: string;
    workspaceRoot: string;
    task: string;
    round: number;
    candidate: EditCandidate;
    validationCommands: string[];
    validationMode: 'auto' | 'provided' | 'skip';
    sandboxIsolation: ZavorthSpeculativeSandboxIsolation;
    workspaceIsolation: 'copy' | 'worktree' | 'auto' | null;
    signal?: AbortSignal | null;
  }): Promise<ZavorthSpeculativeAttempt> {
    const attemptId = `${input.id}-round-${input.round + 1}`;
    const legacySandboxWorkspace = path.join(this.runRoot, input.id, `round-${input.round + 1}`, 'workspace');
    const blockedReasons: string[] = [];
    const sandboxBackend = this.resolveSandboxBackend({
      requested: input.sandboxIsolation,
      validationMode: input.validationMode,
    });
    const preAbort = this.abortReason(input);
    if (preAbort) {
      return this.blockedAttempt({
        id: input.id,
        workspaceRoot: input.workspaceRoot,
        round: input.round,
        reason: preAbort,
        sandboxWorkspace: legacySandboxWorkspace,
        sandboxBackend,
      });
    }
    let provisioned: { sandboxWorkspace: string; copyStats: WorkspaceCopyStats; backend: IsolationBackendKind };
    try {
      provisioned = await this.provisionAttemptWorkspace({
        attemptId,
        workspaceRoot: input.workspaceRoot,
        runId: input.id,
        round: input.round,
        mode: input.workspaceIsolation ?? null,
        legacySandboxWorkspace,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const reason = error instanceof Error ? err.message : String(error);
      return this.blockedAttempt({
        id: input.id,
        workspaceRoot: input.workspaceRoot,
        round: input.round,
        reason,
        sandboxWorkspace: legacySandboxWorkspace,
        sandboxBackend,
      });
    }
    const sandboxWorkspace = provisioned.sandboxWorkspace;
    const copyStats = provisioned.copyStats;
    this.attemptIsolation.set(attemptId, provisioned.backend);

    const touchedFiles: string[] = [];
    for (const write of input.candidate.writes) {
      const result = this.applyWrite({ sandboxWorkspace, write });
      if (result.blockedReason) {
        blockedReasons.push(result.blockedReason);
      } else if (result.relativePath) {
        touchedFiles.push(result.relativePath);
      }
    }
    for (const patch of input.candidate.patches) {
      const result = this.applyPatch({ sandboxWorkspace, patch });
      if (result.blockedReason) {
        blockedReasons.push(result.blockedReason);
      } else if (result.relativePath) {
        touchedFiles.push(result.relativePath);
      }
    }

    const uniqueTouchedFiles = Array.from(new Set(touchedFiles)).sort();
    const unsafeOriginalPath = uniqueTouchedFiles
      .map((relativePath) => this.findUnsafeOriginalPath(input.workspaceRoot, relativePath))
      .find((entry): entry is string => Boolean(entry));
    if (unsafeOriginalPath) {
      return this.blockedAttempt({
        id: input.id,
        workspaceRoot: input.workspaceRoot,
        round: input.round,
        reason: `Speculative change blocked because the original target crosses a symlink: ${unsafeOriginalPath}.`,
        sandboxWorkspace,
        sandboxBackend,
      });
    }

    const astGraph = this.buildAstContextGraph({
      workspaceRoot: sandboxWorkspace,
      entryFiles: uniqueTouchedFiles,
    });

    if (blockedReasons.length > 0) {
      const readinessGate = this.buildReadinessGate({
        attemptId,
        status: 'blocked',
        canProceed: false,
        blockers: blockedReasons,
        validationResults: [],
      });
      return {
        id: attemptId,
        round: input.round,
        sandboxWorkspace,
        status: 'blocked',
        summary: `${blockedReasons.length} blocker(s) prevented the speculative rehearsal.`,
        touchedFiles: uniqueTouchedFiles,
        diffText: '',
        diffHash: null,
        astGraph,
        validationResults: [],
        sandboxBackend,
        critic: {
          approved: false,
          findings: blockedReasons.map((reason, index) => ({
            id: `blocked-${index + 1}`,
            severity: 'critical',
            summary: reason,
          })),
        },
        readinessGate,
        blockedReasons,
      };
    }

    const diffText = this.buildUnifiedDiff({
      originalWorkspace: input.workspaceRoot,
      sandboxWorkspace,
      touchedFiles: uniqueTouchedFiles,
    });
    const validationResults = input.validationMode === 'skip'
      ? [this.skippedValidation('Validation explicitly disabled for this speculative rehearsal.')]
      : await this.runValidationCommands({
        originalWorkspace: input.workspaceRoot,
        sandboxWorkspace,
        commands: input.validationCommands,
        sandboxBackend,
        signal: input.signal,
        shouldCancel: () => this.cancellationRegistry?.isCancelled(input.id) === true,
      });
    const abortAfterValidation = this.abortReason(input);
    if (abortAfterValidation) {
      return this.blockedAttempt({
        id: input.id,
        workspaceRoot: input.workspaceRoot,
        round: input.round,
        reason: abortAfterValidation,
        sandboxWorkspace,
        sandboxBackend,
      });
    }
    const critic = this.reviewAttempt({
      diffText,
      validationResults,
      astGraph,
      copyStats,
      touchedFiles: uniqueTouchedFiles,
      sandboxBackend,
    });
    const status = critic.approved ? 'approved' : 'needs_correction';
    const readinessGate = this.buildReadinessGate({
      attemptId,
      status: status === 'approved' ? (critic.findings.some((finding) => finding.severity === 'warning') ? 'warning' : 'passed') : 'failed',
      canProceed: status === 'approved',
      warnings: critic.findings.filter((finding) => finding.severity === 'warning').map((finding) => finding.summary),
      blockers: critic.findings.filter((finding) => ['high', 'critical'].includes(finding.severity)).map((finding) => finding.summary),
      validationResults,
    });

    return {
      id: attemptId,
      round: input.round,
      sandboxWorkspace,
      status,
      summary: status === 'approved'
        ? `Speculative rehearsal approved with ${uniqueTouchedFiles.length} changed file(s).`
        : 'Speculative rehearsal needs correction before it can become an approvable plan.',
      touchedFiles: uniqueTouchedFiles,
      diffText,
      diffHash: diffText ? sha256(diffText) : null,
      astGraph,
      validationResults,
      sandboxBackend,
      critic,
      readinessGate,
      blockedReasons: [],
    };
  }

  private resolveAutoHealingTimeBudget(value: number | null | undefined): number {
    return resolveAutoHealingTimeBudget(value);
  }

  private resolveNullableBudget(value: number | null | undefined): number | null {
    return resolveNullableBudget(value);
  }

  private async resolveAutoHealingStopReason(input: {
    id: string;
    sourceRunId: string | null;
    round: number;
    input: PrepareZavorthSpeculativeAutonomyInput;
    controlState: {
      startedAt: Date;
      maxElapsedMs: number;
      tokenBudget: number | null;
      cancelRequested: boolean;
      timedOut: boolean;
    };
  }): Promise<string | null> {
    return resolveAutoHealingStopReason({
      ...input,
      now: this.now,
      isCancelled: (id) => Boolean(this.cancellationRegistry?.isCancelled(id)),
    });
  }

  private buildAutoHealingReceipt(input: {
    status: ZavorthSpeculativeAutonomyResult['status'];
    finalAttempt: ZavorthSpeculativeAttempt | null;
    attempts: ZavorthSpeculativeAttempt[];
    validationCommands: string[];
    controlState: {
      startedAt: Date;
      maxElapsedMs: number;
      tokenBudget: number | null;
      cancelRequested: boolean;
      timedOut: boolean;
    };
  }): ZavorthSpeculativeAutoHealingReceipt {
    return buildAutoHealingReceipt({
      ...input,
      now: this.now,
    });
  }

  private resultFromAttempts(input: {
    id: string;
    workspaceRoot: string;
    validationCommands: string[];
    attempts: ZavorthSpeculativeAttempt[];
    input: PrepareZavorthSpeculativeAutonomyInput;
    controlState: {
      startedAt: Date;
      maxElapsedMs: number;
      tokenBudget: number | null;
      cancelRequested: boolean;
      timedOut: boolean;
    };
  }): ZavorthSpeculativeAutonomyResult {
    const finalAttempt = input.attempts[input.attempts.length - 1] || null;
    const status = finalAttempt?.status || 'failed';
    const mutationPlan = finalAttempt && status === 'approved' && input.input.createMutationPlan !== false
      ? this.createMutationPlan({
        id: input.id,
        workspaceRoot: input.workspaceRoot,
        input: input.input,
        finalAttempt,
        validationCommands: input.validationCommands,
      })
      : null;
    return {
      id: input.id,
      status,
      summary: this.summarizeResult(status, finalAttempt, mutationPlan),
      workspaceRoot: input.workspaceRoot,
      runRoot: path.join(this.runRoot, input.id),
      attempts: input.attempts,
      finalAttempt,
      mutationPlan,
      validationCommands: input.validationCommands,
      autoHealing: this.buildAutoHealingReceipt({
        status,
        finalAttempt,
        attempts: input.attempts,
        validationCommands: input.validationCommands,
        controlState: input.controlState,
      }),
      receipts: [
        'super-zavorth-speculative-sandbox',
        finalAttempt?.sandboxBackend.validationExecution === 'container'
          ? 'strong-container-sandbox-validation'
          : 'local-copy-sandbox-validation',
        'ast-context-graph',
        'mandatory-validation-stage',
        'executor-critic-gate',
        'auto-healing-budget-guard',
        ...(input.controlState.cancelRequested ? ['auto-healing-cancelled'] : []),
        ...(input.controlState.timedOut ? ['auto-healing-budget-exhausted'] : []),
        ...(mutationPlan ? ['governed-mutation-plan-created'] : ['host-workspace-not-mutated']),
        ...this.consumeIsolationReceipts(input.attempts),
      ],
    };
  }

  private createMutationPlan(input: {
    id: string;
    workspaceRoot: string;
    input: PrepareZavorthSpeculativeAutonomyInput;
    finalAttempt: ZavorthSpeculativeAttempt;
    validationCommands: string[];
  }): ZavorthMutationPlan | null {
    return createMutationPlan({
      ...input,
      mutationPlane: this.mutationPlane,
    });
  }

  private summarizeResult(
    status: ZavorthSpeculativeAutonomyResult['status'],
    finalAttempt: ZavorthSpeculativeAttempt | null,
    mutationPlan: ZavorthMutationPlan | null,
  ): string {
    return summarizeResult(status, finalAttempt, mutationPlan);
  }

  private reviewAttempt(input: {
    diffText: string;
    validationResults: ZavorthSpeculativeValidationResult[];
    astGraph: ZavorthAstContextGraph;
    copyStats: WorkspaceCopyStats;
    touchedFiles: string[];
    sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
  }): ZavorthSpeculativeAttempt['critic'] {
    return reviewAttempt(input);
  }

  private buildReadinessGate(input: {
    attemptId: string;
    status: ZavorthReadinessGate['status'];
    canProceed: boolean;
    warnings?: string[];
    blockers?: string[];
    validationResults: ZavorthSpeculativeValidationResult[];
  }): ZavorthReadinessGate {
    return buildReadinessGate({
      ...input,
      now: this.now,
    });
  }

  private resolveValidationCommands(
    workspaceRoot: string,
    input: PrepareZavorthSpeculativeAutonomyInput,
  ): string[] {
    if (input.validationMode === 'skip') {
      return [];
    }
    const provided = Array.isArray(input.validationCommands)
      ? Array.from(new Set(input.validationCommands.map((command) => normalizeText(command)).filter(Boolean))).slice(0, MAX_VALIDATION_COMMANDS)
      : [];
    if (provided.length > 0 || input.validationMode === 'provided') {
      return provided;
    }
    return this.detectValidationCommands(workspaceRoot);
  }

  private detectValidationCommands(workspaceRoot: string): string[] {
    const packagePath = path.join(workspaceRoot, 'package.json');
    if (!fs.existsSync(packagePath)) {
      return [];
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as { scripts?: Record<string, unknown> };
      const scripts = parsed.scripts || {};
      if (typeof scripts['runtime:check'] === 'string') {
        return ['npm run runtime:check -- --pretty false'];
      }
      if (typeof scripts.build === 'string') {
        return ['npm run build -- --pretty false'];
      }
      if (typeof scripts.test === 'string') {
        return ['npm test -- --runInBand'];
      }
      return [];
    } catch (error: unknown) {return [];
    }
  }

  private blockedAttempt(input: {
    id: string;
    workspaceRoot: string;
    round: number;
    reason: string;
    sandboxWorkspace?: string;
    sandboxBackend?: ZavorthSpeculativeSandboxBackendReceipt;
  }): ZavorthSpeculativeAttempt {
    const attemptId = `${input.id}-round-${input.round + 1}`;
    const sandboxBackend = input.sandboxBackend || this.buildLocalSandboxReceipt('local-copy', 'Rehearsal blocked before selecting a stronger backend.', this.crm);
    const astGraph = this.buildAstContextGraph({
      workspaceRoot: input.workspaceRoot,
      entryFiles: [],
    });
    const readinessGate = this.buildReadinessGate({
      attemptId,
      status: 'blocked',
      canProceed: false,
      blockers: [input.reason],
      validationResults: [],
    });
    return {
      id: attemptId,
      round: input.round,
      sandboxWorkspace: input.sandboxWorkspace || path.join(this.runRoot, input.id, `round-${input.round + 1}`, 'workspace'),
      status: 'blocked',
      summary: input.reason,
      touchedFiles: [],
      diffText: '',
      diffHash: null,
      astGraph,
      validationResults: [],
      sandboxBackend,
      critic: {
        approved: false,
        findings: [{
          id: 'blocked',
          severity: 'critical',
          summary: input.reason,
        }],
      },
      readinessGate,
      blockedReasons: [input.reason],
    };
  }

  private buildRunId(runId: string | null | undefined): string {
    const seed = `${normalizeText(runId, 'run')}:${this.now().toISOString()}:${crypto.randomBytes(8).toString('hex')}`;
    const slug = normalizeText(runId, 'run')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'run';
    return `${slug}-${sha256(seed).slice(0, 12)}`;
  }

  private normalizeSandboxIsolation(value: unknown): ZavorthSpeculativeSandboxIsolation {
    const normalized = normalizeText(value, 'auto').toLowerCase().replaceAll('_', '-');
    if (normalized === 'container' || normalized === 'docker' || normalized === 'gvisor' || normalized === 'runsc') {
      return 'container';
    }
    if (normalized === 'microvm' || normalized === 'micro-vm' || normalized === 'firecracker') {
      return 'microvm';
    }
    if (normalized === 'local' || normalized === 'local-copy' || normalized === 'copy') {
      return 'local-copy';
    }
    return 'auto';
  }

  private normalizeWorkspaceIsolation(value: unknown): 'copy' | 'worktree' | 'auto' | null {
    const normalized = normalizeText(value, '').toLowerCase().replaceAll('_', '-');
    if (normalized === 'worktree' || normalized === 'git-worktree' || normalized === 'git') {
      return 'worktree';
    }
    if (normalized === 'auto') {
      return 'auto';
    }
    if (normalized === 'copy' || normalized === 'local-copy' || normalized === 'local') {
      return 'copy';
    }
    return null;
  }

  private normalizeWrites(writes: ZavorthSpeculativeWorkspaceWrite[]): ZavorthSpeculativeWorkspaceWrite[] {
    return writes
      .map((write) => ({
        path: normalizeText(write.path),
        content: typeof write.content === 'string' ? write.content : '',
        actionId: normalizeText(write.actionId) || null,
        description: normalizeText(write.description) || null,
      }))
      .filter((write) => write.path && write.content !== '')
      .slice(0, 20);
  }

  private normalizePatches(patches: ZavorthSpeculativeWorkspacePatch[]): ZavorthSpeculativeWorkspacePatch[] {
    return patches
      .map((patch) => {
        const hunks = Array.isArray(patch.hunks) && patch.hunks.length > 0
          ? patch.hunks
          : patch.search
            ? [{ search: patch.search, replace: patch.replace || '' }]
            : [];
        return {
          path: normalizeText(patch.path),
          search: normalizeText(hunks[0]?.search),
          replace: typeof hunks[0]?.replace === 'string' ? hunks[0].replace : '',
          hunks: hunks.map((hunk) => ({
            search: normalizeText(hunk.search),
            replace: typeof hunk.replace === 'string' ? hunk.replace : '',
            description: normalizeText(hunk.description) || null,
          })).filter((hunk) => hunk.search),
          actionId: normalizeText(patch.actionId) || null,
          description: normalizeText(patch.description) || null,
        };
      })
      .filter((patch) => patch.path && patch.hunks.length > 0)
      .slice(0, 20);
  }

  private skippedValidation(reason: string): ZavorthSpeculativeValidationResult {
    return {
      command: 'validation:skipped',
      status: 'skipped',
      exitCode: null,
      stdout: reason,
      stderr: reason,
      durationMs: 0,
    };
  }
  public buildAstContextGraph(input: {
    workspaceRoot: string;
    entryFiles: string[];
    generatedAt?: string;
  }): ZavorthAstContextGraph {
    return buildAstContextGraph({
      ...input,
      generatedAt: input.generatedAt || this.now().toISOString(),
    });
  }

  private copyWorkspace(sourceRoot: string, targetRoot: string): WorkspaceCopyStats {
    return copyWorkspace(sourceRoot, targetRoot, this.maxCopyFiles, this.maxCopyBytes);
  }

  private planeForMode(mode: 'copy' | 'worktree' | 'auto' | null): IsolationPlane {
    if (mode === null || this.isolationPlane.resolveMode() === mode) {
      return this.isolationPlane;
    }
    return new IsolationPlane({
      mode,
      projectRoot: config.projectRoot,
      runRoot: this.runRoot,
      maxCopyFiles: this.maxCopyFiles,
      maxCopyBytes: this.maxCopyBytes,
    });
  }

  private async provisionAttemptWorkspace(input: {
    attemptId: string;
    workspaceRoot: string;
    runId: string;
    round: number;
    mode: 'copy' | 'worktree' | 'auto' | null;
    legacySandboxWorkspace: string;
  }): Promise<{ sandboxWorkspace: string; copyStats: WorkspaceCopyStats; backend: IsolationBackendKind }> {
    if (input.mode === 'copy') {
      fs.mkdirSync(path.dirname(input.legacySandboxWorkspace), { recursive: true });
      const copyStats = this.copyWorkspace(input.workspaceRoot, input.legacySandboxWorkspace);
      return { sandboxWorkspace: input.legacySandboxWorkspace, copyStats, backend: 'copy' };
    }
    const provisioned = await this.planeForMode(input.mode).prepare({
      workspaceRoot: input.workspaceRoot,
      runId: input.runId,
      round: input.round,
    });
    return {
      sandboxWorkspace: provisioned.workspace.path,
      copyStats: { files: 0, bytes: 0, skipped: [] },
      backend: provisioned.receipt.backend,
    };
  }

  private consumeIsolationReceipts(attempts: ZavorthSpeculativeAttempt[]): string[] {
    const backends = new Set<IsolationBackendKind>();
    for (const attempt of attempts) {
      const backend = this.attemptIsolation.get(attempt.id);
      if (backend) {
        backends.add(backend);
        this.attemptIsolation.delete(attempt.id);
      }
    }
    if (backends.size === 0) {
      return [];
    }
    return [`workspace-isolation:${Array.from(backends).sort().join('+')}`];
  }

  private shouldSkipCopy(relativePath: string, sourcePath: string): boolean {
    return shouldSkipCopy(relativePath, sourcePath);
  }

  private applyWrite(input: {
    sandboxWorkspace: string;
    write: ZavorthSpeculativeWorkspaceWrite;
  }): { relativePath: string | null; blockedReason: string | null } {
    return applyWrite(input);
  }

  private applyPatch(input: {
    sandboxWorkspace: string;
    patch: ZavorthSpeculativeWorkspacePatch;
  }): { relativePath: string | null; blockedReason: string | null } {
    return applyPatch(input);
  }

  private validateWrite(write: ZavorthSpeculativeWorkspaceWrite, relativePath: string): string | null {
    return validateWrite(write, relativePath);
  }

  private validatePatch(patch: ZavorthSpeculativeWorkspacePatch, relativePath: string): string | null {
    return validatePatch(patch, relativePath);
  }

  private buildUnifiedDiff(input: {
    originalWorkspace: string;
    sandboxWorkspace: string;
    touchedFiles: string[];
  }): string {
    return buildUnifiedDiff(input);
  }

  private findUnsafeOriginalPath(workspaceRoot: string, relativePath: string): string | null {
    return findUnsafeOriginalPath(workspaceRoot, relativePath);
  }

  private safeReadWorkspaceTextFile(absolutePath: string): string {
    return safeReadWorkspaceTextFile(absolutePath);
  }

  private abortReason(input: { id: string; signal?: AbortSignal | null }): string | null {
    if (input.signal?.aborted) {
      const reason = this.liveBuses.get(input.id)?.getAbortReason() || 'operator-requested';
      return `Speculative rehearsal aborted: ${reason}.`;
    }
    if (this.cancellationRegistry?.isCancelled(input.id) === true) {
      return 'Speculative rehearsal cancelled before validation completed.';
    }
    return null;
  }

  private async runValidationCommands(input: {
    originalWorkspace: string;
    sandboxWorkspace: string;
    commands: string[];
    sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
    signal?: AbortSignal | null;
    shouldCancel?: () => boolean;
  }): Promise<ZavorthSpeculativeValidationResult[]> {
    return runValidationCommands({
      ...input,
      timeoutMs: this.validationTimeoutMs,
      commandRunner: this.commandRunner,
      dockerRunner: this.dockerRunner,
    });
  }

  private buildValidationEnv(originalWorkspace: string): NodeJS.ProcessEnv {
    return buildValidationEnv(originalWorkspace);
  }

  private resolveSandboxBackend(input: {
    requested: ZavorthSpeculativeSandboxIsolation;
    validationMode: 'auto' | 'provided' | 'skip';
  }): ZavorthSpeculativeSandboxBackendReceipt {
    return resolveSandboxBackend({
      ...input,
      crm: this.crm,
    });
  }

  private buildLocalSandboxReceipt(
    requested: ZavorthSpeculativeSandboxIsolation,
    detail: string,
  ): ZavorthSpeculativeSandboxBackendReceipt {
    return buildLocalSandboxReceipt(requested, detail, this.crm);
  }

  private async runDockerValidationCommand(input: {
    command: string;
    parsed: ParsedSpeculativeValidationCommand;
    sandboxWorkspace: string;
    sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
  }): Promise<ZavorthSpeculativeValidationResult> {
    return runDockerValidationCommand({
      ...input,
      timeoutMs: this.validationTimeoutMs,
      dockerRunner: this.dockerRunner,
    });
  }

  private canUseDockerForSpeculativeValidation(): boolean {
    if (!this.crm) return false;
    const engines = this.crm.listEnginesSync ? this.crm.listEnginesSync() : [];
    const docker = engines.find(e => e.name === 'docker' && e.available);
    return docker !== undefined;
  }

  private safeDockerStatus(): { canRun: boolean; daemonReachable: boolean; imagePresent: boolean; detail: string } | null {
    if (!this.crm) return null;
    const engines = this.crm.listEnginesSync ? this.crm.listEnginesSync() : [];
    const docker = engines.find(e => e.name === 'docker' && e.available);
    if (!docker) return { canRun: false, daemonReachable: false, imagePresent: false, detail: 'Docker engine not available in CRM' };
    return { canRun: true, daemonReachable: true, imagePresent: true, detail: 'Docker engine available via CRM' };
  }

  private inspectSourceFile(input: {
    workspaceRoot: string;
    absolutePath: string;
    relativePath: string;
    sourceFile: ts.SourceFile;
  }): ZavorthAstContextGraphFile {
    return inspectSourceFile(input);
  }

  private symbolFromNode(sourceFile: ts.SourceFile, node: ts.Node): ZavorthAstContextGraphSymbol | null {
    return symbolFromNode(sourceFile, node);
  }

  private resolveRelativeImport(workspaceRoot: string, importerPath: string, specifier: string): string | null {
    return resolveRelativeImport(workspaceRoot, importerPath, specifier);
  }

  private normalizeRelativeSourcePath(workspaceRoot: string, entry: string): string | null {
    return normalizeRelativeSourcePath(workspaceRoot, entry);
  }

}
