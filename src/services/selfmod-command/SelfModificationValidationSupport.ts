import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import {
  LAUNCHER_TOUCH_PATTERNS,
  type SelfmodValidationReport,
  type StagedValidationChange,
} from './SelfModificationCommandTypes.js';

export class SelfModificationValidationSupport {
  private readonly projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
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

  public shouldDryRunLauncher(relativePaths: string[]): boolean {
    return relativePaths.some((relativePath) =>
      LAUNCHER_TOUCH_PATTERNS.some((pattern) => pattern.test(relativePath.replace(/\\/g, '/'))),
    );
  }
}
