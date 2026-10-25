import fs from 'fs';
import path from 'path';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { killChildProcess } from '../../../../shared/runtime/core/CommandSpawn.js';
import { logger } from '../../../../logger.js';
import { errorMessage } from '../../../../utils/errorLike.js';
import {
  LAUNCHER_TOUCH_PATTERNS,
  type SelfmodValidationReport,
  type StagedValidationChange,
} from './SelfModificationCommandTypes.js';

/** Hard cap for each isolated apply-gate command (mission contract: 10 min). */
export const APPLY_BUILD_GATE_TIMEOUT_MS = 10 * 60 * 1000;

/** Isolated workspace shape the apply build gate consumes from a plane. */
export type SelfmodIsolatedWorkspaceLike = {
  kind: 'copy' | 'git-worktree';
  path: string;
  createdAt: string;
};

/** Structural slice of IsolationPlane the apply build gate depends on. */
export type SelfmodIsolationPlaneLike = {
  prepare: (input: { workspaceRoot: string; runId: string; targetPath?: string }) => Promise<{
    workspace: SelfmodIsolatedWorkspaceLike;
    receipt: { backend: string; fallbackFrom: string | null; workspacePath: string };
  }>;
  dispose: (workspace: SelfmodIsolatedWorkspaceLike) => Promise<boolean>;
};

/** Result of one isolated command run (mirrors the sandbox child-run shape). */
export type SelfmodIsolatedCommandRun = {
  status: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnFailed: boolean;
};

/** Injectable isolated command runner (tests swap this for deterministic runs). */
export type SelfmodIsolatedCommandRunner = (input: {
  command: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
}) => Promise<SelfmodIsolatedCommandRun>;

export type SelfmodApplyBuildGateInput = {
  /** Proposed contents to prove inside the isolated workspace before any real write. */
  changes: Array<{ relativePath: string; nextContent: string }>;
  /**
   * Policy/artifact validation commands resolved by the caller. When empty
   * the gate detects the workspace default (runtime:check -> build -> test),
   * exactly like the standard speculative-autonomy sandbox runner.
   */
  validationCommands: string[];
  plane: SelfmodIsolationPlaneLike;
  /** Preview id scoping the isolated workspace provisioning. */
  runId: string;
  runCommand?: SelfmodIsolatedCommandRunner;
};

export type SelfmodApplyBuildGateResult = {
  passes: boolean;
  outcome: 'ok' | 'validation-failed' | 'isolation-failed' | 'skipped-no-command';
  /** Honest verdict: on failure carries the tailed command output (~30 lines). */
  output: string;
};

export type SelfModificationValidationSupportOptions = {
  projectRoot: string;
};

/** How many output lines the gate keeps on failure. */
const GATE_OUTPUT_TAIL_LINES = 30;

export class SelfModificationValidationSupport {
  private readonly projectRoot: string;

  constructor(projectRootOrOptions: string | SelfModificationValidationSupportOptions) {
    this.projectRoot =
      typeof projectRootOrOptions === 'string'
        ? projectRootOrOptions
        : projectRootOrOptions.projectRoot;
  }

  public defaultValidationPlan(relativePaths: string[]): string[] {
    const plan = [
      'validate syntax for each changed file.',
      'Typecheck code changes inside the validation sandbox — the real workspace is never written during preview; markdown and YAML files get lightweight structural checks in the same sandbox pass.',
    ];
    if (this.shouldDryRunLauncher(relativePaths)) {
      plan.push('Apply gate (planned phase): supervised launcher dry-run before apply.');
    }
    return plan;
  }

  /**
   * Preview deep-validation hook.
   *
   * Read-only preview rework: preview deep validation is now exclusively the
   * sandbox typecheck (syntax + types), executed by
   * SelfModificationPreviewSupport through SelfModificationValidationSandbox —
   * proposed contents are validated over sandbox copies and the real
   * workspace is never written.
   *
   * The staged `npm run build` step that used to live here was removed: it
   * wrote every proposed content to the REAL workspace paths and restored them
   * in a finally block, which could leave the workspace mutated after a crash
   * mid-run. The build gate returns as an apply-time gate in a later phase.
   *
   * The method itself stays because SelfModificationCommandService wires it
   * into the preview support options; it now reports nothing.
   */
  public runDeepValidation(
    _relativePaths: string[],
    _stagedChanges: StagedValidationChange[],
  ): SelfmodValidationReport[] {
    return [];
  }

  /**
   * @deprecated Removed from preview validation with the read-only preview
   * rework: staging proposed contents on real paths to run `npm run build` is
   * forbidden. The build gate returns as an apply-time gate in a later phase.
   * Retained (and loud — it can never pass) only because
   * SelfModificationCommandService still references this method.
   */
  public runBuildValidation(_stagedChanges: StagedValidationChange[]): SelfmodValidationReport {
    return {
      filePath: 'project:build',
      passes: false,
      output:
        'Staged npm build validation is disabled: previews are read-only over the real workspace. ' +
        'The build gate will run at apply time in a later phase.',
    };
  }

  /**
   * Read-only supervised-launcher dry run (it never writes the workspace).
   * Removed from preview deep validation with the read-only preview rework —
   * running it against the current launcher would not test the proposed
   * change — kept for the planned apply-time gate.
   */
  public runLauncherDryRunValidation(): SelfmodValidationReport {
    const launcherScript = path.resolve(
      this.projectRoot,
      'scripts',
      'launch-zavorth-unified.ps1',
    );
    if (!fs.existsSync(launcherScript)) {
      return {
        filePath: 'scripts/launch-zavorth-unified.ps1',
        passes: false,
        output: 'Unified launcher not found for dry-run.',
      };
    }

    const powershellExecutable =
      process.platform === 'win32'
        ? path.join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'WindowsPowerShell',
            'v1.0',
            'powershell.exe',
          )
        : 'pwsh';
    const result = spawnSync(
      powershellExecutable,
      ['-ExecutionPolicy', 'Bypass', '-File', launcherScript, '-DryRun'],
      {
        cwd: this.projectRoot,
        encoding: 'utf8',
        windowsHide: true,
      },
    );
    const output =
      `${String(result.stdout || '')}\n${String(result.stderr || '')}`.trim() ||
      'dry-run executado without output adicional.';
    return {
      filePath: 'scripts/launch-zavorth-unified.ps1',
      passes: result.status === 0,
      output,
    };
  }

  /**
   * Apply-time build gate over an isolated workspace (closes the promise the
   * read-only preview rework left open: previews never write the real
   * workspace, so the build proof moves to apply time).
   *
   * Flow: provision an isolated workspace via the standard IsolationPlane
   * primitive, write the proposed contents THERE, run the resolved validation
   * commands (policy/artifact commands, or the workspace default
   * runtime:check -> build -> test) inside it, and dispose in a finally. The
   * real workspace is never touched: a failed gate means the apply is blocked
   * before its first real mutation. Fail-closed on isolation failures -
   * provisioning errors never let the apply through.
   */
  public async runApplyBuildGate(input: SelfmodApplyBuildGateInput): Promise<SelfmodApplyBuildGateResult> {
    let workspace: SelfmodIsolatedWorkspaceLike | null = null;
    try {
      // Explicit targetPath keeps the isolated tree self-contained: dispose
      // removes exactly what prepare created, leaving no round husks behind.
      const gateRoot = path.join(path.dirname(this.projectRoot), 'selfmod-build-gate');
      const provisioned = await input.plane.prepare({
        workspaceRoot: this.projectRoot,
        runId: `selfmod-build-gate-${input.runId}`,
        targetPath: path.join(gateRoot, input.runId),
      });
      workspace = provisioned.workspace;
      this.writeIsolatedChanges(workspace.path, input.changes);

      const commands = input.validationCommands.length > 0
        ? input.validationCommands
        : detectWorkspaceValidationCommands(workspace.path);
      if (commands.length === 0) {
        return {
          passes: true,
          outcome: 'skipped-no-command',
          output:
            'No validation command is defined in the isolated workspace; the apply build gate had nothing to run.',
        };
      }

      for (const command of commands) {
        const run = await this.runIsolatedCommand(command, workspace.path, input.runCommand);
        if (run.timedOut) {
          return {
            passes: false,
            outcome: 'validation-failed',
            output:
              `Apply blocked: isolated command timed out after ${APPLY_BUILD_GATE_TIMEOUT_MS}ms ` +
              `and the sandbox process tree was terminated.\n\n${tailLines(`${run.stdout}\n${run.stderr}`)}`,
          };
        }
        if (run.spawnFailed) {
          return {
            passes: false,
            outcome: 'validation-failed',
            output: `Apply blocked: isolated command failed to start: ${run.stderr.trim() || 'unknown spawn failure'}`,
          };
        }
        if (run.status !== 0) {
          return {
            passes: false,
            outcome: 'validation-failed',
            output: `Apply blocked: the isolated build gate failed (${command}, exit ${run.status}).\n\n${tailLines(
              `${run.stdout}\n${run.stderr}`,
            )}`,
          };
        }
      }
      return {
        passes: true,
        outcome: 'ok',
        output: `Isolated build gate passed (${commands.length} command(s)). The real workspace was not touched by the gate.`,
      };
    } catch (error: unknown) {
      // Includes IsolationPlane.prepare failures: fail-closed, never skip.
      return {
        passes: false,
        outcome: 'isolation-failed',
        output: `Apply blocked: the isolated build gate could not run: ${errorMessage(error)}`,
      };
    } finally {
      if (workspace) {
        try {
          const disposed = await input.plane.dispose(workspace);
          if (!disposed) {
            logger.warn('[Self Modification Validation Support] isolated workspace dispose returned false', {
              workspacePath: workspace.path,
            });
          }
        } catch (error: unknown) {
          logger.warn('[Self Modification Validation Support] isolated workspace dispose failed', {
            workspacePath: workspace.path,
            error: errorMessage(error),
          });
        }
      }
    }
  }

  /** Write proposed contents inside the isolated workspace, boundary-checked. */
  private writeIsolatedChanges(
    workspaceRoot: string,
    changes: Array<{ relativePath: string; nextContent: string }>,
  ): void {
    for (const change of changes) {
      const normalizedRelative = String(change.relativePath || '')
        .trim()
        .replace(/\\/g, '/')
        .replace(/^\.\//, '');
      if (!normalizedRelative || normalizedRelative.includes('..')) {
        throw new Error(`Isolated build gate blocked an unsafe relative path: ${change.relativePath}`);
      }
      const targetPath = path.resolve(workspaceRoot, normalizedRelative);
      if (!isInsideDirectory(workspaceRoot, targetPath)) {
        throw new Error(`Isolated build gate path boundary violation blocked: ${change.relativePath}`);
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, change.nextContent, 'utf8');
    }
  }

  /**
   * Run one command inside the isolated workspace. Follows the validation
   * sandbox child-process pattern: `shell: false`, `windowsHide: true`, hard
   * timeout with tree-kill, and results reported - never thrown.
   */
  private async runIsolatedCommand(
    command: string,
    workspaceRoot: string,
    runnerOverride?: SelfmodIsolatedCommandRunner,
  ): Promise<SelfmodIsolatedCommandRun> {
    if (runnerOverride) {
      return runnerOverride({
        command,
        cwd: workspaceRoot,
        env: buildIsolatedValidationEnv(this.projectRoot),
        timeoutMs: APPLY_BUILD_GATE_TIMEOUT_MS,
      });
    }

    const parts = String(command || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return { status: null, stdout: '', stderr: 'empty command skipped', timedOut: false, spawnFailed: true };
    }
    const executable = resolveIsolatedExecutable(parts[0]);
    return spawnIsolatedCommand(executable, parts.slice(1), {
      cwd: workspaceRoot,
      env: buildIsolatedValidationEnv(this.projectRoot),
      timeoutMs: APPLY_BUILD_GATE_TIMEOUT_MS,
    });
  }

  public shouldDryRunLauncher(relativePaths: string[]): boolean {
    return relativePaths.some((relativePath) =>
      LAUNCHER_TOUCH_PATTERNS.some((pattern) => pattern.test(relativePath.replace(/\\/g, '/'))),
    );
  }
}

/**
 * Default validation commands for an isolated workspace, mirroring the
 * standard speculative-autonomy runner: prefer the fast typecheck script,
 * then build, then tests. Workspaces without a runnable script yield no
 * command - the gate then has nothing to prove and says so honestly.
 */
function detectWorkspaceValidationCommands(workspaceRoot: string): string[] {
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
  } catch (error: unknown) {
    logger.warn('[Self Modification Validation Support] could not read the isolated workspace validation scripts', {
      packagePath,
      error: errorMessage(error),
    });
    return [];
  }
}

/**
 * Isolated runs reuse the ORIGINAL workspace toolchain: the sandbox copy
 * intentionally excludes node_modules, so PATH/NODE_PATH point at the real
 * workspace bins (same contract as the standard sandbox runner).
 */
function buildIsolatedValidationEnv(originalWorkspace: string): NodeJS.ProcessEnv {
  const nodeBin = path.join(originalWorkspace, 'node_modules', '.bin');
  const nodePath = path.join(originalWorkspace, 'node_modules');
  return {
    ...process.env,
    NODE_PATH: [nodePath, process.env.NODE_PATH].filter(Boolean).join(path.delimiter),
    PATH: [nodeBin, process.env.PATH].filter(Boolean).join(path.delimiter),
  };
}

/** npm/npx are batch scripts on Windows and cannot be spawned with shell:false. */
function resolveIsolatedExecutable(rawExecutable: string): string {
  const executable = rawExecutable.toLowerCase();
  if (process.platform === 'win32' && executable === 'npm') {
    return 'npm.cmd';
  }
  if (process.platform === 'win32' && executable === 'npx') {
    return 'npx.cmd';
  }
  return rawExecutable;
}

function spawnIsolatedCommand(
  executable: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number },
): Promise<SelfmodIsolatedCommandRun> {
  return new Promise<SelfmodIsolatedCommandRun>((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(executable, args, {
        cwd: options.cwd,
        env: options.env,
        shell: false,
        windowsHide: true,
      });
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Support] failed to start isolated command', error);
      resolve({
        status: null,
        stdout: '',
        stderr: errorMessage(error),
        timedOut: false,
        spawnFailed: true,
      });
      return;
    }

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killChildProcess(child);
      if (child.exitCode === null && !child.killed) {
        child.kill('SIGKILL');
      }
    }, options.timeoutMs);

    const settle = (result: SelfmodIsolatedCommandRun): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    });
    child.on('error', (error: Error) => {
      settle({
        status: null,
        stdout,
        stderr: `${stderr}${stderr ? '\n' : ''}${error.message}`,
        timedOut,
        spawnFailed: true,
      });
    });
    child.on('close', (code: number | null) => {
      settle({ status: code, stdout, stderr, timedOut, spawnFailed: false });
    });
  });
}

function tailLines(text: string, maxLines: number = GATE_OUTPUT_TAIL_LINES): string {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return lines.slice(-maxLines).join('\n');
}

function isInsideDirectory(parentDirectory: string, targetPath: string): boolean {
  const relative = path.relative(parentDirectory, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
