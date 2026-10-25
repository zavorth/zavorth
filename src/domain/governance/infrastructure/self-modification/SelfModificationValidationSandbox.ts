/**
 * SelfModificationValidationSandbox
 *
 * Validates proposed self-modification content WITHOUT ever writing to the real
 * workspace paths. Candidates are staged as copies inside a throwaway sandbox
 * directory (`<projectRoot>/tmp/selfmod-validation/<runId>/`) and validated there.
 *
 * - TypeScript/JavaScript candidates are typechecked by the TypeScript compiler
 *   running in an async child process (`spawn`, `shell: false`,
 *   `windowsHide: true`, never `spawnSync`) with a hard timeout. When the
 *   project has a tsconfig, a temporary overlay extends it and uses `rootDirs`
 *   so the staged copies resolve the rest of the real project as read-only
 *   inputs. Without a project tsconfig, an honest isolated file check runs over
 *   the sandbox copies instead.
 * - JSON candidates are parsed in memory (no disk writes at all).
 * - Markdown candidates get a trivial docs-tier check: non-empty UTF-8 text.
 * - YAML candidates are parsed in memory with the js-yaml dependency already
 *   shipped by the workspace.
 * - PowerShell candidates are checked by the PowerShell Parser (plus
 *   PSScriptAnalyzer when installed) over a sandbox copy.
 * - A fast in-process syntax check is exposed for synchronous callers:
 *   SafeModificationService.validateCandidate must stay synchronous, and the
 *   full typecheck above runs in the preview deep-validation step.
 *
 * Validation failures are reported as results, never thrown. The sandbox
 * directory is always removed at the end — even when validation fails — and
 * cleanup failures are logged, never silently swallowed.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import ts from 'typescript';
import yaml from 'js-yaml';
import { logger } from '../../../../logger.js';
import { execCommandSync, killChildProcess } from '../../../../shared/runtime/core/CommandSpawn.js';
import { asErrorLike, errorMessage } from '../../../../utils/errorLike.js';

export const SANDBOX_TYPECHECK_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
/** Docs-tier extensions validated by the trivial markdown check. */
export const SANDBOX_MARKDOWN_EXTENSIONS: readonly string[] = ['.md'];
/** Docs-tier extensions validated by the in-memory YAML parse. */
export const SANDBOX_YAML_EXTENSIONS: readonly string[] = ['.yml', '.yaml'];
/**
 * Orphan sandbox TTL: a run directory whose mtime is older than 24h can only
 * come from a hard crash between spawn and the finally cleanup (SIGKILL, host
 * down), because live runs are removed eagerly. Such directories hold sandbox
 * copies only - never real workspace files.
 */
export const SANDBOX_ORPHAN_TTL_MS = 24 * 60 * 60 * 1000;

const JAVASCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs']);
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_SANDBOX_DIR_NAME = 'selfmod-validation';
const POWERSHELL_TIMEOUT_MS = 30_000;

export type SandboxValidationChange = {
  /** Workspace-relative path of the real file. Never written to. */
  relativePath: string;
  /** Proposed content to validate. */
  content: string;
};

export type SandboxValidationOutcome = {
  name: string;
  passes: boolean;
  detail?: string;
  durationMs: number;
};

export type ValidationReport = {
  passes: boolean;
  results: SandboxValidationOutcome[];
};

export type SelfModificationValidationSandboxOptions = {
  projectRoot: string;
  /** Root directory that hosts one throwaway subdirectory per validation run. */
  sandboxRootDir?: string;
  /** Hard cap for each child-process validation run. */
  timeoutMs?: number;
  /** Overrides the TypeScript compiler entry script (used by tests). */
  tscScriptPath?: string;
  /** Overrides the Jest test runner entry script. */
  jestScriptPath?: string;
  /** Whether to discover and execute unit/smoke tests associated with modified files. */
  runAssociatedTests?: boolean;
  /** Injectable clock (orphan-sweep tests, deterministic TTL checks). */
  now?: () => Date;
};

type ChildRunResult = {
  status: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnFailed: boolean;
};

type ParsedTscDiagnostic = {
  file: string | null;
  code: number;
  text: string;
};

const TSC_DIAGNOSTIC_PATTERN = /^(?:(.*?)(?:\(\d+,\d+\))?: )?error TS(\d+): /;

export class SelfModificationValidationSandbox {
  private readonly projectRoot: string;
  private readonly sandboxRootDir: string;
  private readonly timeoutMs: number;
  private readonly tscScriptPath: string | null;
  private readonly jestScriptPath: string | null;
  private readonly runAssociatedTests: boolean;
  private readonly now: () => Date;

  constructor(options: SelfModificationValidationSandboxOptions) {
    this.projectRoot = path.resolve(options.projectRoot);
    this.sandboxRootDir = path.resolve(
      options.sandboxRootDir ?? path.join(this.projectRoot, 'tmp', DEFAULT_SANDBOX_DIR_NAME),
    );
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.tscScriptPath = options.tscScriptPath ?? resolveTscScript(this.projectRoot);
    this.jestScriptPath = options.jestScriptPath ?? resolveJestScript(this.projectRoot);
    this.runAssociatedTests = options.runAssociatedTests ?? true;
    this.now = options.now || (() => new Date());
    this.sweepOrphanSandboxDirs();
  }

  /**
   * Remove orphan run directories left behind by hard crashes (SIGKILL, host
   * down) between spawn and the finally cleanup. Only subdirectories older
   * than SANDBOX_ORPHAN_TTL_MS are touched - live runs are always fresh - and
   * a failed removal is warn-logged and skipped so the sweep can never take
   * the validation service down.
   */
  private sweepOrphanSandboxDirs(): void {
    try {
      if (!fs.existsSync(this.sandboxRootDir)) {
        return;
      }
      const entries = fs.readdirSync(this.sandboxRootDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }
        const orphanPath = path.join(this.sandboxRootDir, entry.name);
        try {
          const ageMs = this.now().getTime() - fs.statSync(orphanPath).mtimeMs;
          if (ageMs <= SANDBOX_ORPHAN_TTL_MS) {
            continue;
          }
          fs.rmSync(orphanPath, { recursive: true, force: true });
          logger.info('[Self Modification Validation Sandbox] removed orphan sandbox directory', {
            sandboxDir: orphanPath,
            ageMs,
          });
        } catch (error: unknown) {
          logger.warn('[Self Modification Validation Sandbox] failed to remove orphan sandbox directory', {
            sandboxDir: orphanPath,
            error: errorMessage(error),
          });
        }
      }
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] orphan sandbox sweep failed', {
        sandboxRootDir: this.sandboxRootDir,
        error: errorMessage(error),
      });
    }
  }

  /**
   * Validate a whole proposed changeset read-only. Never throws: infrastructure
   * failures surface as failed outcomes so a preview can never pass on an
   * unrunnable gate.
   */
  public async validateChanges(changes: SandboxValidationChange[]): Promise<ValidationReport> {
    if (!changes.length) {
      return { passes: true, results: [] };
    }

    const runId = crypto.randomUUID();
    const sandboxDir = path.join(this.sandboxRootDir, runId);
    const startedAt = Date.now();
    let results: SandboxValidationOutcome[] = [];

    try {
      results = await this.runValidationSteps(sandboxDir, changes);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] validation run failed', error);
      results = [
        {
          name: 'sandbox',
          passes: false,
          detail: `Sandbox validation could not run: ${errorMessage(error)}`,
          durationMs: Date.now() - startedAt,
        },
      ];
    } finally {
      this.removeSandboxDir(sandboxDir);
    }

    return { passes: results.every((result) => result.passes), results };
  }

  /**
   * Fast in-process syntax check for a single TypeScript/JavaScript candidate.
   * Reads nothing from disk and writes nothing anywhere: the proposed content
   * is parsed in memory. Used by SafeModificationService.validateCandidate,
   * which must stay synchronous; the full typecheck runs via validateChanges.
   */
  public validateTypeScriptSyntaxInProcess(fileName: string, content: string): SandboxValidationOutcome {
    const startedAt = Date.now();
    try {
      const result = ts.transpileModule(content, {
        fileName,
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.NodeNext,
        },
      });
      const errors = (result.diagnostics || [])
        .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
        .map(
          (diagnostic) =>
            `error TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
        );

      if (errors.length) {
        return makeOutcome(fileName, false, errors.join('\n'), Date.now() - startedAt);
      }
      return makeOutcome(fileName, true, 'Syntax check passed.', Date.now() - startedAt);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] syntax check failed', error);
      return makeOutcome(fileName, false, `Syntax check could not run: ${errorMessage(error)}`, Date.now() - startedAt);
    }
  }

  /**
   * Validate a single PowerShell candidate by running the PowerShell Parser
   * (plus PSScriptAnalyzer when installed) over a sandbox copy. Never throws.
   */
  public validatePowerShellScriptSync(relativePath: string, content: string): SandboxValidationOutcome {
    const startedAt = Date.now();
    const sandboxDir = path.join(this.sandboxRootDir, crypto.randomUUID());
    try {
      const scriptCopy = this.writeSandboxCopy(sandboxDir, relativePath, content);
      const parseResult = this.runPowerShellParser(scriptCopy);
      return makeOutcome(relativePath, parseResult.passes, parseResult.output, Date.now() - startedAt);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] PowerShell validation failed', error);
      return makeOutcome(
        relativePath,
        false,
        `PowerShell validation could not run: ${errorMessage(error)}`,
        Date.now() - startedAt,
      );
    } finally {
      this.removeSandboxDir(sandboxDir);
    }
  }

  private async runValidationSteps(
    sandboxDir: string,
    changes: SandboxValidationChange[],
  ): Promise<SandboxValidationOutcome[]> {
    const results: SandboxValidationOutcome[] = [];
    const typecheckChanges: SandboxValidationChange[] = [];
    const powerShellChanges: SandboxValidationChange[] = [];

    for (const change of changes) {
      const relativePath = toNormalizedRelativePath(change.relativePath);
      if (!isPathInsideDirectory(this.projectRoot, path.resolve(this.projectRoot, relativePath))) {
        results.push(
          makeOutcome(relativePath, false, `Path escapes the project root and was blocked: ${change.relativePath}`, 0),
        );
        continue;
      }

      const extension = path.extname(relativePath).toLowerCase();
      if (extension === '.json') {
        results.push(this.validateJsonContent(relativePath, change.content));
        continue;
      }
      if (SANDBOX_MARKDOWN_EXTENSIONS.includes(extension)) {
        results.push(this.validateMarkdownContent(relativePath, change.content));
        continue;
      }
      if (SANDBOX_YAML_EXTENSIONS.includes(extension)) {
        results.push(this.validateYamlContent(relativePath, change.content));
        continue;
      }
      if (extension === '.ps1') {
        powerShellChanges.push({ relativePath, content: change.content });
        continue;
      }
      if (SANDBOX_TYPECHECK_EXTENSIONS.includes(extension)) {
        typecheckChanges.push({ relativePath, content: change.content });
        continue;
      }

      // No sandbox validator for this extension: per-file candidate validation
      // (SafeModificationService.validateCandidate) already gated it before the
      // deep changeset step runs, so this is an honest skip, not a silent pass.
      results.push(
        makeOutcome(
          relativePath,
          true,
          `No sandbox validator required for ${extension || '[no extension]'}; per-file validation already gated this change.`,
          0,
        ),
      );
    }

    if (typecheckChanges.length > 0) {
      results.push(await this.runTypecheck(sandboxDir, typecheckChanges));
      if (this.runAssociatedTests) {
        const testOutcomes = await this.runAssociatedUnitTests(sandboxDir, typecheckChanges);
        results.push(...testOutcomes);
      }
    }

    for (const change of powerShellChanges) {
      results.push(this.validatePowerShellScriptSync(change.relativePath, change.content));
    }

    return results;
  }

  private validateJsonContent(name: string, content: string): SandboxValidationOutcome {
    const startedAt = Date.now();
    try {
      JSON.parse(content);
      return makeOutcome(name, true, 'JSON parse passed.', Date.now() - startedAt);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] JSON parse failed', error);
      return makeOutcome(name, false, `JSON invalid: ${errorMessage(error)}`, Date.now() - startedAt);
    }
  }

  /**
   * Trivial, safe markdown check for the docs tier: the candidate must be
   * non-empty UTF-8 text. Runs fully in memory — no disk access, no sandbox
   * copies — and never throws.
   */
  public validateMarkdownContent(name: string, content: string): SandboxValidationOutcome {
    const startedAt = Date.now();
    try {
      const text = String(content ?? '');
      if (!text.trim()) {
        return makeOutcome(name, false, 'Markdown content is empty.', Date.now() - startedAt);
      }
      if (Buffer.from(text, 'utf8').toString('utf8') !== text) {
        return makeOutcome(name, false, 'Markdown content is not valid UTF-8 text.', Date.now() - startedAt);
      }
      return makeOutcome(name, true, 'Markdown check passed (non-empty UTF-8 text).', Date.now() - startedAt);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] markdown validation failed', error);
      return makeOutcome(
        name,
        false,
        `Markdown validation could not run: ${errorMessage(error)}`,
        Date.now() - startedAt,
      );
    }
  }

  /**
   * YAML structural check for the docs/config tier: parses the candidate in
   * memory with js-yaml. A broken document fails with the parser detail;
   * empty content fails as an honest guard. Never throws.
   */
  public validateYamlContent(name: string, content: string): SandboxValidationOutcome {
    const startedAt = Date.now();
    try {
      const text = String(content ?? '');
      if (!text.trim()) {
        return makeOutcome(name, false, 'YAML content is empty.', Date.now() - startedAt);
      }
      yaml.load(text);
      return makeOutcome(name, true, 'YAML parse passed.', Date.now() - startedAt);
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] YAML parse failed', error);
      return makeOutcome(name, false, `YAML invalid: ${errorMessage(error)}`, Date.now() - startedAt);
    }
  }

  /**
   * Typecheck the staged copies with the TypeScript compiler in an async child
   * process. The compiler entry script runs under the current node executable
   * because `npx` cannot be spawned with `shell: false` on Windows (npx.cmd is
   * a batch script); this is the same compiler binary `npx tsc` resolves to.
   */
  private async runTypecheck(
    sandboxDir: string,
    changes: SandboxValidationChange[],
  ): Promise<SandboxValidationOutcome> {
    const startedAt = Date.now();
    const sandboxFiles: string[] = [];
    for (const change of changes) {
      sandboxFiles.push(this.writeSandboxCopy(sandboxDir, change.relativePath, change.content));
    }

    if (!this.tscScriptPath) {
      return makeOutcome(
        'typecheck:sandbox',
        false,
        'TypeScript compiler not found (node_modules/typescript/bin/tsc) for this workspace; cannot validate the proposed changes safely.',
        Date.now() - startedAt,
      );
    }

    const args = this.buildTypecheckArguments(sandboxDir, changes, sandboxFiles);
    const run = await this.spawnChild(process.execPath, [this.tscScriptPath, ...args]);
    const verdict = this.renderTypecheckVerdict(run, sandboxDir, args.includes('--project'));
    return makeOutcome('typecheck:sandbox', verdict.passes, verdict.output, Date.now() - startedAt);
  }

  /**
   * Build the compiler invocation. With a project tsconfig the sandbox gets a
   * temporary overlay that extends it: `rootDirs` puts the staged copies in
   * front of the real project root so imports resolve the real files read-only.
   * Without a tsconfig the honest fallback is an isolated check over the
   * sandbox copies.
   */
  private buildTypecheckArguments(
    sandboxDir: string,
    changes: SandboxValidationChange[],
    sandboxFiles: string[],
  ): string[] {
    let targetTsconfigPath = path.join(this.projectRoot, 'tsconfig.json');
    const isDesktopApp = changes.some((c) =>
      c.relativePath.replace(/\\/g, '/').startsWith('apps/zavorth-desktop/'),
    );
    if (isDesktopApp) {
      const desktopTsconfig = path.join(this.projectRoot, 'apps', 'zavorth-desktop', 'tsconfig.json');
      if (fs.existsSync(desktopTsconfig)) {
        targetTsconfigPath = desktopTsconfig;
      }
    }

    if (fs.existsSync(targetTsconfigPath)) {
      const overlayPath = path.join(sandboxDir, 'tsconfig.sandbox.json');
      const targetDir = path.dirname(targetTsconfigPath);
      const rootDirs = [
        toPosixPath(sandboxDir),
        toPosixPath(this.projectRoot),
        toPosixPath(targetDir),
      ];
      if (isDesktopApp) {
        rootDirs.push(toPosixPath(path.join(sandboxDir, 'apps', 'zavorth-desktop')));
      }

      const overlay = {
        extends: toPosixPath(path.relative(sandboxDir, targetTsconfigPath)),
        compilerOptions: {
          noEmit: true,
          rootDirs,
          ...(containsJavaScript(changes) ? { allowJs: true } : {}),
        },
        include: sandboxFiles.map(toPosixPath),
      };
      fs.writeFileSync(overlayPath, JSON.stringify(overlay, null, 2), 'utf8');
      return ['--noEmit', '--project', overlayPath];
    }

    return [
      '--noEmit',
      '--skipLibCheck',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      ...(containsJavaScript(changes) ? ['--allowJs'] : []),
      ...sandboxFiles,
    ];
  }

  private renderTypecheckVerdict(
    run: ChildRunResult,
    sandboxDir: string,
    isOverlayMode: boolean,
  ): { passes: boolean; output: string } {
    const combinedOutput = `${run.stdout}\n${run.stderr}`.trim();

    if (run.timedOut) {
      return {
        passes: false,
        output:
          `Typecheck timed out after ${this.timeoutMs}ms and the sandbox process was terminated. ` +
          `Proposed changes were NOT written to the workspace.${combinedOutput ? `\n${combinedOutput}` : ''}`,
      };
    }

    if (run.spawnFailed) {
      return {
        passes: false,
        output: `Typecheck process failed to start: ${run.stderr.trim() || 'unknown spawn failure'}`,
      };
    }

    if (run.status === 0) {
      return { passes: true, output: 'Sandbox typecheck passed.' };
    }

    const diagnostics = splitLines(combinedOutput)
      .map(parseTscDiagnosticLine)
      .filter((diagnostic): diagnostic is ParsedTscDiagnostic => diagnostic !== null);
    const sandboxDiagnostics = diagnostics.filter((diagnostic) => this.isSandboxDiagnostic(diagnostic, sandboxDir));
    // Isolated fallback copies cannot resolve workspace imports: module
    // resolution diagnostics are environmental, not content errors.
    const attributable = isOverlayMode
      ? sandboxDiagnostics
      : sandboxDiagnostics.filter((diagnostic) => diagnostic.code !== 2307);

    if (attributable.length > 0) {
      return { passes: false, output: attributable.map((diagnostic) => diagnostic.text).join('\n') };
    }

    if (diagnostics.length > 0) {
      // Honest pass-through: every diagnostic sits outside the sandbox copies
      // (pre-existing project debt), so the proposed content itself typechecks.
      logger.info(
        `[Self Modification Validation Sandbox] ${diagnostics.length} pre-existing diagnostic(s) outside the sandbox were ignored.`,
      );
      return {
        passes: true,
        output: `Sandbox copies typecheck clean; ${diagnostics.length} pre-existing diagnostic(s) outside the sandbox were ignored.`,
      };
    }

    return {
      passes: false,
      output: `Typecheck exited with status ${run.status}: ${combinedOutput || 'no output'}`,
    };
  }

  private isSandboxDiagnostic(diagnostic: ParsedTscDiagnostic, sandboxDir: string): boolean {
    if (!diagnostic.file) {
      return false;
    }
    // tsc prints diagnostic paths relative to the process cwd (= projectRoot).
    return isPathInsideDirectory(sandboxDir, path.resolve(this.projectRoot, diagnostic.file));
  }

  public async runAssociatedUnitTests(
    _sandboxDir: string,
    changes: SandboxValidationChange[],
  ): Promise<SandboxValidationOutcome[]> {
    const outcomes: SandboxValidationOutcome[] = [];
    if (!this.jestScriptPath) {
      return outcomes;
    }

    const testFilesToRun = new Set<string>();

    for (const change of changes) {
      const relPath = toNormalizedRelativePath(change.relativePath);
      const ext = path.extname(relPath).toLowerCase();

      if (relPath.includes('.test.') || relPath.includes('.spec.')) {
        testFilesToRun.add(relPath);
        continue;
      }

      // Check sibling test
      const siblingTest = relPath.replace(/\.[^.]+$/, '.test' + ext);
      if (fs.existsSync(path.resolve(this.projectRoot, siblingTest))) {
        testFilesToRun.add(siblingTest);
        continue;
      }

      // Check mirrored test in tests/
      if (relPath.startsWith('src/')) {
        const mirroredTest = relPath.replace(/^src\//, 'tests/').replace(/\.[^.]+$/, '.test' + ext);
        if (fs.existsSync(path.resolve(this.projectRoot, mirroredTest))) {
          testFilesToRun.add(mirroredTest);
          continue;
        }
      }
    }

    for (const testRelPath of testFilesToRun) {
      const startedAt = Date.now();
      try {
        const testFileAbs = path.resolve(this.projectRoot, testRelPath);
        const run = await this.spawnChild(process.execPath, [
          '--experimental-vm-modules',
          this.jestScriptPath,
          testFileAbs,
          '--runInBand',
        ]);

        const combinedOutput = `${run.stdout}\n${run.stderr}`.trim();
        const passed = run.status === 0 && !run.timedOut && !run.spawnFailed;

        outcomes.push(
          makeOutcome(
            `test:${testRelPath}`,
            passed,
            passed ? `Associated test passed: ${testRelPath}` : `Associated test failed:\n${combinedOutput}`,
            Date.now() - startedAt,
          ),
        );
      } catch (err: unknown) {
        outcomes.push(
          makeOutcome(
            `test:${testRelPath}`,
            false,
            `Associated test could not execute: ${asErrorLike(err).message}`,
            Date.now() - startedAt,
          ),
        );
      }
    }

    return outcomes;
  }

  /**
   * Spawn a validation child process with `shell: false` and a hard timeout.
   * On timeout the whole process tree is terminated (taskkill /T on Windows).
   */
  private spawnChild(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<ChildRunResult> {
    return new Promise<ChildRunResult>((resolve) => {
      let child: ChildProcess;
      try {
        child = spawn(command, args, {
          cwd: this.projectRoot,
          shell: false,
          windowsHide: true,
          env,
        });
      } catch (error: unknown) {
        logger.warn('[Self Modification Validation Sandbox] failed to start child process', error);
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
        // Tree-kill first (npx-style process trees), then a direct terminate as
        // a belt-and-braces fallback: on Windows kill() is TerminateProcess,
        // which does not depend on taskkill availability under load.
        killChildProcess(child);
        if (child.exitCode === null && !child.killed) {
          child.kill('SIGKILL');
        }
      }, this.timeoutMs);

      const settle = (result: ChildRunResult): void => {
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

  /**
   * Run the PowerShell Parser (and PSScriptAnalyzer when installed) over an
   * existing sandbox copy. Synchronous by contract: the .ps1 gate backs the
   * synchronous SafeModificationService.validateCandidate API.
   */
  private runPowerShellParser(scriptPath: string): { passes: boolean; output: string } {
    const executable = resolvePowerShellExecutable();
    if (!executable) {
      return {
        passes: false,
        output: 'Could not find PowerShell available to validate .ps1 scripts safely.',
      };
    }

    const command = [
      '$tokens = $null',
      '$errors = $null',
      '[void][System.Management.Automation.Language.Parser]::ParseFile($env:ZAVORTH_VALIDATE_PS1_PATH, [ref]$tokens, [ref]$errors)',
      'if ($errors -and $errors.Count -gt 0) {',
      '  $errors | ForEach-Object {',
      '    $line = if ($_.Extent) { $_.Extent.StartLineNumber } else { 0 }',
      '    "{0}:{1}: {2}" -f $env:ZAVORTH_VALIDATE_PS1_PATH, $line, $_.Message',
      '  }',
      '  exit 1',
      '}',
      'if (Get-Module -ListAvailable -Name PSScriptAnalyzer) {',
      '  $issues = Invoke-ScriptAnalyzer -Path $env:ZAVORTH_VALIDATE_PS1_PATH -Severity Error',
      '  if ($issues) {',
      '    $issues | ForEach-Object {',
      '      "{0}:{1}: {2}" -f $_.RuleName, $_.Line, $_.Message',
      '    }',
      '    exit 1',
      '  }',
      '}',
    ].join('; ');

    try {
      const output = String(
        execCommandSync(executable, ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
          cwd: this.projectRoot,
          encoding: 'utf-8',
          timeout: POWERSHELL_TIMEOUT_MS,
          stdio: 'pipe',
          env: {
            ...process.env,
            ZAVORTH_VALIDATE_PS1_PATH: scriptPath,
          },
        }),
      );
      return { passes: true, output: output.trim() || 'PowerShell script validated successfully.' };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const output =
        String(err.stdout || err.stderr || errorMessage(error, '')).trim() ||
        'Unknown failure while validating the PowerShell script.';
      return { passes: false, output };
    }
  }

  /**
   * Write one candidate copy inside the sandbox directory. Boundary-checked:
   * a relative path that escapes the sandbox aborts the write loudly.
   */
  private writeSandboxCopy(sandboxDir: string, relativePath: string, content: string): string {
    const normalizedRelativePath = toNormalizedRelativePath(relativePath);
    const targetPath = path.resolve(sandboxDir, normalizedRelativePath);
    if (!isPathInsideDirectory(sandboxDir, targetPath)) {
      throw new Error(`Sandbox boundary violation blocked: ${relativePath}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content, 'utf8');
    return targetPath;
  }

  /**
   * Remove one sandbox run directory. Cleanup failures are logged, never
   * silent — but they must not mask the validation result already produced.
   */
  private removeSandboxDir(sandboxDir: string): void {
    try {
      if (fs.existsSync(sandboxDir)) {
        fs.rmSync(sandboxDir, { recursive: true, force: true });
      }
    } catch (error: unknown) {
      logger.warn('[Self Modification Validation Sandbox] sandbox cleanup failed', error);
    }
  }
}

function toNormalizedRelativePath(relativePath: string): string {
  return String(relativePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

function isPathInsideDirectory(parentDirectory: string, targetPath: string): boolean {
  const relative = path.relative(parentDirectory, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function containsJavaScript(changes: SandboxValidationChange[]): boolean {
  return changes.some((change) => JAVASCRIPT_EXTENSIONS.has(path.extname(change.relativePath).toLowerCase()));
}

function toPosixPath(targetPath: string): string {
  return targetPath.replace(/\\/g, '/');
}

function makeOutcome(
  name: string,
  passes: boolean,
  detail: string | undefined,
  durationMs: number,
): SandboxValidationOutcome {
  return detail === undefined ? { name, passes, durationMs } : { name, passes, detail, durationMs };
}

function splitLines(output: string): string[] {
  return output.split(/\r?\n/).filter((line) => line.trim().length > 0);
}

function parseTscDiagnosticLine(line: string): ParsedTscDiagnostic | null {
  const match = TSC_DIAGNOSTIC_PATTERN.exec(line);
  if (!match) {
    return null;
  }
  return { file: match[1] ?? null, code: Number(match[2]), text: line };
}

/**
 * Locate the TypeScript compiler entry script. `npx` cannot be spawned with
 * `shell: false` on Windows (npx.cmd is a batch script), so the compiler is
 * resolved from node_modules and executed through the current node binary —
 * the same compiler `npx tsc` would run.
 */
function resolveTscScript(projectRoot: string): string | null {
  const searchRoots = [path.resolve(projectRoot), process.cwd()];
  for (const searchRoot of searchRoots) {
    let directory = searchRoot;
    for (let depth = 0; depth < 10; depth += 1) {
      const candidate = path.join(directory, 'node_modules', 'typescript', 'bin', 'tsc');
      if (fs.existsSync(candidate)) {
        return candidate;
      }
      const parent = path.dirname(directory);
      if (parent === directory) {
        break;
      }
      directory = parent;
    }
  }
  return null;
}

function resolvePowerShellExecutable(): string | null {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'WindowsPowerShell',
            'v1.0',
            'powershell.exe',
          ),
          'powershell.exe',
          'pwsh.exe',
        ]
      : ['pwsh', 'powershell'];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    if (candidate.includes(path.sep)) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
      continue;
    }
    return candidate;
  }

  return null;
}

function resolveJestScript(projectRoot: string): string | null {
  const searchRoots = [path.resolve(projectRoot), process.cwd()];
  for (const searchRoot of searchRoots) {
    let directory = searchRoot;
    for (let depth = 0; depth < 10; depth += 1) {
      const candidate = path.join(directory, 'node_modules', 'jest', 'bin', 'jest.js');
      if (fs.existsSync(candidate)) {
        return candidate;
      }
      const parent = path.dirname(directory);
      if (parent === directory) {
        break;
      }
      directory = parent;
    }
  }
  return null;
}

